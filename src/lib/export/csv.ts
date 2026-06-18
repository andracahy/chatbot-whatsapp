// CSV native (tanpa dependency). BOM agar Excel membaca UTF-8 dengan benar.
function cell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(
  rows: Record<string, unknown>[],
  headers: string[],
): string {
  const head = headers.map(cell).join(",");
  const body = rows
    .map((r) => headers.map((h) => cell(r[h])).join(","))
    .join("\n");
  return "﻿" + head + "\n" + body;
}
