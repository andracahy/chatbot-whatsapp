// Normalisasi nomor telepon untuk pencocokan lintas sumber (WhatsApp vs DB).
// WA biasanya format 62..., DB Alvamitra (Nomor_Telpon) sering 0... + ada spasi.

/** Ambil digit saja (buang +, spasi, -, dll). */
export function phoneDigits(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}

/**
 * Nomor signifikan nasional (tanpa prefix 62/0). "628123" & "08123" → "8123".
 * Return "" bila tak valid.
 */
export function nationalSignificant(raw: string | null | undefined): string {
  let d = phoneDigits(raw);
  if (d.startsWith("62")) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  return d;
}

/**
 * Kandidat format untuk match ke kolom DB (yang formatnya bisa 0.../62.../polos).
 * mis. "6285781397277" → ["6285781397277","085781397277","85781397277"].
 */
export function phoneCandidates(raw: string | null | undefined): string[] {
  const nsn = nationalSignificant(raw);
  if (!nsn) return [];
  return [`62${nsn}`, `0${nsn}`, nsn];
}

/**
 * Ekstrak digit nomor dari JID PN Baileys ("628..@s.whatsapp.net" → "628..").
 * Return null untuk LID (@lid), grup (@g.us), atau input kosong/null.
 */
export function phoneFromJid(jid: string | null | undefined): string | null {
  if (!jid || !jid.endsWith("@s.whatsapp.net")) return null;
  const d = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return d || null;
}

/**
 * Apakah string ini sebenarnya cuma NOMOR (polos atau ter-mask privasi WhatsApp,
 * mis. "+62••••••06") — BUKAN nama asli. WA mengirim nomor ter-mask sebagai `name`
 * kontak yang tak tersimpan; itu tak berguna sebagai display name (lebih baik
 * fallback ke nomor penuh). True bila TANPA huruf tapi mengandung digit.
 */
export function isNumericName(raw: string | null | undefined): boolean {
  const s = (raw ?? "").trim();
  if (!s) return false;
  if (/\p{L}/u.test(s)) return false; // ada huruf (latin/non-latin) → nama asli
  return /\d/.test(s); // sisanya: hanya +, spasi, -, titik/•, dan digit
}
