import { downloadMediaMessage } from "@whiskeysockets/baileys";
import type { WAMessage, WASocket } from "@whiskeysockets/baileys";
import type { MessageType } from "@prisma/client";
import pino from "pino";
import { prisma } from "@/lib/db";
import { extFromMime, saveMediaBuffer } from "@/lib/baileys/media";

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

  const isGroup = remoteJid.endsWith("@g.us");
  const fromMe = Boolean(msg.key.fromMe);
  const senderJid = isGroup
    ? (msg.key.participant ?? undefined)
    : fromMe
      ? undefined
      : remoteJid;
  const senderName = msg.pushName ?? undefined;
  const timestamp = tsToDate(msg.messageTimestamp);
  const preview = content.text ?? `[${content.type.toLowerCase()}]`;

  const conversation = await prisma.conversation.upsert({
    where: { botId_remoteJid: { botId, remoteJid } },
    create: {
      botId,
      remoteJid,
      type: isGroup ? "GROUP" : "DIRECT",
      name: isGroup ? null : fromMe ? null : (senderName ?? null),
      lastMessageAt: timestamp,
      lastMessageText: preview,
    },
    update: { lastMessageAt: timestamp, lastMessageText: preview },
  });

  let message = await prisma.message.create({
    data: {
      conversationId: conversation.id,
      botId,
      waMessageId,
      direction: fromMe ? "OUTBOUND" : "INBOUND",
      fromMe,
      senderJid,
      senderName: senderName ?? null,
      type: content.type,
      text: content.text,
      mediaMime: content.media?.mime ?? null,
      mediaName: content.media?.name ?? null,
      timestamp,
    },
  });

  // Download media hanya untuk pesan live.
  if (downloadMedia && content.media && sock) {
    try {
      const buffer = (await downloadMediaMessage(
        msg,
        "buffer",
        {},
        { logger, reuploadRequest: sock.updateMediaMessage },
      )) as Buffer;
      const ext = extFromMime(content.media.mime, content.media.name);
      const mediaPath = await saveMediaBuffer(
        botId,
        `${message.id}.${ext}`,
        buffer,
      );
      message = await prisma.message.update({
        where: { id: message.id },
        data: { mediaPath },
      });
    } catch (err) {
      logger.error({ err, waMessageId }, "gagal download media");
    }
  }

  return { conversation, message };
}
