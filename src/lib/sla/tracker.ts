import type { Conversation, Message } from "@prisma/client";
import pino from "pino";
import { prisma } from "@/lib/db";
import { normalizeIdentifier } from "@/lib/ai/access-control";
import {
  businessHoursBetween,
  isWithinWorkingHoursAt,
} from "@/lib/ai/working-hours";
import type { SlaActiveItem, SlaPendingItem } from "@/lib/types";

// SLA = waktu respons MANUSIA. Hanya track percakapan yang ditangani manusia:
// bot dengan AI auto-reply OFF, ATAU percakapan yang di-takeover. Balasan AI
// tidak dihitung. State pending in-memory, di-rehydrate dari DB saat boot.

const WARNING_MS = Number(process.env.SLA_WARNING_MS) || 180_000;
const BREACH_MS = Number(process.env.SLA_BREACH_MS) || 300_000;

const logger = pino({ level: "error" });

// ---- Thresholds (DB SlaConfig, cached) ----
// Cache di globalThis: custom server (monitor) & route Next adalah INSTANCE MODUL
// TERPISAH (decisions/003). Tanpa ini, PATCH /api/sla/config meng-invalidate cache
// di instance route saja → monitor & pembaca lain tetap pakai nilai lama (cache
// tanpa TTL → tak pernah sembuh sampai restart).
const gThresh = globalThis as unknown as {
  slaThresholds?: { warningMs: number; breachMs: number } | null;
};

export async function getSlaThresholds(): Promise<{
  warningMs: number;
  breachMs: number;
}> {
  if (gThresh.slaThresholds) return gThresh.slaThresholds;
  const row = await prisma.slaConfig
    .findUnique({ where: { id: "singleton" } })
    .catch(() => null);
  gThresh.slaThresholds = row
    ? { warningMs: row.warningMs, breachMs: row.breachMs }
    : { warningMs: WARNING_MS, breachMs: BREACH_MS };
  return gThresh.slaThresholds;
}

export function invalidateSlaThresholds(): void {
  gThresh.slaThresholds = null;
}

// ---- Exclusions (scope GLOBAL + PER_BOT, cached ~60s) ----
let exclusionsCache: {
  global: Set<string>;
  perBot: Map<string, Set<string>>;
  at: number;
} | null = null;

async function getExclusions() {
  if (!exclusionsCache || Date.now() - exclusionsCache.at > 60_000) {
    const rows = await prisma.slaExclusion
      .findMany({ select: { identifier: true, scope: true, botId: true } })
      .catch(() => []);
    const global = new Set<string>();
    const perBot = new Map<string, Set<string>>();
    for (const r of rows) {
      if (r.scope === "PER_BOT" && r.botId) {
        const s = perBot.get(r.botId) ?? new Set<string>();
        s.add(r.identifier);
        perBot.set(r.botId, s);
      } else {
        global.add(r.identifier);
      }
    }
    exclusionsCache = { global, perBot, at: Date.now() };
  }
  return exclusionsCache;
}

// Dipakai SLA tracker (track/pending/active) DAN scoring transkrip — blacklist
// SLA = sumber kebenaran tunggal "kontak diabaikan". Identifier sudah dinormalisasi.
export async function isExcluded(botId: string, identifier: string): Promise<boolean> {
  if (!identifier) return false;
  const ex = await getExclusions();
  return ex.global.has(identifier) || (ex.perBot.get(botId)?.has(identifier) ?? false);
}

export function invalidateSlaExclusions(): void {
  exclusionsCache = null;
}

// ---- Bot meta (aiEnabled + workingHours, cached ~60s) ----
interface BotMeta {
  aiEnabled: boolean;
  workingHours: unknown;
  name: string;
}
let botMetaCache: { map: Map<string, BotMeta>; at: number } | null = null;

async function getBotMetaMap(): Promise<Map<string, BotMeta>> {
  if (!botMetaCache || Date.now() - botMetaCache.at > 60_000) {
    const bots = await prisma.bot
      .findMany({
        select: { id: true, name: true, workingHours: true, aiConfig: { select: { enabled: true } } },
      })
      .catch(() => []);
    const map = new Map<string, BotMeta>();
    for (const b of bots) {
      map.set(b.id, {
        aiEnabled: b.aiConfig?.enabled ?? false,
        workingHours: b.workingHours,
        name: b.name,
      });
    }
    botMetaCache = { map, at: Date.now() };
  }
  return botMetaCache.map;
}

export function invalidateBotMeta(): void {
  botMetaCache = null;
}

/** Percakapan ini dipantau SLA? (ditangani manusia, bukan AI). */
function isHumanHandled(meta: BotMeta | undefined, takenOver: boolean): boolean {
  if (takenOver) return true; // agent ambil alih
  return !(meta?.aiEnabled ?? false); // bot AI-off = murni manusia
}

