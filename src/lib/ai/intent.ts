// Layer 1 (Reactive) — klasifikasi intent ringan berbasis aturan, TANPA biaya
// API. Tujuannya cuma menyetel temperature: pertanyaan teknis butuh jawaban
// presisi (suhu rendah), obrolan/sapaan boleh lebih luwes.

export type Intent = "GREETING" | "TECHNICAL" | "GENERAL";

export interface IntentResult {
  intent: Intent;
  temperature: number;
  /** User minta ditangani manusia → bot harus handoff (jeda AI). */
  needsHuman: boolean;
}

const GREETING =
  /\b(hai|halo|hallo|hi|pagi|siang|sore|malam|assalam|selamat)\b/i;
const TECHNICAL =
  /\b(error|gagal|tidak bisa|setting|konfigurasi|pasang|install|spesifikasi|spek|harga|stok|garansi|servis|service|rusak|cara)\b/i;
// "minta manusia": verba kontak + objek manusia/CS dalam satu pesan.
const HUMAN_VERB = /\b(bicara|ngomong|chat|hubungi|sambung|telp|telepon)\b/i;
const HUMAN_OBJ =
  /\b(admin|manusia|orang|cs|customer service|operator|sales|teknisi|tim)\b/i;

/** Klasifikasi cepat (rule-based, tanpa biaya API). */
export function classifyIntent(text: string): IntentResult {
  const needsHuman = HUMAN_VERB.test(text) && HUMAN_OBJ.test(text);
  if (TECHNICAL.test(text))
    return { intent: "TECHNICAL", temperature: 0.2, needsHuman };
  if (GREETING.test(text))
    return { intent: "GREETING", temperature: 0.5, needsHuman };
  return { intent: "GENERAL", temperature: 0.6, needsHuman };
}
