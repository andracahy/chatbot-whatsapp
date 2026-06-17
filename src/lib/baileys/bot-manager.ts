import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  jidDecode,
} from "@whiskeysockets/baileys";
import type { WASocket } from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import pino from "pino";
import { prisma } from "@/lib/db";
import { usePostgresAuthState } from "@/lib/baileys/auth-state";
import { persistMessage } from "@/lib/baileys/message-store";
import type { RealtimeEmitter } from "@/lib/realtime";
import { toConversationView, toMessageView } from "@/lib/types";
import type { BotStatus } from "@prisma/client";

const logger = pino({
  level: process.env.NODE_ENV === "development" ? "warn" : "error",
});

const MAX_RECONNECT = 5;

// BotManager: singleton pemegang semua koneksi Baileys (Map<botId, socket>).
// Untuk 1-20 bot, single-process sudah cukup (tanpa queue/worker).
export class BotManager {
  private sockets = new Map<string, WASocket>();
  private reconnectAttempts = new Map<string, number>();
  private starting = new Set<string>(); // guard double-connect
  private intentionalClose = new Set<string>(); // teardown disengaja

  constructor(private emitter: RealtimeEmitter) {}

  /** Saat server boot: reconnect bot yang sebelumnya aktif. */
  async start(): Promise<void> {
    const bots = await prisma.bot.findMany({
      where: { status: { in: ["CONNECTED", "CONNECTING", "QR"] } },
      select: { id: true },
    });
    for (const bot of bots) {
      this.connect(bot.id).catch((err) =>
        logger.error({ err, botId: bot.id }, "gagal reconnect saat boot"),
      );
    }
  }

  isOnline(botId: string): boolean {
    return this.sockets.has(botId);
  }

