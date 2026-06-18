import type { Bot } from "@prisma/client";

// Jam kerja per-bot. Disimpan di Bot.workingHours (Json). Timezone-aware via
// Intl (native, tanpa dependency). Default Asia/Jakarta (WIB).

interface DaySchedule {
  open: string; // "HH:MM"
  close: string; // "HH:MM"
}

interface WorkingHours {
  enabled: boolean;
  timezone?: string;
  /** key "0".."6" (0 = Minggu). null/absen = libur di hari itu. */
  days?: Record<string, DaySchedule | null>;
  closedMessage?: string;
}

export interface HoursResult {
  open: boolean;
  /** Pesan untuk dikirim saat di luar jam kerja (bila diset). */
  closedMessage?: string;
}

const DEFAULT_TZ = "Asia/Jakarta";

/** Apakah bot sedang dalam jam kerja? null/disabled = selalu buka (24/7). */
export function checkWorkingHours(bot: Pick<Bot, "workingHours">): HoursResult {
  const wh = bot.workingHours as WorkingHours | null;
  if (!wh || !wh.enabled) return { open: true };

  const at = partsInZone(new Date(), wh.timezone || DEFAULT_TZ);
  const sched = wh.days?.[String(at.day)];
  if (!sched) return { open: false, closedMessage: wh.closedMessage };

  const cur = at.hour * 60 + at.minute;
  const isOpen = cur >= toMinutes(sched.open) && cur < toMinutes(sched.close);
  return isOpen
    ? { open: true }
    : { open: false, closedMessage: wh.closedMessage };
}

/** Apakah timestamp `date` jatuh di dalam jam kerja bot? (untuk metrik SLA). */
export function isWithinWorkingHoursAt(
  bot: Pick<Bot, "workingHours">,
  date: Date,
): boolean {
  const wh = bot.workingHours as WorkingHours | null;
  if (!wh || !wh.enabled) return true;
  const at = partsInZone(date, wh.timezone || DEFAULT_TZ);
  const sched = wh.days?.[String(at.day)];
  if (!sched) return false;
  const cur = at.hour * 60 + at.minute;
  return cur >= toMinutes(sched.open) && cur < toMinutes(sched.close);
}

/**
 * Jumlah milidetik antara `from`–`to` yang jatuh di dalam jam kerja bot.
 * null/disabled → wall-clock penuh. Iterasi per menit pada window (cap aman).
 */
export function businessHoursBetween(
  bot: Pick<Bot, "workingHours">,
  from: Date,
  to: Date,
): number {
  const wh = bot.workingHours as WorkingHours | null;
  const totalMs = Math.max(0, to.getTime() - from.getTime());
  if (!wh || !wh.enabled) return totalMs;
  if (totalMs === 0) return 0;

  const tz = wh.timezone || DEFAULT_TZ;
  // Langkah 1 menit; cap 60 hari (86400 menit) agar tak runaway.
  const STEP = 60_000;
  const MAX_STEPS = 60 * 24 * 60;
  let acc = 0;
  let steps = 0;
  for (let t = from.getTime(); t < to.getTime() && steps < MAX_STEPS; t += STEP) {
    const at = partsInZone(new Date(t), tz);
    const sched = wh.days?.[String(at.day)];
    if (sched) {
      const cur = at.hour * 60 + at.minute;
      if (cur >= toMinutes(sched.open) && cur < toMinutes(sched.close)) {
        acc += Math.min(STEP, to.getTime() - t);
      }
    }
    steps++;
  }
  return acc;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

const WEEKDAY: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function partsInZone(
  date: Date,
  tz: string,
): { day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    day: WEEKDAY[map.weekday] ?? 0,
    hour: Number(map.hour),
    minute: Number(map.minute),
  };
}