// ---- Pending bursts ----
export interface PendingBurst {
  conversationId: string;
  botId: string;
  remoteJid: string;
  name: string | null;
  lastText: string | null;
  inboundAt: Date;
  emittedWarning: boolean;
  emittedBreach: boolean;
}
// Map pending disimpan di globalThis. BotManager/monitor (custom server) dan
// API route /api/sla/pending (bundle Next) adalah INSTANCE MODUL TERPISAH
// (lihat decisions/003). Tanpa globalThis, route membaca Map kosong yang berbeda
// dari yang diisi tracker → SLA tampak tak melacak apa pun.
const g = globalThis as unknown as { slaPending?: Map<string, PendingBurst> };
const pending: Map<string, PendingBurst> = (g.slaPending ??= new Map()); // key: botId:remoteJid

function key(botId: string, jid: string): string {
  return `${botId}:${jid}`;
}

/** Snapshot burst aktif (untuk /pending & monitor). Opsional filter botIds. */
export function getPendingSnapshot(botIds?: string[]): PendingBurst[] {
  const all = [...pending.values()];
  return botIds ? all.filter((p) => botIds.includes(p.botId)) : all;
}

/**
 * Burst pending diperkaya dengan `elapsedMs` jam-kerja (rumus SAMA dengan monitor)
 * + `ticking` (bot sedang dalam jam kerja → client boleh menambah delta per detik).
 * Tone/tier dihitung di client dari elapsedMs vs thresholds agar counter naik mulus
 * tanpa divergen. Dipakai /api/sla/pending.
 */
export async function getPendingView(botIds?: string[]): Promise<SlaPendingItem[]> {
  const bursts = getPendingSnapshot(botIds);
  if (bursts.length === 0) return [];
  const now = new Date();
  const metaMap = await getBotMetaMap();
  const views: SlaPendingItem[] = [];
  for (const p of bursts) {
    // Defensif: percakapan yang di-blacklist tak boleh muncul walau burst masih
    // ada di Map (mis. baru di-blacklist atau diisi rehydrate sebelum exclusion).
    if (await isExcluded(p.botId, normalizeIdentifier(p.remoteJid))) continue;
    const meta = metaMap.get(p.botId);
    const wh = { workingHours: meta?.workingHours ?? null };
    const elapsedMs = businessHoursBetween(wh as never, p.inboundAt, now);
    const ticking = isWithinWorkingHoursAt(wh as never, now);
    views.push({
      conversationId: p.conversationId,
      botId: p.botId,
      botName: meta?.name ?? null,
      remoteJid: p.remoteJid,
      name: p.name,
      lastText: p.lastText,
      inboundAt: p.inboundAt.toISOString(),
      elapsedMs,
      ticking,
    });
  }
  return views.sort((a, b) => b.elapsedMs - a.elapsedMs);
}

/**
 * "Sedang Chat": percakapan DIRECT dengan aktivitas ≤1 jam yang TIDAK sedang
 * menunggu dibalas (bukan di pending) & tidak di-blacklist. Versi sederhana
 * (tanpa split aktif/diam). Dipakai /api/sla/pending bersama pending.
 */
export async function getActiveView(botIds?: string[]): Promise<SlaActiveItem[]> {
  const since = new Date(Date.now() - 3_600_000); // 1 jam
  const convs = await prisma.conversation
    .findMany({
      where: {
        type: "DIRECT",
        lastMessageAt: { gte: since },
        ...(botIds ? { botId: { in: botIds } } : {}),
      },
      orderBy: { lastMessageAt: "desc" },
      take: 50,
      select: {
        id: true,
        botId: true,
        remoteJid: true,
        name: true,
        lastMessageText: true,
        lastMessageAt: true,
      },
    })
    .catch(() => []);

  // Set kunci pending (botId:remoteJid) → buang yang sedang menunggu dibalas.
  const pendingKeys = new Set(
    getPendingSnapshot(botIds).map((p) => key(p.botId, p.remoteJid)),
  );
  const metaMap = await getBotMetaMap();

  const out: SlaActiveItem[] = [];
  for (const c of convs) {
    if (out.length >= 24) break;
    if (pendingKeys.has(key(c.botId, c.remoteJid))) continue;
    if (await isExcluded(c.botId, normalizeIdentifier(c.remoteJid))) continue;
    out.push({
      conversationId: c.id,
      botId: c.botId,
      botName: metaMap.get(c.botId)?.name ?? null,
      remoteJid: c.remoteJid,
      name: c.name,
      lastText: c.lastMessageText,
      lastMessageAt: (c.lastMessageAt ?? since).toISOString(),
    });
  }
  return out;
}

