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
import { registerMessageHandlers } from "@/lib/baileys/bot-handler";
import * as send from "@/lib/baileys/bot-send";
import type { RealtimeEmitter } from "@/lib/realtime";
import type { BotStatus } from "@prisma/client";

const logger = pino({
  level: process.env.NODE_ENV === "development" ? "warn" : "error",
});

const MAX_RECONNECT = 5;

// Status code FATAL → JANGAN auto-reconnect (akan loop/sia-sia), butuh aksi manual.
// 440 connectionReplaced (sesi diambil device lain) · 403 forbidden (ditolak WA) ·
// 500 badSession (sesi rusak) · 411 multideviceMismatch (perlu pairing ulang).
const FATAL_CODES = new Set<number>([
  DisconnectReason.connectionReplaced,
  DisconnectReason.forbidden,
  DisconnectReason.badSession,
  DisconnectReason.multideviceMismatch,
]);

/** Label alasan disconnect untuk ditampilkan di halaman manajemen bot. */
function disconnectReasonLabel(code: number | undefined): string {
  switch (code) {
    case DisconnectReason.loggedOut:
      return "Logout dari WhatsApp";
    case DisconnectReason.connectionReplaced:
      return "Sesi digantikan perangkat lain";
    case DisconnectReason.forbidden:
      return "Akses ditolak WhatsApp";
    case DisconnectReason.badSession:
      return "Sesi rusak — hubungkan ulang (Ganti akun)";
    case DisconnectReason.multideviceMismatch:
      return "Multi-device mismatch — scan ulang";
    case DisconnectReason.restartRequired:
      return "Restart stream diperlukan";
    case DisconnectReason.connectionClosed:
      return "Koneksi tertutup";
    case DisconnectReason.connectionLost:
      return "Koneksi terputus";
    case DisconnectReason.unavailableService:
      return "Layanan WhatsApp tidak tersedia";
    default:
      return "Terputus";
  }
}

/**
 * BotManager: singleton pemegang semua koneksi Baileys (Map<botId, socket>).
 * Bertanggung jawab atas lifecycle (connect/disconnect/reconnect/logout/delete).
 * Logic handler pesan → bot-handler.ts, kirim pesan → bot-send.ts.
 */
