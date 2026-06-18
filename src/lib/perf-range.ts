// Rentang waktu untuk endpoint analitik Performa.
// Prioritas: ?from=YYYY-MM-DD[&to=YYYY-MM-DD] (ditafsir WIB) → rentang eksplisit
// (mendukung "Hari ini" & custom). Fallback: ?days=N (jendela rolling dari now).
// `days` yang dikembalikan = jumlah hari rentang (untuk bucket sparkline tren).

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveRange(
  url: URL,
  opts: { defaultDays: number; maxDays: number },
): { since: Date; until: Date; days: number } {
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  if (from && DAY_RE.test(from)) {
    const toStr = to && DAY_RE.test(to) ? to : from;
    const since = new Date(`${from}T00:00:00.000+07:00`);
    const until = new Date(`${toStr}T23:59:59.999+07:00`);
    if (!Number.isNaN(since.getTime()) && !Number.isNaN(until.getTime()) && since <= until) {
      const days = Math.max(1, Math.round((until.getTime() - since.getTime()) / 86_400_000));
      return { since, until, days };
    }
  }

  const days = Math.min(opts.maxDays, Math.max(1, Number(url.searchParams.get("days")) || opts.defaultDays));
  return { since: new Date(Date.now() - days * 86_400_000), until: new Date(), days };
}
