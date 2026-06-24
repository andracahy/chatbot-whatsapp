// Penanda pesan KELUAR berupa TEMPLATE SISTEM (mis. closed-message jam kerja),
// bukan balasan AI. Sama seperti operator-origin: pesan lewat `sock.sendMessage`
// → echo masuk via `messages.upsert` tanpa info sumber. Saat kirim, kita catat
// `waMessageId`-nya di registry proses (globalThis — instance modul beda, pola
// singleton decisions/003); saat echo dipersist, message-store mengambilnya untuk
// menandai `metadata.source = "system"`.
//
// WHY: pesan sistem TIDAK boleh masuk memory AI (buildHistory). Jika ikut sebagai
// contoh "assistant", model meniru template itu (mis. tetap balas "di luar jam
// operasional" walau jam kerja sudah dimatikan).
const g = globalThis as unknown as { systemSentIds?: Set<string> };
const store = (): Set<string> => (g.systemSentIds ??= new Set<string>());

export function markSystemSent(waMessageId: string | null | undefined): void {
  if (waMessageId) store().add(waMessageId);
}

/** Ambil & hapus (sekali pakai). true bila id ini pesan template sistem. */
export function takeSystemSent(waMessageId: string): boolean {
  const s = store();
  if (!s.has(waMessageId)) return false;
  s.delete(waMessageId);
  return true;
}
