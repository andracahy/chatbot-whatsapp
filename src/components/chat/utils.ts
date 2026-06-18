// Fungsi utilitas kecil yang dipakai bersama antar komponen chat.

import type { ConversationView } from "@/lib/types";

export function jidUser(remoteJid: string): string {
  return remoteJid.split("@")[0].split(":")[0];
}

// Nomor untuk display: PN hasil resolve dari LID bila ada, jika tidak fallback
// ke bagian user dari JID (DIRECT non-LID, itu memang nomornya).
export function convNumber(c: ConversationView): string {
  return c.phoneNumber ?? jidUser(c.remoteJid);
}

export function convTitle(c: ConversationView): string {
  if (c.name) return c.name;
  return c.type === "GROUP" ? "Grup" : `+${convNumber(c)}`;
}

// Nama pendek untuk preview grup: maks 2 kata pertama (nama depan), buang "+".
export function shortName(name: string): string {
  const parts = name.replace(/^\+/, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return name;
  return parts.slice(0, 2).join(" ");
}

// Preview pesan terakhir: untuk grup, prefix "Nama: " (ala WhatsApp).
export function convPreview(c: ConversationView): string {
  const body = c.lastMessageText || "Media";
  if (c.type === "GROUP" && c.lastMessageSender) {
    return `${shortName(c.lastMessageSender)}: ${body}`;
  }
  return body;
}

export function initials(title: string): string {
  const parts = title
    .replace(/^\+/, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Palet warna avatar (selaras tema gelap). Dipilih deterministik dari nama.
export const AVATAR_BG = [
  "bg-[#2a6f97]",
  "bg-[#1d7874]",
  "bg-[#6a4c93]",
  "bg-[#a4596b]",
  "bg-[#b5803a]",
  "bg-[#3a7d44]",
  "bg-[#5a6acf]",
  "bg-[#9c6644]",
];

export function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_BG[Math.abs(h) % AVATAR_BG.length];
}

export function fmtTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Kunci hari lokal (YYYY-MM-DD) untuk deteksi pergantian hari antar pesan.
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Label pemisah hari ala WhatsApp: "Hari ini" / "Kemarin" / "Senin, 23 Juni 2026".
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return "Hari ini";
  if (dayKey(d) === dayKey(yesterday)) return "Kemarin";
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
