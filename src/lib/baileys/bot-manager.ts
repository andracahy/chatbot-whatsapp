import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  jidDecode,
  jidNormalizedUser,
} from "@whiskeysockets/baileys";
import type {
  WASocket,
  WAMessage,
  AnyMessageContent,
  Contact,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import pino from "pino";
import { prisma } from "@/lib/db";
import { usePostgresAuthState } from "@/lib/baileys/auth-state";
import { persistMessage } from "@/lib/baileys/message-store";
import type { PersistedMessage } from "@/lib/baileys/message-store";
import { generateAutoReply } from "@/lib/ai/auto-reply";
import { upgradeConversationName } from "@/lib/baileys/display-name";
import { refreshAvatar, avatarStale } from "@/lib/baileys/avatar";
import { allowAutoReply } from "@/lib/ai/rate-limit";
import { trackMessage } from "@/lib/sla/tracker";
import type { RealtimeEmitter } from "@/lib/realtime";
import { toConversationView, toMessageView } from "@/lib/types";
import type { BotStatus } from "@prisma/client";

const logger = pino({
  level: process.env.NODE_ENV === "development" ? "warn" : "error",
});

const MAX_RECONNECT = 5;

// Digit nomor dari PN jid kontak ("628..@s.whatsapp.net" -> "628..").
// undefined bila field tak disediakan (contacts.update parsial) atau kosong.
function pnToDigits(jid: string | null | undefined): string | undefined {
  if (!jid) return undefined;
  const d = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return d || undefined;
}

// BotManager: singleton pemegang semua koneksi Baileys (Map<botId, socket>).
// Untuk 1-20 bot, single-process sudah cukup (tanpa queue/worker).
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
          // v7: sock.user.id = JID nomor telepon (PN), terpisah dari LID.
          const phone = sock.user?.id
            ? (jidDecode(sock.user.id)?.user ?? null)
            : null;
          // Grace 4s: setelah pairing, WA bisa kirim 515 (restartRequired)
          // untuk restart stream. Jangan flap status ke CONNECTED dulu —
          // tunggu koneksi stabil agar UI tidak berkedip CONNECTED→CONNECTING.
          const prev = this.graceTimers.get(botId);
          if (prev) clearTimeout(prev);
          this.graceTimers.set(
            botId,
            setTimeout(() => {
              this.graceTimers.delete(botId);
              if (!this.sockets.has(botId)) return; // ditutup selama grace
              prisma.bot
                .update({
                  where: { id: botId },
                  data: { status: "CONNECTED", phoneNumber: phone },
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

  // Catat pesan live + riwayat. Pisah dari connection.update agar rapi.
  private registerMessageHandlers(botId: string, sock: WASocket): void {
    // Pesan live (masuk & keluar). Download media untuk yang baru.
    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      for (const msg of messages) {
        try {
          const saved = await persistMessage({
            botId,
            msg,
            sock,
            downloadMedia: true,
          });
          if (!saved) continue;
          this.emitter.emitMessage(
            toConversationView(saved.conversation),
            toMessageView(saved.message),
          );
          // SLA: balasan KELUAR menutup burst apa pun type-nya (echo pesan
          // terkirim bisa datang sebagai "append", bukan "notify"). Pesan MASUK
          // hanya membuka burst saat "notify" agar sinkron riwayat tak palsu.
          if (saved.message.direction === "OUTBOUND" || type === "notify") {
            void trackMessage(saved.conversation, saved.message);
          }
          // Auto-reply hanya untuk pesan masuk baru.
          if (type === "notify") {
            const isMentioned =
              saved.conversation.type === "GROUP"
                ? this.isBotMentioned(sock, msg)
                : false;
            await this.maybeAutoReply(botId, sock, saved, msg, isMentioned);
          }
        } catch (err) {
          logger.error({ err, botId }, "gagal proses pesan live");
        }
      }
    });

    // Riwayat lama (best-effort). Tanpa download media (hemat storage).
    sock.ev.on("messaging-history.set", async ({ messages, contacts }) => {
      for (const msg of messages) {
        try {
          await persistMessage({ botId, msg, downloadMedia: false });
        } catch (err) {
          logger.error({ err, botId }, "gagal catat pesan history");
        }
      }
      // Kontak dari sync awal: simpan saja (jangan scan conversation — bisa ribuan).
      if (contacts?.length) void this.persistContacts(botId, contacts, false);
    });

    // Contact sync: address-book name (prioritas 2 display name).
    sock.ev.on("contacts.upsert", (contacts) => {
      void this.persistContacts(botId, contacts, false);
    });
    // Delta kecil → boleh upgrade nama percakapan yang sudah ada.
    sock.ev.on("contacts.update", (contacts) => {
      void this.persistContacts(botId, contacts as Contact[], true);
    });
  }

  // Simpan/refresh WhatsAppContact. `upgradeNames`=true → ikut upgrade
  // Conversation.name ke nama kontak (rank "contact"), tanpa menimpa Alvamitra.
  private async persistContacts(
    botId: string,
    contacts: Partial<Contact>[],
    upgradeNames: boolean,
  ): Promise<void> {
    for (const c of contacts) {
      if (!c.id) continue;
      const phoneNumber = pnToDigits(c.phoneNumber);
      // imgUrl bisa berupa URL asli ATAU sentinel 'changed'/'removed' (foto berubah).
      const isRealImg = typeof c.imgUrl === "string" && c.imgUrl.startsWith("http");
      const photoChanged = c.imgUrl === "changed" || c.imgUrl === "removed";
      try {
        // Hanya field yang ada (contacts.update bersifat parsial). Jangan simpan
        // sentinel ke imgUrl — hanya URL asli, atau null saat 'removed'.
        const fields = {
          ...(c.lid !== undefined ? { lid: c.lid ?? null } : {}),
          ...(phoneNumber !== undefined ? { phoneNumber } : {}),
          ...(c.name !== undefined ? { name: c.name ?? null } : {}),
          ...(c.notify !== undefined ? { notify: c.notify ?? null } : {}),
          ...(c.verifiedName !== undefined
            ? { verifiedName: c.verifiedName ?? null }
            : {}),
          ...(isRealImg
            ? { imgUrl: c.imgUrl }
            : c.imgUrl === "removed"
              ? { imgUrl: null }
              : {}),
        };
        await prisma.whatsAppContact.upsert({
          where: { botId_jid: { botId, jid: c.id } },
          create: { botId, jid: c.id, ...fields },
          update: { ...fields, lastSyncedAt: new Date() },
        });

        if (upgradeNames && c.name) {
          const convs = await prisma.conversation.findMany({
            where: {
              botId,
              type: "DIRECT",
              OR: [
                { remoteJid: c.id },
                ...(c.lid ? [{ remoteJid: c.lid }] : []),
                ...(phoneNumber ? [{ phoneNumber }] : []),
              ],
            },
            select: { id: true, name: true, nameSource: true },
          });
          for (const conv of convs) {
            await upgradeConversationName(conv.id, conv, {
              name: c.name,
              source: "contact",
            });
          }
        }

        // Foto profil berubah → refresh avatar percakapan terkait (fire-and-forget).
        const sock = this.sockets.get(botId);
        if (photoChanged && sock) {
          const convs = await prisma.conversation.findMany({
            where: {
              botId,
              OR: [
                { remoteJid: c.id },
                ...(c.lid ? [{ remoteJid: c.lid }] : []),
                ...(phoneNumber ? [{ phoneNumber }] : []),
              ],
            },
            select: { id: true, remoteJid: true, phoneNumber: true },
          });
          for (const conv of convs) {
            void refreshAvatar({
              botId,
              conversationId: conv.id,
              jid: conv.remoteJid,
              sock,
              phone: conv.phoneNumber,
            });
          }
        }
      } catch (err) {
        logger.error({ err, botId, jid: c.id }, "gagal simpan kontak");
      }
    }
  }

  // Apakah bot di-@mention dalam pesan grup? Bandingkan mentionedJid dengan
  // JID (PN) & LID bot — v7 bisa pakai keduanya.
  private isBotMentioned(sock: WASocket, msg: WAMessage): boolean {
    const mentioned =
      msg.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
    if (mentioned.length === 0) return false;
    const me = sock.user?.id ? jidNormalizedUser(sock.user.id) : null;
    const lid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : null;
    return mentioned.some((j) => {
      const n = jidNormalizedUser(j);
      return n === me || n === lid;
    });
  }

  // Balas otomatis dengan AI bila dikonfigurasi. Balasan dikirim balik via WA
  // → kembali ke messages.upsert (fromMe) → tercatat otomatis (tak perlu persist
  // manual). Aman: hanya bereaksi ke INBOUND, jadi tidak ada loop.
  private async maybeAutoReply(
    botId: string,
    sock: WASocket,
    saved: PersistedMessage,
    msg: WAMessage,
    isMentioned: boolean,
  ): Promise<void> {
    const jid = saved.conversation.remoteJid;
    // Anti-spam dulu (sebelum panggil AI, hemat biaya).
    if (!allowAutoReply(botId, jid)) return;

    const replies = await generateAutoReply({
      conversation: saved.conversation,
      message: saved.message,
      isMentioned,
    });
    if (replies.length === 0) return;

    // Di grup, quote pesan asli agar jelas membalas siapa. Bisa >1 pesan
    // (mis. salam harian terpisah + balasan AI) — kirim berurutan.
    const isGroup = saved.conversation.type === "GROUP";
    try {
      await sock.sendPresenceUpdate("composing", jid);
      for (const text of replies) {
        await sock.sendMessage(jid, { text }, isGroup ? { quoted: msg } : {});
      }
      await sock.sendPresenceUpdate("paused", jid);
    } catch (err) {
      logger.error({ err, botId }, "gagal kirim auto-reply");
    }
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

  /** Kirim media manual dari dashboard. Echo balik via upsert -> tercatat. */
  async sendMedia(
    botId: string,
    toJid: string,
    buffer: Buffer,
    mime: string,
    fileName: string,
    caption?: string,
    opts?: { ptt?: boolean; seconds?: number },
  ): Promise<void> {
    const sock = this.sockets.get(botId);
    if (!sock) throw new Error("Bot tidak online");
    const cap = caption?.trim() || undefined;
    let content: AnyMessageContent;
    if (mime.startsWith("image/")) {
      content = { image: buffer, caption: cap };
    } else if (mime.startsWith("video/")) {
      content = { video: buffer, caption: cap };
    } else if (mime.startsWith("audio/")) {
      // Voice note (ptt) → WhatsApp tampil sebagai pesan suara dgn waveform.
      content = {
        audio: buffer,
        mimetype: mime,
        ptt: opts?.ptt ?? false,
        ...(opts?.seconds ? { seconds: opts.seconds } : {}),
      };
    } else {
      // document wajib mimetype + fileName, kalau tidak file rusak di penerima.
      content = { document: buffer, mimetype: mime, fileName, caption: cap };
    }
    await sock.sendMessage(toJid, content);
  }

  /** Tandai pesan terakhir customer sebagai dibaca (centang biru). Best-effort. */
  async markRead(
    botId: string,
    jid: string,
    waMessageId: string,
    participant?: string | null,
  ): Promise<void> {
    const sock = this.sockets.get(botId);
    if (!sock) return;
    await sock
      .readMessages([
        {
          remoteJid: jid,
          id: waMessageId,
          fromMe: false,
          participant: participant ?? undefined,
        },
      ])
      .catch(() => undefined);
  }

  /** Edit pesan teks yang sudah dikirim (hanya fromMe, window WA ~15 mnt). */
  async editMessage(
    botId: string,
    jid: string,
    waMessageId: string,
    newText: string,
  ): Promise<void> {
    const sock = this.sockets.get(botId);
    if (!sock) throw new Error("Bot tidak online");
    await sock.sendMessage(jid, {
      text: newText,
      edit: { remoteJid: jid, id: waMessageId, fromMe: true },
    });
  }

  /** Tarik (revoke) pesan terkirim. */
  async revokeMessage(
    botId: string,
    jid: string,
    waMessageId: string,
  ): Promise<void> {
    const sock = this.sockets.get(botId);
    if (!sock) throw new Error("Bot tidak online");
    await sock.sendMessage(jid, {
      delete: { remoteJid: jid, id: waMessageId, fromMe: true },
    });
  }

  /**
   * Pastikan avatar percakapan ter-cache (on-demand, dipanggil endpoint avatar).
   * Refresh bila belum pernah / stale & bot online. Mengembalikan path terbaru.
   */
  async ensureAvatar(conversationId: string): Promise<string | null> {
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: {
        botId: true,
        remoteJid: true,
        phoneNumber: true,
        avatarPath: true,
        avatarUpdatedAt: true,
      },
    });
    if (!conv) return null;
    const sock = this.sockets.get(conv.botId);
    if (sock && avatarStale(conv.avatarUpdatedAt)) {
      await refreshAvatar({
        botId: conv.botId,
        conversationId,
        jid: conv.remoteJid,
        sock,
        phone: conv.phoneNumber,
      });
      const fresh = await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { avatarPath: true },
      });
      return fresh?.avatarPath ?? null;
    }
    return conv.avatarPath;
  }

  /** Subject grup (untuk nama percakapan grup). null bila gagal/bukan grup. */
  async getGroupSubject(botId: string, jid: string): Promise<string | null> {
    const sock = this.sockets.get(botId);
    if (!sock || !jid.endsWith("@g.us")) return null;
    try {
      const meta = await sock.groupMetadata(jid);
      return meta.subject ?? null;
    } catch {
      return null;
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
