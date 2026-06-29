import type { WASocket, AnyMessageContent } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/db";
import { avatarStale, refreshAvatar } from "@/lib/baileys/avatar";
import { markOperatorSent } from "@/lib/baileys/operator-origin";

/**
 * Kirim pesan teks. Default `asOperator=true` (balas manual dashboard → ditandai
 * untuk kolom Takeover laporan). Set `asOperator=false` untuk kiriman non-operator
 * (mis. dari N8N) supaya tetap dihitung sebagai Bot Reply, bukan Takeover.
 */
export async function sendText(
  sockets: Map<string, WASocket>,
  botId: string,
  toJid: string,
  text: string,
  opts?: { asOperator?: boolean },
): Promise<void> {
  const sock = sockets.get(botId);
  if (!sock) throw new Error("Bot tidak online");
  const sent = await sock.sendMessage(toJid, { text });
  if (opts?.asOperator !== false) markOperatorSent(sent?.key?.id);
}

/**
 * Cek apakah nomor terdaftar di WhatsApp. `phone` = digit dengan kode negara
 * (mis. "628123..."). Mengembalikan JID kanonik untuk dikirimi, atau null bila
 * tidak terdaftar. Throw bila bot tidak online.
 */
export async function checkOnWhatsApp(
  sockets: Map<string, WASocket>,
  botId: string,
  phone: string,
): Promise<string | null> {
  const sock = sockets.get(botId);
  if (!sock) throw new Error("Bot tidak online");
  const results = await sock.onWhatsApp(phone);
  const hit = results?.find((r) => r.exists);
  return hit?.jid ?? null;
}

/** Kirim media manual dari dashboard. Echo balik via upsert -> tercatat. */
export async function sendMedia(
  sockets: Map<string, WASocket>,
  botId: string,
  toJid: string,
  buffer: Buffer,
  mime: string,
  fileName: string,
  caption?: string,
  opts?: { ptt?: boolean; seconds?: number },
): Promise<void> {
  const sock = sockets.get(botId);
  if (!sock) throw new Error("Bot tidak online");
  const cap = caption?.trim() || undefined;
  let content: AnyMessageContent;
  if (mime.startsWith("image/")) {
    content = { image: buffer, caption: cap };
  } else if (mime.startsWith("video/")) {
    content = { video: buffer, caption: cap };
  } else if (mime.startsWith("audio/")) {
    content = {
      audio: buffer,
      mimetype: mime,
      ptt: opts?.ptt ?? false,
      ...(opts?.seconds ? { seconds: opts.seconds } : {}),
    };
  } else {
    content = { document: buffer, mimetype: mime, fileName, caption: cap };
  }
  const sent = await sock.sendMessage(toJid, content);
  markOperatorSent(sent?.key?.id); // operator → tandai untuk kolom Takeover
}

/** Tandai pesan terakhir customer sebagai dibaca. Best-effort. */
export async function markRead(
  sockets: Map<string, WASocket>,
  botId: string,
  jid: string,
  waMessageId: string,
  participant?: string | null,
): Promise<void> {
  const sock = sockets.get(botId);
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
export async function editMessage(
  sockets: Map<string, WASocket>,
  botId: string,
  jid: string,
  waMessageId: string,
  newText: string,
): Promise<void> {
  const sock = sockets.get(botId);
  if (!sock) throw new Error("Bot tidak online");
  await sock.sendMessage(jid, {
    text: newText,
    edit: { remoteJid: jid, id: waMessageId, fromMe: true },
  });
}

/** Tarik (revoke) pesan terkirim. */
export async function revokeMessage(
  sockets: Map<string, WASocket>,
  botId: string,
  jid: string,
  waMessageId: string,
): Promise<void> {
  const sock = sockets.get(botId);
  if (!sock) throw new Error("Bot tidak online");
  await sock.sendMessage(jid, {
    delete: { remoteJid: jid, id: waMessageId, fromMe: true },
  });
}

/** Pastikan avatar percakapan ter-cache. Mengembalikan path terbaru. */
export async function ensureAvatar(
  sockets: Map<string, WASocket>,
  conversationId: string,
): Promise<string | null> {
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
  const sock = sockets.get(conv.botId);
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
export async function getGroupSubject(
  sockets: Map<string, WASocket>,
  botId: string,
  jid: string,
): Promise<string | null> {
  const sock = sockets.get(botId);
  if (!sock || !jid.endsWith("@g.us")) return null;
  try {
    const meta = await sock.groupMetadata(jid);
    return meta.subject ?? null;
  } catch {
    return null;
  }
}
