import { prisma } from "@/lib/db";
import { findNamaByPhone } from "@/lib/external-db/alvamitra";
import { isNumericName } from "@/lib/phone";

// Resolusi display name percakapan dengan prioritas:
//   1. Alvamitra (tb_data_pengguna) by nomor telp
//   2. Nama kontak WhatsApp (contact sync) — via handler contacts.*
//   3. pushName WhatsApp
//   4/5. nomor / JID — fallback di UI
// Sumber disimpan di Conversation.nameSource agar sumber prioritas tinggi tidak
// ditimpa yang rendah, dan resolusi Alvamitra hanya jalan sekali per percakapan.

export type NameSource = "alvamitra" | "contact" | "pushname";

const RANK: Record<NameSource, number> = {
  pushname: 1,
  contact: 2,
  alvamitra: 3,
};

export function rankOf(source: string | null | undefined): number {
  return source && source in RANK ? RANK[source as NameSource] : 0;
}

// Cache Alvamitra by nomor (positif & negatif) — hindari query DB prod tim lain
// berulang untuk pengirim yang sama (mis. tiap pesan grup). Hidup di proses
// custom server tempat persist berjalan. TTL 1 jam.
const ALVA_TTL_MS = 60 * 60 * 1000;
const alvaCache = new Map<string, { name: string | null; at: number }>();

async function alvamitraNameCached(phone: string): Promise<string | null> {
  const hit = alvaCache.get(phone);
  if (hit && Date.now() - hit.at < ALVA_TTL_MS) return hit.name;
  let name: string | null = null;
  try {
    name = await findNamaByPhone(phone);
  } catch {
    name = null; // gagal/timeout → anggap tak ada match (negative cache pendek)
  }
  alvaCache.set(phone, { name, at: Date.now() });
  return name;
}

// Inti resolusi nama (dipakai DIRECT & pengirim grup): prioritas Alvamitra by
// nomor → kontak tersimpan (WhatsAppContact) → `current` (pushName).
async function pickName(opts: {
  botId: string;
  jid?: string | null;
  phone?: string | null;
  current: string | null;
}): Promise<{ name: string | null; source: NameSource }> {
  // Prioritas 1 — Alvamitra by nomor telepon.
  if (opts.phone) {
    const nama = await alvamitraNameCached(opts.phone);
    if (nama) return { name: nama, source: "alvamitra" };
  }

  // Prioritas 2 — nama kontak tersimpan (contact sync) by jid atau nomor.
  if (opts.jid || opts.phone) {
    const contact = await prisma.whatsAppContact
      .findFirst({
        where: {
          botId: opts.botId,
          name: { not: null },
          OR: [
            ...(opts.jid ? [{ jid: opts.jid }] : []),
            ...(opts.phone ? [{ phoneNumber: opts.phone }] : []),
          ],
        },
        select: { name: true },
      })
      .catch(() => null);
    // Abaikan nama kontak yang sebenarnya nomor ter-mask (data lama / WA privasi).
    if (contact?.name && !isNumericName(contact.name)) {
      return { name: contact.name, source: "contact" };
    }
  }

  // Prioritas 3 — pushName / nama saat ini. Nomor ter-mask → anggap tak ada nama
  // (UI fallback ke nomor penuh). 4/5 (nomor/JID) di-handle UI.
  const current = opts.current && !isNumericName(opts.current) ? opts.current : null;
  return { name: current, source: "pushname" };
}

/**
 * Resolusi nama pengirim (mis. peserta grup) memakai inti yang SAMA dengan
 * resolusi DIRECT. Tidak menulis DB — kembalikan nama terbaik untuk disimpan di
 * `Message.senderName`. Fallback ke `pushName` bila tak ada sumber lebih baik.
 */
export async function resolveSenderName(opts: {
  botId: string;
  jid?: string | null;
  phone?: string | null;
  pushName?: string | null;
}): Promise<string | null> {
  const { name } = await pickName({
    botId: opts.botId,
    jid: opts.jid,
    phone: opts.phone,
    current: opts.pushName ?? null,
  });
  return name;
}

/**
 * Set name dari sumber tertentu HANYA bila rank-nya >= sumber tersimpan.
 * Dipakai contact-sync (rank 2) agar tak menimpa nama Alvamitra (rank 3).
 */
export async function upgradeConversationName(
  conversationId: string,
  current: { name: string | null; nameSource: string | null },
  next: { name: string; source: NameSource },
): Promise<void> {
  const name = next.name.trim();
  if (!name) return;
  if (rankOf(next.source) < rankOf(current.nameSource)) return;
  if (current.name === name && current.nameSource === next.source) return;
  await prisma.conversation
    .update({
      where: { id: conversationId },
      data: { name, nameSource: next.source },
    })
    .catch(() => undefined);
}

/**
 * Resolusi awal (sekali per percakapan, saat nameSource masih null).
 * Coba Alvamitra by phone; jika tidak ada, tetap tandai sebagai "pushname"
 * (atau apa pun name saat ini) supaya tidak query Alvamitra berulang.
 * Fire-and-forget — kegagalan DB eksternal tidak boleh ganggu pipeline pesan.
 */
export async function resolveInitialName(opts: {
  conversationId: string;
  botId: string;
  jid: string; // remoteJid
  currentName: string | null;
  phone: string | null;
}): Promise<void> {
  const { name, source } = await pickName({
    botId: opts.botId,
    jid: opts.jid,
    phone: opts.phone,
    current: opts.currentName,
  });

  await prisma.conversation
    .update({
      where: { id: opts.conversationId },
      // nameSource selalu non-null → tandai "sudah diresolusi" (bound 1x;
      // contacts.update masih bisa upgrade lewat rank).
      data: { name: name ?? undefined, nameSource: source },
    })
    .catch(() => undefined);
}