  /** Buat/aktifkan koneksi untuk satu bot. Idempotent. */
  async connect(botId: string): Promise<void> {
    if (this.sockets.has(botId) || this.starting.has(botId)) return;
    this.starting.add(botId);
    try {
      const { state, saveCreds, clearAll } = await usePostgresAuthState(botId);
      const { version } = await fetchLatestBaileysVersion();

      const sock = makeWASocket({
        version,
        auth: state,
        logger,
        browser: Browsers.ubuntu("Chrome"),
        // true: emulasi desktop -> WhatsApp kirim riwayat chat lama via
        // messaging-history.set (best-effort). Wajib true di v7 agar history
        // tidak di-drop diam-diam.
        syncFullHistory: true,
      });
      this.sockets.set(botId, sock);
      this.intentionalClose.delete(botId);

      sock.ev.on("creds.update", saveCreds);
      this.registerMessageHandlers(botId, sock);

      sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          await this.setStatus(botId, "QR");
          const dataUrl = await QRCode.toDataURL(qr);
          this.emitter.emitQr(botId, dataUrl);
        }

        if (connection === "connecting") {
          await this.setStatus(botId, "CONNECTING");
        }

        if (connection === "open") {
          this.reconnectAttempts.set(botId, 0);
          // v7: sock.user.id = JID nomor telepon (PN), terpisah dari LID
          // (sock.user.lid). jidDecode mengambil bagian nomor dengan benar.
          const phone = sock.user?.id
            ? (jidDecode(sock.user.id)?.user ?? null)
            : null;
          await prisma.bot.update({
            where: { id: botId },
            data: { status: "CONNECTED", phoneNumber: phone },
          });
          this.emitter.emitStatus(botId, "CONNECTED");
        }

        if (connection === "close") {
          this.sockets.delete(botId);
          const statusCode = (
            lastDisconnect?.error as { output?: { statusCode?: number } }
          )?.output?.statusCode;
          await this.handleClose(botId, statusCode, clearAll);
        }
      });
    } finally {
      this.starting.delete(botId);
    }
  }

  // Catat pesan live + riwayat. Pisah dari connection.update agar rapi.
  private registerMessageHandlers(botId: string, sock: WASocket): void {
    // Pesan live (masuk & keluar). Download media untuk yang baru.
    sock.ev.on("messages.upsert", async ({ messages }) => {
      for (const msg of messages) {
        try {
          const saved = await persistMessage({
            botId,
            msg,
            sock,
            downloadMedia: true,
          });
          if (saved) {
            this.emitter.emitMessage(
              toConversationView(saved.conversation),
              toMessageView(saved.message),
            );
          }
        } catch (err) {
          logger.error({ err, botId }, "gagal catat pesan live");
        }
      }
    });

    // Riwayat lama (best-effort). Tanpa download media (hemat storage).
    sock.ev.on("messaging-history.set", async ({ messages }) => {
      for (const msg of messages) {
        try {
          await persistMessage({ botId, msg, downloadMedia: false });
        } catch (err) {
          logger.error({ err, botId }, "gagal catat pesan history");
        }
      }
    });
  }

  /** Kirim pesan teks (balas manual dari dashboard). */
  async sendText(botId: string, toJid: string, text: string): Promise<void> {
    const sock = this.sockets.get(botId);
    if (!sock) {
      throw new Error("Bot tidak online");
    }
    // Hasil kirim akan kembali via messages.upsert (fromMe) -> tercatat otomatis.
    await sock.sendMessage(toJid, { text });
  }

  private async handleClose(
    botId: string,
    statusCode: number | undefined,
    clearAll: () => Promise<void>,
  ): Promise<void> {
    // Teardown disengaja (logout/delete) -> jangan reconnect.
    if (this.intentionalClose.has(botId)) {
      this.intentionalClose.delete(botId);
      return;
    }

    // Logout dari sisi WhatsApp -> session tidak valid lagi, perlu scan ulang.
    if (statusCode === DisconnectReason.loggedOut) {
      await clearAll();
      await this.setStatusSafe(botId, "LOGGED_OUT");
      return;
    }

    // WA minta restart (umumnya setelah scan QR pertama) -> langsung reconnect.
    if (statusCode === DisconnectReason.restartRequired) {
      this.connect(botId).catch((err) =>
        logger.error({ err, botId }, "gagal restart-required reconnect"),
      );
      return;
    }

    // Selain itu: reconnect dengan exponential backoff, batasi percobaan.
    const attempts = (this.reconnectAttempts.get(botId) ?? 0) + 1;
    this.reconnectAttempts.set(botId, attempts);
    if (attempts > MAX_RECONNECT) {
      this.reconnectAttempts.set(botId, 0);
      await this.setStatusSafe(botId, "DISCONNECTED");
      return;
    }
    const delay = Math.min(30_000, 1_000 * 2 ** attempts);
    setTimeout(() => {
      this.connect(botId).catch((err) =>
        logger.error({ err, botId }, "gagal reconnect backoff"),
      );
    }, delay);
  }

  /** Logout dari WhatsApp + hapus session. Bot tetap ada, perlu scan ulang. */
  async logout(botId: string): Promise<void> {
    const sock = this.sockets.get(botId);
    this.intentionalClose.add(botId);
    if (sock) {
      try {
        await sock.logout();
      } catch {
        // abaikan; tetap lanjut teardown
      }
      sock.end(undefined);
      this.sockets.delete(botId);
    }
    const { clearAll } = await usePostgresAuthState(botId);
    await clearAll();
    await this.setStatusSafe(botId, "LOGGED_OUT");
  }

  /** Hapus bot sepenuhnya (logout + cascade delete row). */
  async deleteBot(botId: string): Promise<void> {
    const sock = this.sockets.get(botId);
    this.intentionalClose.add(botId);
    if (sock) {
      try {
        await sock.logout();
      } catch {
        // abaikan
      }
      sock.end(undefined);
      this.sockets.delete(botId);
    }
    // Cascade menghapus session & signal keys (lihat schema).
    await prisma.bot.delete({ where: { id: botId } }).catch(() => undefined);
  }

  private async setStatus(botId: string, status: BotStatus): Promise<void> {
    await prisma.bot.update({ where: { id: botId }, data: { status } });
    this.emitter.emitStatus(botId, status);
  }

  // Versi aman: tidak melempar jika bot sudah terhapus.
  private async setStatusSafe(botId: string, status: BotStatus): Promise<void> {
    try {
      await this.setStatus(botId, status);
    } catch {
      // bot mungkin sudah dihapus; abaikan
    }
  }
}

// Singleton di globalThis (lintas custom server + API routes).
const g = globalThis as unknown as { botManager?: BotManager };

export function initBotManager(emitter: RealtimeEmitter): BotManager {
  if (!g.botManager) {
    g.botManager = new BotManager(emitter);
  }
  return g.botManager;
}

export function getBotManager(): BotManager {
  if (!g.botManager) {
    throw new Error(
      "BotManager belum diinisialisasi. Pastikan dijalankan via custom server (server.ts).",
    );
  }
  return g.botManager;
}
