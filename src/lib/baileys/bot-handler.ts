import type { WASocket, WAMessage, Contact } from "@whiskeysockets/baileys";
import { jidNormalizedUser } from "@whiskeysockets/baileys";
import pino from "pino";
import { prisma } from "@/lib/db";
import { persistMessage, applyMessageUpdate, persistReaction } from "@/lib/baileys/message-store";
import type { PersistedMessage } from "@/lib/baileys/message-store";
import { emitMessageUpdate, emitReactionUpdate } from "@/lib/realtime";
import { generateAutoReply } from "@/lib/ai/auto-reply";
import { markSystemSent } from "@/lib/baileys/system-origin";
import { upgradeConversationName } from "@/lib/baileys/display-name";
import { refreshAvatar } from "@/lib/baileys/avatar";
import { allowAutoReply } from "@/lib/ai/rate-limit";
import {
  trackMessage,
  reconcileAfterRevoke,
  markRepliedByReaction,
} from "@/lib/sla/tracker";
import type { RealtimeEmitter } from "@/lib/realtime";
import { toConversationView, toMessageView } from "@/lib/types";
import { phoneFromJid, isNumericName } from "@/lib/phone";

const logger = pino({
  level: process.env.NODE_ENV === "development" ? "warn" : "error",
});

/** Daftarkan event handler pesan ke socket: live, history, contacts. */
export function registerMessageHandlers(
  botId: string,
  sock: WASocket,
  emitter: RealtimeEmitter,
  sockets: Map<string, WASocket>,
): void {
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
        emitter.emitMessage(
          toConversationView(saved.conversation),
          toMessageView(saved.message),
        );
        if (saved.message.direction === "OUTBOUND" || type === "notify") {
          void trackMessage(saved.conversation, saved.message);
        }
        if (type === "notify") {
          const isMentioned =
            saved.conversation.type === "GROUP"
              ? isBotMentioned(sock, msg)
              : false;
          await maybeAutoReply(botId, sock, saved, msg, isMentioned);
        }
      } catch (err) {
        logger.error({ err, botId }, "gagal proses pesan live");
      }
    }
  });

  // Edit/revoke dari device lain (mis. customer tarik pesannya) → cermin ke DB
  // + siarkan ke dashboard. Datang via messages.update (protocolMessage WA).
  sock.ev.on("messages.update", async (updates) => {
    for (const u of updates) {
      try {
        const res = await applyMessageUpdate({
          botId,
          key: u.key,
          update: u.update,
          sock,
        });
        if (!res) continue;
        emitMessageUpdate(botId, toMessageView(res.message));
        // Pesan ditarik bisa mengosongkan antrian "Belum Dibalas" → rekonsiliasi
        // burst SLA agar tak menggantung tanpa isi pesan.
        if (res.message.revoked) await reconcileAfterRevoke(res.conversation);
      } catch (err) {
        logger.error({ err, botId }, "gagal proses update pesan");
      }
    }
  });

  // Reaksi emoji (👍 ❤️ dll). Baileys mengirim lewat event khusus, BUKAN
  // messages.upsert. `key` = pesan yang direaksi; `reaction.key` = pengirim
  // reaksi; `reaction.text` kosong = reaksi dicabut. Lihat persistReaction.
  sock.ev.on("messages.reaction", async (reactions) => {
    for (const { key, reaction } of reactions) {
      try {
        const saved = await persistReaction({
          botId,
          targetKey: key,
          reactionKey: reaction.key ?? key,
          emoji: reaction.text ?? "",
        });
        if (saved) {
          emitReactionUpdate(botId, saved);
          // Reaksi dari CS/operator (senderJid "me", bukan pencabutan) dihitung
          // sebagai balasan → tutup burst SLA "Belum Dibalas".
          if (saved.senderJid === "me" && saved.emoji !== "") {
            // senderTimestampMs sudah dalam milidetik (bisa Long) — beda dari
            // messageTimestamp yang detik. Fallback ke waktu sekarang bila kosong.
            const tsMs = reaction.senderTimestampMs;
            const ms =
              tsMs == null
                ? NaN
                : typeof tsMs === "object" && "toNumber" in tsMs
                  ? tsMs.toNumber()
                  : Number(tsMs);
            const reactedAt = Number.isFinite(ms) ? new Date(ms) : new Date();
            void markRepliedByReaction(saved.conversationId, reactedAt);
          }
        }
      } catch (err) {
        logger.error({ err, botId }, "gagal proses reaksi");
      }
    }
  });

  sock.ev.on("messaging-history.set", async ({ messages, contacts }) => {
    for (const msg of messages) {
      try {
        await persistMessage({ botId, msg, downloadMedia: false });
      } catch (err) {
        logger.error({ err, botId }, "gagal catat pesan history");
      }
    }
    if (contacts?.length) void persistContacts(botId, contacts, false, sockets);
  });

  sock.ev.on("contacts.upsert", (contacts) => {
    void persistContacts(botId, contacts, false, sockets);
  });
  sock.ev.on("contacts.update", (contacts) => {
    void persistContacts(botId, contacts as Contact[], true, sockets);
  });
}

/** Simpan/refresh WhatsAppContact. `upgradeNames`=true → ikut upgrade Conversation.name. */
export async function persistContacts(
  botId: string,
  contacts: Partial<Contact>[],
  upgradeNames: boolean,
  sockets: Map<string, WASocket>,
): Promise<void> {
  for (const c of contacts) {
    if (!c.id) continue;
    const phoneNumber = phoneFromJid(c.phoneNumber) ?? undefined;
    const isRealImg = typeof c.imgUrl === "string" && c.imgUrl.startsWith("http");
    const photoChanged = c.imgUrl === "changed" || c.imgUrl === "removed";
    // WA kirim nomor ter-mask ("+62••••••06") sebagai `name` kontak tak tersimpan.
    // Itu bukan nama asli → jangan simpan/pakai (UI fallback ke nomor penuh).
    const realName = c.name && !isNumericName(c.name) ? c.name : null;
    try {
      const fields = {
        ...(c.lid !== undefined ? { lid: c.lid ?? null } : {}),
        ...(phoneNumber !== undefined ? { phoneNumber } : {}),
        ...(c.name !== undefined ? { name: realName } : {}),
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

      if (upgradeNames && realName) {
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
            name: realName,
            source: "contact",
          });
        }
      }

      const sock = sockets.get(botId);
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

function isBotMentioned(sock: WASocket, msg: WAMessage): boolean {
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

async function maybeAutoReply(
  botId: string,
  sock: WASocket,
  saved: PersistedMessage,
  msg: WAMessage,
  isMentioned: boolean,
): Promise<void> {
  const jid = saved.conversation.remoteJid;
  if (!allowAutoReply(botId, jid)) return;

  const replies = await generateAutoReply({
    conversation: saved.conversation,
    message: saved.message,
    isMentioned,
  });
  if (replies.length === 0) return;

  const isGroup = saved.conversation.type === "GROUP";
  try {
    await sock.sendPresenceUpdate("composing", jid);
    for (const reply of replies) {
      const sent = await sock.sendMessage(jid, { text: reply.text }, isGroup ? { quoted: msg } : {});
      // Template sistem (closed-message) → tandai agar dikecualikan dari memory AI.
      if (reply.system) markSystemSent(sent?.key?.id);
    }
    await sock.sendPresenceUpdate("paused", jid);
  } catch (err) {
    logger.error({ err, botId }, "gagal kirim auto-reply");
  }
}
