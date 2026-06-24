import "./env-init"; // WAJIB paling atas: muat env sebelum modul lain baca process.env
import { createServer } from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { setIo, createSocketEmitter } from "@/lib/realtime";
import { initBotManager } from "@/lib/baileys/bot-manager";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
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

  // Saat socket connect, autentikasi via cookie session → join rooms.
  // Admin → room "admin" (terima semua event). Operator → room "bot:{id}"
  // untuk tiap bot yang diizinkan saja.
  io.on("connection", async (socket) => {
    try {
      const cookieHeader = socket.handshake.headers.cookie ?? "";
      const token = cookieHeader
        .split(";")
        .map((p) => p.trim().split("="))
        .find(([k]) => decodeURIComponent(k) === SESSION_COOKIE)?.[1];
      const userId = token ? await verifySessionToken(decodeURIComponent(token)) : null;
      if (userId) {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { role: true, allBotsAccess: true, allowedBots: true, isActive: true },
        });
        if (user?.isActive) {
          if (user.role === "ADMIN" || user.allBotsAccess) {
            socket.join("admin");
          } else {
            for (const botId of user.allowedBots) {
              socket.join(`bot:${botId}`);
            }
          }
        }
      }
    } catch {
      // Autentikasi socket gagal; socket tetap connect tapi tak terima event apapun.
    }
    socket.on("disconnect", () => {});
  });

  // Reconnect bot yang sebelumnya aktif.
  await botManager.start();

  // SLA: SENGAJA reset antrian pending saat boot (mulai fresh, tidak rehydrate).
  // Saat app down, balasan agent (mis. dari HP) belum ter-sync dari WhatsApp →
  // rehydrate akan menandai chat yang SUDAH dibalas sebagai "menunggu balasan"
  // (false pending). Mulai fresh: hanya track pesan masuk BARU setelah up.
  // Riwayat metrik & dead-air tetap dari DB (tidak terpengaruh).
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
