import type { WASocket } from "@whiskeysockets/baileys";

// Tipe sempit untuk akses signalRepository Baileys (tidak ada di tipe publik WASocket).
export type LidResolver = {
  signalRepository?: {
    lidMapping?: { getPNForLID(lid: string): Promise<string | null> };
  };
};

// Ambil lidMapping dari socket runtime (null-safe).
export function getLidMapping(
  sock: WASocket,
): { getPNForLID(lid: string): Promise<string | null> } | undefined {
  return (sock as unknown as LidResolver).signalRepository?.lidMapping;
}

/**
 * Resolve LID → JID PN (strip device id ":0").
 * Contoh: "628..@lid" → "628..@s.whatsapp.net" (atau null bila gagal).
 * WA tidak merespons foto/metadata untuk LID langsung — perlu JID PN.
 */
export async function lidToPhoneJid(
  lid: string,
  sock: WASocket,
): Promise<string | null> {
  const mapping = getLidMapping(sock);
  if (!mapping) return null;
  const raw = await mapping.getPNForLID(lid).catch(() => null);
  if (!raw) return null;
  // Strip device suffix: "628..:0@s.whatsapp.net" → "628..@s.whatsapp.net"
  return raw.replace(/:\d+@/, "@");
}
