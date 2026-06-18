import { downloadMediaMessage, jidNormalizedUser } from "@whiskeysockets/baileys";
import type { WAMessage, WASocket, proto } from "@whiskeysockets/baileys";
import type { MessageType } from "@prisma/client";
import pino from "pino";
import { prisma } from "@/lib/db";
import {
  compressImage,
  extFromMime,
  saveMediaBuffer,
} from "@/lib/baileys/media";
import { resolveInitialName, resolveSenderName } from "@/lib/baileys/display-name";
import { avatarStale, refreshAvatar } from "@/lib/baileys/avatar";

const logger = pino({ level: "error" });

interface ExtractedContent {
  type: MessageType;
  text: string | null;
  media: { mime?: string; name?: string } | null;
}

// Ambil tipe + teks + info media dari isi pesan WA. null = pesan non-konten
// (protocol/reaction/dll) yang tidak perlu dicatat.
function extractContent(message: WAMessage["message"]): ExtractedContent | null {
  if (!message) return null;
  // Unwrap pembungkus
  if (message.ephemeralMessage)
    return extractContent(message.ephemeralMessage.message);
  if (message.viewOnceMessage)
    return extractContent(message.viewOnceMessage.message);
  if (message.viewOnceMessageV2)
    return extractContent(message.viewOnceMessageV2.message);
  if (message.documentWithCaptionMessage)
    return extractContent(message.documentWithCaptionMessage.message);

  if (typeof message.conversation === "string")
    return { type: "TEXT", text: message.conversation, media: null };
  if (message.extendedTextMessage)
    return {
      type: "TEXT",
      text: message.extendedTextMessage.text ?? null,
      media: null,
    };
  if (message.imageMessage)
    return {
      type: "IMAGE",
      text: message.imageMessage.caption ?? null,
      media: { mime: message.imageMessage.mimetype ?? undefined },
    };
  if (message.videoMessage)
    return {
      type: "VIDEO",
      text: message.videoMessage.caption ?? null,
      media: { mime: message.videoMessage.mimetype ?? undefined },
    };
  if (message.audioMessage)
    return {
      type: "AUDIO",
      text: null,
      media: { mime: message.audioMessage.mimetype ?? undefined },
    };
  if (message.documentMessage)
    return {
      type: "DOCUMENT",
      text: message.documentMessage.caption ?? null,
      media: {
        mime: message.documentMessage.mimetype ?? undefined,
        name: message.documentMessage.fileName ?? undefined,
      },
    };
  if (message.stickerMessage)
    return {
      type: "STICKER",
      text: null,
      media: { mime: message.stickerMessage.mimetype ?? undefined },
    };

  return null; // protocolMessage, reactionMessage, dll -> abaikan
}

// Ambil digit nomor dari JID PN (mis. "628...@s.whatsapp.net" -> "628...").
function pnDigits(jid: string | null | undefined): string | null {
  if (!jid || !jid.endsWith("@s.whatsapp.net")) return null;
  const d = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return d || null;
}

// Resolusi PN dari LID lewat store mapping Baileys (fallback async bila alt
// tak tersedia, mis. saat history sync). signalRepository ada di socket runtime
// tapi tak selalu di tipe WASocket → akses via tipe sempit.
type LidResolver = {
  signalRepository?: {
    lidMapping?: { getPNForLID(lid: string): Promise<string | null> };
  };
};

// Nomor (PN) pengirim pesan grup. v7: participant bisa PN atau LID; PN sinkron
// tersedia di key.participantAlt (analog remoteJidAlt). Fallback async lewat
// store mapping bila hanya LID (mis. participantAlt kosong).
async function groupSenderPhone(
  msg: WAMessage,
  sock?: WASocket,
): Promise<string | null> {
  const sync = pnDigits(msg.key.participant) ?? pnDigits(msg.key.participantAlt);
  if (sync) return sync;
  const lid = msg.key.participant;
  if (lid && lid.endsWith("@lid") && sock) {
    const resolver = (sock as unknown as LidResolver).signalRepository?.lidMapping;
    if (resolver) {
      const pn = await resolver.getPNForLID(lid).catch(() => null);
      return pnDigits(pn);
    }
  }
  return null;
}

