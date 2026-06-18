// Anti-spam in-memory: batasi jumlah auto-reply per (botId, jid) dalam jendela
// waktu. Mencegah satu chat membanjiri bot (dan menghemat biaya AI).
// Untuk 1-20 bot, Map in-process sudah cukup (tanpa Redis).

const WINDOW_MS = 60_000;
const MAX_IN_WINDOW = 8;

const hits = new Map<string, number[]>();

/** true jika auto-reply masih boleh; false jika sudah melewati batas. */
export function allowAutoReply(botId: string, jid: string): boolean {
  const key = `${botId}:${jid}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_IN_WINDOW) {
    hits.set(key, recent); // simpan hasil prune, tetap blokir
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
