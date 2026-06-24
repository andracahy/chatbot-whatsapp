export type SlaTier = "ok" | "warning" | "breach";

// Satu entri antrian "Belum Dibalas". `elapsedMs` DIHITUNG DI SERVER dengan
// jam-kerja (sama seperti monitor). `ticking` = bot sedang dalam jam kerja →
// client boleh menambah delta wall-clock per detik (counter naik live). Di luar
// jam kerja `ticking=false` → counter beku, tak divergen dari mesin SLA.
export interface SlaPendingItem {
  conversationId: string;
  botId: string;
  botName: string | null;
  remoteJid: string;
  name: string | null;
  lastText: string | null;
  inboundAt: string; // ISO
  elapsedMs: number; // jam-kerja, saat di-snapshot server
  ticking: boolean;
}

// Satu entri "Sedang Chat": percakapan aktif (≤1 jam) yang TIDAK sedang menunggu
// dibalas (bukan di pending) & tidak di-blacklist. Client hitung "x menit lalu".
export interface SlaActiveItem {
  conversationId: string;
  botId: string;
  botName: string | null;
  remoteJid: string;
  name: string | null;
  lastText: string | null;
  lastMessageAt: string; // ISO
}