/** Tandai tier sudah di-emit (idempotensi monitor). */
export function markEmitted(
  conversationId: string,
  tier: "warning" | "breach",
): void {
  for (const p of pending.values()) {
    if (p.conversationId === conversationId) {
      if (tier === "breach") {
        p.emittedBreach = true;
        p.emittedWarning = true;
      } else {
        p.emittedWarning = true;
      }
      return;
    }
  }
}

/** Buang burst yang sudah terlalu lama menggantung (default 24 jam). */
export function evictStale(maxAgeMs = 86_400_000): number {
  const now = Date.now();
  let n = 0;
  for (const [k, p] of pending) {
    if (now - p.inboundAt.getTime() > maxAgeMs) {
      pending.delete(k);
      n++;
    }
  }
  return n;
}

/** Workinghours bot (untuk monitor & dead-air). null bila tak ada. */
export async function getBotWorkingHours(botId: string): Promise<unknown> {
  const meta = (await getBotMetaMap()).get(botId);
  return meta?.workingHours ?? null;
}

/**
 * Dipanggil untuk tiap pesan live baru (type "notify"). Tidak pernah throw.
 * Hanya melacak percakapan yang ditangani manusia.
 */
export async function trackMessage(
  conversation: Conversation,
  message: Message,
): Promise<void> {
  try {
    const k = key(conversation.botId, conversation.remoteJid);
    // SLA = waktu respons manusia ke chat 1-1. Grup TIDAK masuk SLA.
    if (conversation.type !== "DIRECT") {
      pending.delete(k);
      return;
    }
    const metaMap = await getBotMetaMap();
    const meta = metaMap.get(conversation.botId);

    // Bukan ranah SLA (dibalas AI) → abaikan, pastikan tak ada burst nyangkut.
    if (!isHumanHandled(meta, conversation.takenOver)) {
      pending.delete(k);
      return;
    }
    if (await isExcluded(conversation.botId, normalizeIdentifier(conversation.remoteJid))) {
      return;
    }

    if (message.direction === "INBOUND") {
      if (!pending.has(k)) {
        pending.set(k, {
          conversationId: conversation.id,
          botId: conversation.botId,
          remoteJid: conversation.remoteJid,
          name: conversation.name,
          lastText: conversation.lastMessageText,
          inboundAt: message.timestamp,
          emittedWarning: false,
          emittedBreach: false,
        });
      }
      return;
    }

    // OUTBOUND: tutup burst bila ada (balasan manusia).
    const open = pending.get(k);
    if (!open) return;
    await recordReply(conversation, meta, open, k, message.timestamp);
  } catch (err) {
    logger.error({ err }, "gagal track SLA");
  }
}

/**
 * Tutup burst + catat ResponseMetric. Dipakai dua jalur balasan manusia:
 * pesan OUTBOUND (trackMessage) dan reaksi emoji dari CS (markRepliedByReaction).
 * `replyAt` lebih lama dari pesan masuk (echo riwayat lama) → bukan jawaban untuk
 * burst ini, jangan tutup.
 */
async function recordReply(
  conversation: Conversation,
  meta: BotMeta | undefined,
  open: PendingBurst,
  k: string,
  replyAt: Date,
): Promise<void> {
  if (replyAt.getTime() < open.inboundAt.getTime()) return;
  pending.delete(k);

  const responseMs = Math.max(0, replyAt.getTime() - open.inboundAt.getTime());
  const wh = meta?.workingHours
    ? ({ workingHours: meta.workingHours } as { workingHours: unknown })
    : { workingHours: null };
  const businessHoursMs = businessHoursBetween(wh as never, open.inboundAt, replyAt);
  const withinBusinessHours = isWithinWorkingHoursAt(wh as never, open.inboundAt);
  const { breachMs } = await getSlaThresholds();

  await prisma.responseMetric.create({
    data: {
      botId: conversation.botId,
      conversationId: open.conversationId,
      inboundAt: open.inboundAt,
      replyAt,
      responseMs,
      businessHoursMs,
      withinBusinessHours,
      breached: businessHoursMs > breachMs,
    },
  });
}

/**
 * Reaksi emoji dari CS/bot ke pesan customer dihitung sebagai "sudah terbalas":
 * tutup burst pending + catat ResponseMetric (replyAt = waktu reaksi). Gate sama
 * dengan trackMessage (DIRECT + ditangani manusia + bukan blacklist). Pemanggil
 * memastikan reaksi berasal dari "me" dan bukan pencabutan. Tak pernah throw.
 */