// PN dari satu JID apa pun (PN langsung, atau LID via store mapping).
async function jidToPhone(
  jid: string,
  sock?: WASocket,
): Promise<string | null> {
  const direct = pnDigits(jid);
  if (direct) return direct;
  if (jid.endsWith("@lid") && sock) {
    const resolver = (sock as unknown as LidResolver).signalRepository?.lidMapping;
    if (resolver) {
      const pn = await resolver.getPNForLID(jid).catch(() => null);
      return pnDigits(pn);
    }
  }
  return null;
}

// contextInfo (mention + reply) dari node konten apa pun.
function getContextInfo(
  message: WAMessage["message"],
): proto.IContextInfo | null {
  if (!message) return null;
  if (message.ephemeralMessage)
    return getContextInfo(message.ephemeralMessage.message);
  if (message.viewOnceMessage)
    return getContextInfo(message.viewOnceMessage.message);
  if (message.viewOnceMessageV2)
    return getContextInfo(message.viewOnceMessageV2.message);
  if (message.documentWithCaptionMessage)
    return getContextInfo(message.documentWithCaptionMessage.message);
  return (
    message.extendedTextMessage?.contextInfo ??
    message.imageMessage?.contextInfo ??
    message.videoMessage?.contextInfo ??
    message.documentMessage?.contextInfo ??
    message.audioMessage?.contextInfo ??
    message.stickerMessage?.contextInfo ??
    null
  );
}

// Nama bot — cache di globalThis (proses sama, instance modul berbeda; pola
// singleton decisions/003) agar bisa di-invalidate dari route saat bot di-rename.
const gCache = globalThis as unknown as {
  botNameCache?: Map<string, string | null>;
};
const botNameCache = (gCache.botNameCache ??= new Map<string, string | null>());

// Dipanggil route PATCH bot saat nama berubah → mention pakai nama baru.
export function invalidateBotName(botId: string): void {
  botNameCache.delete(botId);
}

async function botNameCached(botId: string): Promise<string | null> {
  if (botNameCache.has(botId)) return botNameCache.get(botId) ?? null;
  const bot = await prisma.bot
    .findUnique({ where: { id: botId }, select: { name: true } })
    .catch(() => null);
  const name = bot?.name ?? null;
  botNameCache.set(botId, name);
  return name;
}

function userpartOf(jid: string | null | undefined): string | null {
  if (!jid) return null;
  const u = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return u || null;
}

// Userpart JID & LID milik bot (untuk deteksi self-mention).
function botUserparts(sock?: WASocket): Set<string> {
  const set = new Set<string>();
  const add = (j?: string | null) => {
    const u = j ? userpartOf(jidNormalizedUser(j)) : null;
    if (u) set.add(u);
  };
  add(sock?.user?.id);
  add(sock?.user?.lid);
  return set;
}

// Ganti "@<nomor/lid>" di teks dengan "@<nama>". Mention bot → nama bot;
// mention lain → resolusi nama (Alvamitra/kontak) bila ada, jika tidak biarkan.
async function applyMentions(
  text: string | null,
  ctx: proto.IContextInfo | null,
  opts: { botId: string; sock?: WASocket },
): Promise<string | null> {
  const mentioned = ctx?.mentionedJid ?? [];
  if (!text || mentioned.length === 0) return text;
  const botParts = botUserparts(opts.sock);
  const botName = await botNameCached(opts.botId);
  let out = text;
  for (const jid of mentioned) {
    const up = userpartOf(jid);
    if (!up || !out.includes(`@${up}`)) continue;
    let name: string | null = null;
    if (botParts.has(up)) {
      name = botName;
    } else {
      const phone = await jidToPhone(jid, opts.sock);
      name = phone
        ? await resolveSenderName({ botId: opts.botId, jid, phone, pushName: null })
        : null;
    }
    if (name) out = out.split(`@${up}`).join(`@${name}`);
  }
  return out;
}

