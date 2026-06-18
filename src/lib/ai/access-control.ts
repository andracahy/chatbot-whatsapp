import { prisma } from "@/lib/db";

// Filter akses pesan masuk — BLACKLIST-ONLY (disederhanakan agar robust):
// identifier (nomor) ada di daftar blokir (GLOBAL ATAU bot ini) → AI tidak
// membalas. Selain itu izin. Pesan tetap tercatat; hanya AI yang diam.

/** Ambil bagian nomor dari JID (sebelum @ dan tanda :device), digit saja. */
export function normalizeIdentifier(jid: string): string {
  return jid.split("@")[0].split(":")[0].replace(/\D/g, "");
}

type ConvKey = { botId: string; remoteJid: string; phoneNumber: string | null };

export type BlockScope = "GLOBAL" | "PER_BOT";

/**
 * Kandidat identifier (digit) satu percakapan: dari `remoteJid` DAN `phoneNumber`.
 * LID ≠ PN — gate auto-reply memakai `remoteJid` (bisa `@lid`), sedangkan tombol
 * header punya `phoneNumber` hasil resolve. Cakup keduanya agar blokir konsisten
 * di kedua sisi (blokir lewat header efektif walau gate melihat bentuk JID lain).
 */
export function conversationIdentifiers(conv: {
  remoteJid: string;
  phoneNumber: string | null;
}): string[] {
  const ids = new Set<string>();
  const fromJid = normalizeIdentifier(conv.remoteJid);
  if (fromJid) ids.add(fromJid);
  if (conv.phoneNumber) {
    const fromPhone = normalizeIdentifier(conv.phoneNumber);
    if (fromPhone) ids.add(fromPhone);
  }
  return [...ids];
}

/** Apakah AI diblokir untuk percakapan ini? (boolean — dipakai gate hot-path) */
export async function isConversationBlocked(conv: ConvKey): Promise<boolean> {
  const identifiers = conversationIdentifiers(conv);
  if (identifiers.length === 0) return false; // grup dll → tak terblokir di sini

  const blocked = await prisma.accessControl.findFirst({
    where: {
      identifier: { in: identifiers },
      OR: [{ scope: "GLOBAL" }, { scope: "PER_BOT", botId: conv.botId }],
    },
    select: { id: true },
  });
  return !!blocked;
}

/** Scope blokir efektif satu percakapan (GLOBAL menang) atau null bila tidak. */
export async function conversationBlockScope(
  conv: ConvKey,
): Promise<BlockScope | null> {
  const identifiers = conversationIdentifiers(conv);
  if (identifiers.length === 0) return null;

  const entries = await prisma.accessControl.findMany({
    where: {
      identifier: { in: identifiers },
      OR: [{ scope: "GLOBAL" }, { scope: "PER_BOT", botId: conv.botId }],
    },
    select: { scope: true },
  });
  if (entries.some((e) => e.scope === "GLOBAL")) return "GLOBAL";
  return entries.length > 0 ? "PER_BOT" : null;
}

/**
 * Predikat scope blokir massal untuk daftar percakapan (hindari N+1 query).
 * Muat sekali semua entri relevan, kembalikan fungsi cek sinkron (GLOBAL menang).
 */
export async function buildBlockedChecker(
  botIds: string[],
): Promise<(conv: ConvKey) => BlockScope | null> {
  const entries = await prisma.accessControl.findMany({
    where: {
      OR: [{ scope: "GLOBAL" }, { scope: "PER_BOT", botId: { in: botIds } }],
    },
    select: { identifier: true, scope: true, botId: true },
  });

  const global = new Set<string>();
  const perBot = new Set<string>(); // kunci `${botId}:${identifier}`
  for (const e of entries) {
    if (e.scope === "GLOBAL") global.add(e.identifier);
    else if (e.botId) perBot.add(`${e.botId}:${e.identifier}`);
  }

  return (conv) => {
    let perBotHit = false;
    for (const id of conversationIdentifiers(conv)) {
      if (global.has(id)) return "GLOBAL"; // precedence
      if (perBot.has(`${conv.botId}:${id}`)) perBotHit = true;
    }
    return perBotHit ? "PER_BOT" : null;
  };
}
