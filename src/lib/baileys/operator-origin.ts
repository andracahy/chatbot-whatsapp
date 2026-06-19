// Penanda pesan KELUAR yang dikirim OPERATOR (balas manual dari dashboard),
// bukan balasan AI. Keduanya sama-sama lewat `sock.sendMessage` → echo masuk via
// `messages.upsert` tanpa info sumber. Saat operator kirim, kita catat
// `waMessageId`-nya di registry proses (globalThis — instance modul beda, pola
// singleton decisions/003); saat echo dipersist, message-store mengambilnya untuk
// menandai `metadata.source = "operator"`. Dipakai laporan harian (kolom Takeover).
const g = globalThis as unknown as { operatorSentIds?: Set<string> };
const store = (): Set<string> => (g.operatorSentIds ??= new Set<string>());

export function markOperatorSent(waMessageId: string | null | undefined): void {
  if (waMessageId) store().add(waMessageId);
}

/** Ambil & hapus (sekali pakai). true bila id ini dikirim operator. */
export function takeOperatorSent(waMessageId: string): boolean {
  const s = store();
  if (!s.has(waMessageId)) return false;
  s.delete(waMessageId);
  return true;
}