export async function markRepliedByReaction(
  conversationId: string,
  reactedAt: Date,
): Promise<void> {
  try {
    const conversation = await prisma.conversation
      .findUnique({ where: { id: conversationId } })
      .catch(() => null);
    if (!conversation || conversation.type !== "DIRECT") return;

    const k = key(conversation.botId, conversation.remoteJid);
    const open = pending.get(k);
    if (!open) return;

    const meta = (await getBotMetaMap()).get(conversation.botId);
    if (!isHumanHandled(meta, conversation.takenOver)) return;
    if (await isExcluded(conversation.botId, normalizeIdentifier(conversation.remoteJid))) {
      return;
    }

    await recordReply(conversation, meta, open, k, reactedAt);
  } catch (err) {
    logger.error({ err }, "gagal track SLA reaksi");
  }
}

/**
 * Setelah pesan di-revoke (customer tarik pesannya): percakapan bisa jadi tak lagi
 * punya pesan masuk yang menunggu dibalas. Tanpa rekonsiliasi, burst pending
 * menggantung → "Belum Dibalas" hantu tanpa isi pesan. Pakai invariant yang sama
 * dengan rehydrate/trackMessage: yang dihitung adalah pesan masuk SETELAH balasan
 * keluar terakhir. Jika tak ada lagi (semua ditarik) → buang burst. Jika masih ada,
 * geser `inboundAt` ke pesan masuk tertua yang hidup agar elapsed tak dihitung dari
 * pesan yang sudah hilang. Return true bila burst dibuang. Tak pernah throw.
 */
export async function reconcileAfterRevoke(
  conversation: Pick<Conversation, "id" | "botId" | "remoteJid">,
): Promise<boolean> {
  try {
    const k = key(conversation.botId, conversation.remoteJid);
    const open = pending.get(k);
    if (!open) return false;

    const lastOut = await prisma.message.findFirst({
      where: { conversationId: conversation.id, direction: "OUTBOUND" },
      orderBy: { timestamp: "desc" },
      select: { timestamp: true },
    });
    const oldestInbound = await prisma.message.findFirst({
      where: {
        conversationId: conversation.id,
        direction: "INBOUND",
        revoked: false,
        ...(lastOut ? { timestamp: { gt: lastOut.timestamp } } : {}),
      },
      orderBy: { timestamp: "asc" },
      select: { timestamp: true },
    });

    if (!oldestInbound) {
      pending.delete(k); // tak ada pesan masuk tersisa → bukan lagi ranah SLA
      return true;
    }
    open.inboundAt = oldestInbound.timestamp; // mutasi referensi di Map
    return false;
  } catch (err) {
    logger.error({ err }, "gagal rekonsiliasi SLA setelah revoke");
    return false;
  }
}

/**
 * Rebuild pending dari DB saat server boot (state in-memory hilang saat restart).
 * Scan percakapan human-handled yang pesan terakhirnya INBOUND dalam 24 jam.
 */
export async function rehydratePending(): Promise<number> {
  try {
    pending.clear();
    const since = new Date(Date.now() - 86_400_000);
    const metaMap = await getBotMetaMap();

    const convs = await prisma.conversation.findMany({
      where: { type: "DIRECT", lastMessageAt: { gte: since } },
      orderBy: { lastMessageAt: "desc" },
      take: 500,
      select: {
        id: true,
        botId: true,
        remoteJid: true,
        name: true,
        lastMessageText: true,
        takenOver: true,
      },
    });
    const humanConvs = convs.filter((c) =>
      isHumanHandled(metaMap.get(c.botId), c.takenOver),
    );
    if (humanConvs.length === 0) return 0;

    const ids = humanConvs.map((c) => c.id);
    const msgs = await prisma.message.findMany({
      where: { conversationId: { in: ids } },
      orderBy: { timestamp: "desc" },
      select: { conversationId: true, direction: true, fromMe: true, timestamp: true },
    });
    const latest = new Map<string, { direction: string; fromMe: boolean; timestamp: Date }>();
    for (const m of msgs) {
      if (!latest.has(m.conversationId)) latest.set(m.conversationId, m);
    }

    let n = 0;
    for (const c of humanConvs) {
      const l = latest.get(c.id);
      if (!l || l.fromMe || l.direction !== "INBOUND") continue;
      pending.set(key(c.botId, c.remoteJid), {
        conversationId: c.id,
        botId: c.botId,
        remoteJid: c.remoteJid,
        name: c.name,
        lastText: c.lastMessageText,
        inboundAt: l.timestamp,
        emittedWarning: false,
        emittedBreach: false,
      });
      n++;
    }
    return n;
  } catch (err) {
    logger.error({ err }, "gagal rehydrate SLA");
    return 0;
  }
}
