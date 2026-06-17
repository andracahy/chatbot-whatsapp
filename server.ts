import "dotenv/config";
import { createServer } from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { setIo, createSocketEmitter } from "@/lib/realtime";
import { initBotManager } from "@/lib/baileys/bot-manager";

// Custom server: membungkus Next + Socket.IO + BotManager dalam SATU proses.
// Socket.IO butuh server HTTP sendiri (tidak bisa di route handler App Router).
// BotManager & io disimpan di globalThis -> dipakai bersama oleh API routes.

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT || "8080", 10);
const app = next({ dev });
const handle = app.getRequestHandler();

async function main() {
  await app.prepare();

  const server = createServer((req, res) => handle(req, res));

  const io = new SocketIOServer(server, {
    cors: { origin: process.env.NODE_ENV === "production" ? false : "*" },
  });
  setIo(io);

  const botManager = initBotManager(createSocketEmitter(io));

  io.on("connection", (socket) => {
    // MVP: broadcast global, klien filter by botId. Tidak perlu join room.
    socket.on("disconnect", () => {});
  });

  // Reconnect bot yang sebelumnya aktif.
  await botManager.start();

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
