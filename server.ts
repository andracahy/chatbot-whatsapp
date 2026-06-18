import "dotenv/config";
import { createServer } from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { setIo, createSocketEmitter } from "@/lib/realtime";
import { initBotManager } from "@/lib/baileys/bot-manager";
import { prisma } from "@/lib/db";
import { rehydratePending } from "@/lib/sla/tracker";
import { startSlaMonitor } from "@/lib/sla/monitor";
import { startBackgroundJobs } from "@/lib/scheduler";

// Custom server: membungkus Next + Socket.IO + BotManager dalam SATU proses.
// Socket.IO butuh server HTTP sendiri (tidak bisa di route handler App Router).
// BotManager & io disimpan di globalThis -> dipakai bersama oleh API routes.

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT || "8080", 10);
const app = next({ dev });
const handle = app.getRequestHandler();

// Tunggu Postgres siap. Saat container baru `up`, DB bisa membalas
// "the database system is starting up" (57P03) beberapa detik. Retry, jangan crash.
async function waitForDb(maxAttempts = 30): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return;
    } catch (err) {
      if (attempt === maxAttempts) throw err;
      // eslint-disable-next-line no-console
      console.log(`> Menunggu database siap... (${attempt}/${maxAttempts})`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function main() {
  await app.prepare();
  await waitForDb();

  const server = createServer((req, res) => handle(req, res));

  const io = new SocketIOServer(server, {
    cors: { origin: process.env.NODE_ENV === "production" ? false : "*" },
  });
  setIo(io);

  const emitter = createSocketEmitter(io);
  const botManager = initBotManager(emitter);

  io.on("connection", (socket) => {
    // MVP: broadcast global, klien filter by botId. Tidak perlu join room.
    socket.on("disconnect", () => {});
  });

  // Reconnect bot yang sebelumnya aktif.
  await botManager.start();

  // SLA: pulihkan antrian pending dari DB + jalankan loop monitor (alert,
  // dead-air sweep, snapshot harian).
  await rehydratePending();
  startSlaMonitor(emitter);
  startBackgroundJobs(); // skoring batch + deteksi insight berkala

  server.listen(port, () => {
    // eslint-disable-next-line no-console
    console.log(`> WA Bot dashboard siap di http://localhost:${port}`);
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("Gagal start server:", err);
  process.exit(1);
});