// Konteks reply: ambil preview pesan yang dibalas (dari DB bila ada, fallback
// dari isi quotedMessage). quotedSender = nama pengirim (bot → nama bot).
async function buildQuoted(
  ctx: proto.IContextInfo | null,
  opts: { botId: string; botName: string | null },
): Promise<{ quotedId: string; quotedText: string | null; quotedSender: string | null } | null> {
  const quotedId = ctx?.stanzaId;
  if (!quotedId) return null;

  const prior = await prisma.message
    .findUnique({
      where: { botId_waMessageId: { botId: opts.botId, waMessageId: quotedId } },
      select: { text: true, senderName: true, fromMe: true, type: true },
    })
    .catch(() => null);

  if (prior) {
    return {
      quotedId,
      quotedText: prior.text ?? `[${prior.type.toLowerCase()}]`,
      quotedSender: prior.fromMe ? opts.botName : (prior.senderName ?? null),
    };
  }

  // Tak ada di DB (mis. pesan lama) → derive dari isi quotedMessage.
  const c = ctx?.quotedMessage ? extractContent(ctx.quotedMessage) : null;
  return {
    quotedId,
    quotedText: c ? (c.text ?? `[${c.type.toLowerCase()}]`) : null,
    quotedSender: null,
  };
}

function tsToDate(ts: WAMessage["messageTimestamp"]): Date {
  if (!ts) return new Date();
  const seconds =
    typeof ts === "number"
      ? ts
      : typeof ts === "object" && "toNumber" in ts
        ? ts.toNumber()
        : Number(ts);
  return new Date(seconds * 1000);
}

export interface PersistedMessage {
  conversation: Awaited<ReturnType<typeof prisma.conversation.upsert>>;
  message: Awaited<ReturnType<typeof prisma.message.create>>;
}

