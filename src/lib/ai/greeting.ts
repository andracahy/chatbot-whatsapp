import { prisma } from "@/lib/db";

// Gate sapaan: bot tidak menyapa ulang berkali-kali di hari yang sama.
// Pakai hari kalender WIB agar konsisten (Intl native).

const TZ = "Asia/Jakarta";

function ymdInZone(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d); // "YYYY-MM-DD"
}

/** Boleh menyapa hari ini? true bila belum pernah / beda hari kalender. */
export function canGreetToday(lastGreetedAt: Date | null): boolean {
  if (!lastGreetedAt) return true;
  return ymdInZone(lastGreetedAt) !== ymdInZone(new Date());
}

export async function markGreeted(conversationId: string): Promise<void> {
  await prisma.conversation
    .update({ where: { id: conversationId }, data: { lastGreetedAt: new Date() } })
    .catch(() => undefined);
}

function hourInZone(d: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(d);
  return Number(h);
}

// Salam sesuai jam WIB. Batas: pagi <11, siang 11-14, sore 15-18, malam >=19.
export function timeGreeting(now: Date = new Date()): string {
  const h = hourInZone(now);
  const period = h < 11 ? "pagi" : h < 15 ? "siang" : h < 19 ? "sore" : "malam";
  return `Selamat ${period}! 👋`;
}

// Sapaan personal "Selamat <waktu>, Kak <nama>! 😊". Nama dari display name
// percakapan. Bila nama kosong / berupa nomor → fallback tanpa nama.
export function personalGreeting(name?: string | null, now: Date = new Date()): string {
  const h = hourInZone(now);
  const period = h < 11 ? "pagi" : h < 15 ? "siang" : h < 19 ? "sore" : "malam";
  const clean = name?.trim();
  const isPhone = clean ? /^[\d\s+()-]+$/.test(clean) : true;
  if (!clean || isPhone) return `Selamat ${period}! 👋`;
  return `Selamat ${period}, Kak ${clean}! 😊`;
}