export class BotManager {
  private sockets = new Map<string, WASocket>();
  private reconnectAttempts = new Map<string, number>();
  private starting = new Set<string>(); // guard double-connect
  private intentionalClose = new Set<string>(); // teardown disengaja
  private graceTimers = new Map<string, NodeJS.Timeout>(); // grace period pasca-QR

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
      registerMessageHandlers(botId, sock, this.emitter, this.sockets);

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
          const phone = sock.user?.id
            ? (jidDecode(sock.user.id)?.user ?? null)
            : null;
          // Grace 4s: setelah pairing, WA bisa kirim 515 (restartRequired)
          // untuk restart stream. Jangan flap status ke CONNECTED dulu.
          const prev = this.graceTimers.get(botId);
          if (prev) clearTimeout(prev);
          this.graceTimers.set(
            botId,
            setTimeout(() => {
              this.graceTimers.delete(botId);
              if (!this.sockets.has(botId)) return;
              prisma.bot
                .update({
                  where: { id: botId },
                  data: {
                    status: "CONNECTED",
                    phoneNumber: phone,
                    lastConnectedAt: new Date(),
                    lastError: null,
                    lastDisconnectReason: null,
                    reconnectAttempts: 0,
                  },
                })
                .then(() => this.emitter.emitStatus(botId, "CONNECTED"))
                .catch(() => undefined);
            }, 4000),
          );
        }

        if (connection === "close") {
          const t = this.graceTimers.get(botId);
          if (t) {
            clearTimeout(t);
            this.graceTimers.delete(botId);
          }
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

  /** Paksa koneksi baru untuk QR baru (teardown socket lama tanpa logout WA). */
  async reconnectFresh(botId: string): Promise<void> {
    const sock = this.sockets.get(botId);
    if (sock) {
      this.intentionalClose.add(botId);
      try {
        sock.end(undefined);
      } catch {
        // abaikan
      }
      this.sockets.delete(botId);
    }
    this.starting.delete(botId);
    this.reconnectAttempts.set(botId, 0);
    await this.setStatusSafe(botId, "CONNECTING");
    await this.connect(botId);
  }

  /**
   * Putuskan koneksi TANPA logout: session di DB tetap valid → "Hubungkan" lagi
   * tidak perlu scan QR. Beda dari logout() yang menghapus creds.
   */
  async disconnect(botId: string): Promise<void> {
    const t = this.graceTimers.get(botId);
    if (t) {
      clearTimeout(t);
      this.graceTimers.delete(botId);
    }
    const sock = this.sockets.get(botId);
    this.intentionalClose.add(botId); // cegah auto-reconnect saat close event
    if (sock) {
      try {
        sock.end(undefined);
      } catch {
        // abaikan
      }
      this.sockets.delete(botId);
    }
    this.reconnectAttempts.delete(botId);
    await this.setStatusSafe(botId, "DISCONNECTED");
  }

  /** Logout dari WhatsApp + hapus session. Bot tetap ada, perlu scan ulang. */
  async logout(botId: string): Promise<void> {
    const t = this.graceTimers.get(botId);
    if (t) {
      clearTimeout(t);
      this.graceTimers.delete(botId);
    }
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
    const t = this.graceTimers.get(botId);
    if (t) {
      clearTimeout(t);
      this.graceTimers.delete(botId);
    }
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
    await prisma.bot.delete({ where: { id: botId } }).catch(() => undefined);
  }

  // --- Delegasi ke bot-send.ts ---

  async sendText(
    botId: string,
    toJid: string,
    text: string,
    opts?: { asOperator?: boolean },
  ): Promise<void> {
    return send.sendText(this.sockets, botId, toJid, text, opts);
  }

  /** Cek nomor terdaftar di WA → JID kanonik, atau null bila tidak ada. */
  async checkOnWhatsApp(botId: string, phone: string): Promise<string | null> {
    return send.checkOnWhatsApp(this.sockets, botId, phone);
  }

  async sendMedia(
    botId: string,
    toJid: string,
    buffer: Buffer,
    mime: string,
    fileName: string,
    caption?: string,
    opts?: { ptt?: boolean; seconds?: number },
  ): Promise<void> {
    return send.sendMedia(this.sockets, botId, toJid, buffer, mime, fileName, caption, opts);
  }

  async markRead(
    botId: string,
    jid: string,
    waMessageId: string,
    participant?: string | null,
  ): Promise<void> {
    return send.markRead(this.sockets, botId, jid, waMessageId, participant);
  }

  async editMessage(
    botId: string,
    jid: string,
    waMessageId: string,
    newText: string,
  ): Promise<void> {
    return send.editMessage(this.sockets, botId, jid, waMessageId, newText);
  }

  async revokeMessage(
    botId: string,
    jid: string,
    waMessageId: string,
  ): Promise<void> {
    return send.revokeMessage(this.sockets, botId, jid, waMessageId);
  }

  async ensureAvatar(conversationId: string): Promise<string | null> {
    return send.ensureAvatar(this.sockets, conversationId);
  }

  async getGroupSubject(botId: string, jid: string): Promise<string | null> {
    return send.getGroupSubject(this.sockets, botId, jid);
  }

  // --- Internal lifecycle helpers ---

  private async handleClose(
    botId: string,
    statusCode: number | undefined,
    clearAll: () => Promise<void>,
  ): Promise<void> {
    if (this.intentionalClose.has(botId)) {
      this.intentionalClose.delete(botId);
      return;
    }
    const reason = disconnectReasonLabel(statusCode);

    // loggedOut (401): hapus creds, JANGAN reconnect (perlu scan ulang).
    if (statusCode === DisconnectReason.loggedOut) {
      await clearAll();
      await this.recordClose(botId, "LOGGED_OUT", reason);
      return;
    }
    // restartRequired (515): pasca-pairing WA minta restart stream → reconnect
    // langsung, bukan kegagalan (jangan tambah attempt).
    if (statusCode === DisconnectReason.restartRequired) {
      this.connect(botId).catch((err) =>
        logger.error({ err, botId }, "gagal restart-required reconnect"),
      );
      return;
    }
    // FATAL: stop, status ERROR, tunggu aksi manual (Hubungkan/Ganti akun).
    if (statusCode !== undefined && FATAL_CODES.has(statusCode)) {
      this.reconnectAttempts.delete(botId);
      await this.recordClose(botId, "ERROR", reason);
      return;
    }
    // TRANSIENT (network/timeout/closed): backoff reconnect sampai MAX_RECONNECT.
    const attempts = (this.reconnectAttempts.get(botId) ?? 0) + 1;
    this.reconnectAttempts.set(botId, attempts);
    if (attempts > MAX_RECONNECT) {
      this.reconnectAttempts.set(botId, 0);
      await this.recordClose(
        botId,
        "DISCONNECTED",
        `${reason} (gagal reconnect ${MAX_RECONNECT}×)`,
      );
      return;
    }
    // Simpan progres reconnect (status dibiarkan; UI tetap menampilkan badge terakhir).
    await prisma.bot
      .update({
        where: { id: botId },
        data: { lastDisconnectReason: reason, reconnectAttempts: attempts },
      })
      .catch(() => undefined);
    const delay = Math.min(30_000, 1_000 * 2 ** attempts);
    setTimeout(() => {
      this.connect(botId).catch((err) =>
        logger.error({ err, botId }, "gagal reconnect backoff"),
      );
    }, delay);
  }

  /** Tutup terminal: set status + observability (reason) sekaligus, reset attempts. */
  private async recordClose(
    botId: string,
    status: BotStatus,
    reason: string,
  ): Promise<void> {
    try {
      await prisma.bot.update({
        where: { id: botId },
        data: {
          status,
          lastDisconnectReason: reason,
          lastError: status === "ERROR" ? reason : null,
          reconnectAttempts: 0,
        },
      });
      this.emitter.emitStatus(botId, status);
    } catch {
      // bot mungkin sudah dihapus; abaikan
    }
  }

  private async setStatus(botId: string, status: BotStatus): Promise<void> {
    await prisma.bot.update({ where: { id: botId }, data: { status } });
    this.emitter.emitStatus(botId, status);
  }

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