// Persist 1 pesan WA (idempotent via botId+waMessageId). Dipakai oleh handler
// live (messages.upsert) dan history sync (messaging-history.set).
// downloadMedia=true hanya untuk pesan live (hemat storage saat history sync).
export async function persistMessage(opts: {
  botId: string;
  msg: WAMessage;
  sock?: WASocket;
  downloadMedia: boolean;
}): Promise<PersistedMessage | null> {
  const { botId, msg, sock, downloadMedia } = opts;
  const remoteJid = msg.key.remoteJid;
  const waMessageId = msg.key.id;
  if (!remoteJid || !waMessageId || remoteJid === "status@broadcast") {
    return null;
  }

  const content = extractContent(msg.message);
  if (!content) return null;

  // Dedup: lewati jika sudah ada.
  const existing = await prisma.message.findUnique({
    where: { botId_waMessageId: { botId, waMessageId } },
  });
  if (existing) return null;

  // Mention: ganti "@<nomor/lid>" → "@<nama>" (bot → nama bot). Mutasi content.text
  // agar preview & teks tersimpan konsisten.
  const ctx = getContextInfo(msg.message);
  content.text = await applyMentions(content.text, ctx, { botId, sock });

  const isGroup = remoteJid.endsWith("@g.us");
  const isLid = remoteJid.endsWith("@lid");
  const fromMe = Boolean(msg.key.fromMe);
  // PN untuk display: chat 1-1 ber-LID bawa PN di key.remoteJidAlt (sinkron).
  // Non-LID DIRECT: remoteJid sendiri sudah PN → biarkan null, UI fallback ke JID.
  const pnFromAlt =
    !isGroup && isLid ? pnDigits(msg.key.remoteJidAlt) : null;
  const senderJid = isGroup
    ? (msg.key.participant ?? undefined)
    : fromMe
      ? undefined
      : remoteJid;
  const senderName = msg.pushName ?? undefined;
  const timestamp = tsToDate(msg.messageTimestamp);
  const preview = content.text ?? `[${content.type.toLowerCase()}]`;

  // Nama pengirim grup: resolusi yang SAMA dengan DIRECT (Alvamitra → kontak →
  // pushName). Hanya pesan grup masuk LIVE (downloadMedia) agar tak membebani DB
  // saat history sync massal. Ter-cache per nomor.
  let resolvedSenderName = senderName ?? null;
  if (isGroup && !fromMe && downloadMedia) {
    const phone = await groupSenderPhone(msg, sock);
    resolvedSenderName = await resolveSenderName({
      botId,
      jid: senderJid,
      phone,
      pushName: senderName ?? null,
    });
  }
  // Prefix pengirim untuk preview grup (ala WhatsApp). fromMe → "Anda".
  const lastMessageSender = isGroup
    ? fromMe
      ? "Anda"
      : resolvedSenderName
    : null;

  // Hitung unread hanya untuk pesan masuk live (bukan history sync / fromMe).
  const bumpUnread = !fromMe && downloadMedia;
  const conversation = await prisma.conversation.upsert({
    where: { botId_remoteJid: { botId, remoteJid } },
    create: {
      botId,
      remoteJid,
      phoneNumber: pnFromAlt,
      type: isGroup ? "GROUP" : "DIRECT",
      name: isGroup ? null : fromMe ? null : (senderName ?? null),
      lastMessageAt: timestamp,
      lastMessageText: preview,
      lastMessageSender,
      unreadCount: bumpUnread ? 1 : 0,
    },
    update: {
      lastMessageAt: timestamp,
      lastMessageText: preview,
      lastMessageSender,
      // Isi phoneNumber bila baru tersedia (jangan timpa yang sudah ada).
      ...(pnFromAlt ? { phoneNumber: pnFromAlt } : {}),
      ...(bumpUnread ? { unreadCount: { increment: 1 } } : {}),
    },
  });

  // Fallback: LID tanpa alt (mis. history sync) → tanya store mapping Baileys.
  // Fire-and-forget, pola sama seperti resolusi nama grup.
  if (isLid && !conversation.phoneNumber && sock) {
    const resolver = (sock as unknown as LidResolver).signalRepository?.lidMapping;
    if (resolver) {
      void resolver
        .getPNForLID(remoteJid)
        .then((pn) => {
          const digits = pnDigits(pn);
          return digits
            ? prisma.conversation.update({
                where: { id: conversation.id },
                data: { phoneNumber: digits },
              })
            : null;
        })
        .catch(() => undefined);
    }
  }

  // Foto profil (avatar) — fire-and-forget, hanya pesan live, throttled TTL.
  if (downloadMedia && sock && avatarStale(conversation.avatarUpdatedAt)) {
    void refreshAvatar({
      botId,
      conversationId: conversation.id,
      jid: remoteJid,
      sock,
      phone: conversation.phoneNumber,
    });
  }

  // Resolusi nama grup (sekali, saat belum ada) — fire-and-forget, jangan blok.
  if (isGroup && !conversation.name && sock) {
    void sock
      .groupMetadata(remoteJid)
      .then((meta) =>
        meta?.subject
          ? prisma.conversation.update({
              where: { id: conversation.id },
              data: { name: meta.subject },
            })
          : null,
      )
      .catch(() => undefined);
  }

  // Display name DIRECT: prioritas Alvamitra → (contact via handler) → pushName.
  // Jalan sekali (nameSource masih null), fire-and-forget. UI handle fallback nomor/JID.
  if (!isGroup && conversation.nameSource === null) {
    const matchPhone = conversation.phoneNumber ?? pnDigits(remoteJid);
    void resolveInitialName({
      conversationId: conversation.id,
      botId,
      jid: remoteJid,
      currentName: conversation.name,
      phone: matchPhone,
    });
  }

  // Konteks reply (pesan yang dibalas) → tampil sebagai quote di bubble.
  const quoted = await buildQuoted(ctx, {
    botId,
    botName: await botNameCached(botId),
  });

  let message = await prisma.message.create({
    data: {
      conversationId: conversation.id,
      botId,
      waMessageId,
      direction: fromMe ? "OUTBOUND" : "INBOUND",
      fromMe,
      senderJid,
      senderName: resolvedSenderName,
      type: content.type,
      text: content.text,
      quotedId: quoted?.quotedId ?? null,
      quotedText: quoted?.quotedText ?? null,
      quotedSender: quoted?.quotedSender ?? null,
      mediaMime: content.media?.mime ?? null,
      mediaName: content.media?.name ?? null,
      timestamp,
    },
  });

  // Download media hanya untuk pesan live.
  if (downloadMedia && content.media && sock) {
    try {
      let buffer = (await downloadMediaMessage(
        msg,
        "buffer",
        {},
        { logger, reuploadRequest: sock.updateMediaMessage },
      )) as Buffer;
      let ext = extFromMime(content.media.mime, content.media.name);
      let mediaMime = content.media.mime ?? null;
      // Kompres hanya foto (bukan sticker/video/audio/dokumen).
      if (content.type === "IMAGE") {
        const c = await compressImage(buffer, content.media.mime);
        buffer = c.buffer;
        ext = c.ext;
        mediaMime = c.mime;
      }
      const mediaPath = await saveMediaBuffer(
        botId,
        `${message.id}.${ext}`,
        buffer,
      );
      message = await prisma.message.update({
        where: { id: message.id },
        data: { mediaPath, mediaMime },
      });
    } catch (err) {
      logger.error({ err, waMessageId }, "gagal download media");
    }
  }

  return { conversation, message };
}
