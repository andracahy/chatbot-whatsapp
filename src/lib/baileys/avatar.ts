import type { WASocket } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/db";
import { saveMediaBuffer } from "@/lib/baileys/media";

// TTL refresh foto profil (cek ulang maks sekali per rentang ini).
const AVATAR_TTL_MS = 24 * 60 * 60 * 1000;

// Avatar perlu di-refresh? (belum pernah / lebih tua dari TTL)
export function avatarStale(updatedAt: Date | null | undefined): boolean {
  if (!updatedAt) return true;
  return Date.now() - updatedAt.getTime() > AVATAR_TTL_MS;
}

type LidResolver = {
  signalRepository?: {
    lidMapping?: { getPNForLID(lid: string): Promise<string | null> };
  };
};

// Resolve LID → PN JID (strip device id ":0") via signal mapping Baileys.
// WhatsApp tak emit foto profil untuk LID langsung — perlu PN. (pola referensi)
async function resolveLidToPn(
  sock: WASocket,
  lid: string,
): Promise<string | null> {
  try {
    const repo = (sock as unknown as LidResolver).signalRepository;
    const raw = await repo?.lidMapping?.getPNForLID?.(lid);
    if (!raw) return null;
    return raw.replace(/:\d+@/, "@"); // 628..:0@s.whatsapp.net → 628..@s.whatsapp.net
  } catch {
    return null;
  }
}

/**
 * Ambil foto profil WA → unduh & cache ke disk → update Conversation.
 * Fire-and-forget. URL CDN WA kedaluwarsa → simpan byte-nya, bukan URL.
 * Untuk JID LID: resolve dulu ke PN (getPNForLID + strip device) lalu query PN
 * — WA tak respons untuk LID langsung. `undefined`/timeout → negative cache.
 */
export async function refreshAvatar(opts: {
  botId: string;
  conversationId: string;
  jid: string;
  sock: WASocket;
  phone?: string | null;
}): Promise<void> {
  const { botId, conversationId, jid, sock, phone } = opts;
  const markChecked = (avatarPath: string | null) =>
    prisma.conversation
      .update({
        where: { id: conversationId },
        data: { avatarPath, avatarUpdatedAt: new Date() },
      })
      .catch(() => undefined);

  try {
    // Tentukan JID yang dipakai untuk query foto.
    let lookupJid = jid;
    if (jid.endsWith("@lid")) {
      // Prioritas: mapping signal (authoritative); fallback nomor tersimpan.
      lookupJid =
        (await resolveLidToPn(sock, jid)) ??
        (phone ? `${phone}@s.whatsapp.net` : "");
      if (!lookupJid) {
        await markChecked(null);
        return;
      }
    }

    // 'image' (full) + timeout 5s (race) — WA kadang diam, jangan menggantung.
    let url: string | undefined;
    try {
      url = await Promise.race([
        sock.profilePictureUrl(lookupJid, "image"),
        new Promise<undefined>((r) => setTimeout(() => r(undefined), 5_000)),
      ]);
    } catch {
      url = undefined;
    }
    console.log(
      `[avatar] ${conversationId} lookup=${lookupJid} url=${url ? "OK" : "kosong/timeout"}`,
    );
    if (!url) {
      await markChecked(null);
      return;
    }

    const res = await fetch(url);
    if (!res.ok) {
      await markChecked(null);
      return;
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0) {
      await markChecked(null);
      return;
    }
    const avatarPath = await saveMediaBuffer(
      botId,
      `avatar-${conversationId}.jpg`,
      buffer,
    );
    await markChecked(avatarPath);
  } catch {
    // gagal/timeout → biarkan; dicoba lagi setelah TTL.
  }
}
