// Pemilihan segmen terakhir + penomoran turn untuk scoring & sitasi. Dipakai
// bersama oleh scorer (saat menilai) dan endpoint detail (saat menampilkan)
// agar index `cites` selaras dengan turn yang ditampilkan.

const SEGMENT_GAP_MS = 30 * 60_000; // jeda >30 mnt = segmen baru
const MAX_TURNS = 60;

// "Agen" = balasan KELUAR yang dikirim operator manual (metadata.source="operator"),
// dibedakan dari "Bot" (balasan AI). Penting agar penilaian & UI tahu siapa membalas.
export type TurnWho = "User" | "Bot" | "Agen";

export interface Turn {
  idx: number;
  who: TurnWho;
  text: string;
  timestamp: string; // ISO
}

interface Row {
  direction: string; // INBOUND | OUTBOUND
  text: string | null;
  timestamp: Date;
  metadata?: unknown; // { source?: "operator" } bila balasan manual
}

function whoOf(m: Row): TurnWho {
  if (m.direction !== "OUTBOUND") return "User";
  const source = (m.metadata as { source?: string } | null | undefined)?.source;
  return source === "operator" ? "Agen" : "Bot";
}

/** Ambil segmen percakapan TERAKHIR (pesan berteks) + nomori jadi turn. */
export function selectSegmentTurns(rows: Row[]): { turns: Turn[]; seg: Row[]; totalText: number } {
  const msgs = rows
    .filter((m) => m.text && m.text.trim().length > 0)
    .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  if (msgs.length === 0) return { turns: [], seg: [], totalText: 0 };

  let start = msgs.length - 1;
  for (let i = msgs.length - 1; i > 0; i--) {
    if (msgs[i].timestamp.getTime() - msgs[i - 1].timestamp.getTime() <= SEGMENT_GAP_MS) start = i - 1;
    else break;
  }
  const seg = msgs.slice(start).slice(-MAX_TURNS);
  const turns = seg.map((m, idx) => ({
    idx,
    who: whoOf(m),
    text: m.text as string,
    timestamp: m.timestamp.toISOString(),
  }));
  return { turns, seg, totalText: msgs.length };
}

/** KPI waktu-respons deterministik (0..5) dari median jeda inbound→outbound. */
export function responseTimeScore(seg: Row[]): number {
  const gaps: number[] = [];
  for (let i = 0; i < seg.length - 1; i++) {
    if (seg[i].direction !== "OUTBOUND" && seg[i + 1].direction === "OUTBOUND") {
      gaps.push((seg[i + 1].timestamp.getTime() - seg[i].timestamp.getTime()) / 1000);
    }
  }
  if (gaps.length === 0) return 3;
  gaps.sort((a, b) => a - b);
  const med = gaps[Math.floor(gaps.length / 2)];
  return med < 30 ? 5 : med < 60 ? 4 : med < 120 ? 3 : med < 300 ? 2 : 1;
}
