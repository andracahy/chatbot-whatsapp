// Migrasi/resync data produksi: Mongo (chatbot lama) → Postgres (wabot baru).
// Plain ESM + @prisma/client (tanpa dependency baru). Dijalankan DI DALAM
// container wabot-app-prod: `node /app/migrate-from-mongo.mjs [--dry-run]`.
//
// IDEMPOTENT (aman dijalankan berulang untuk top-up):
//   - Bot      : dipetakan ke bot existing via phoneNumber (TIDAK bikin dobel).
//   - Conversation : upsert (botId, remoteJid).
//   - Message  : createMany skipDuplicates (botId, waMessageId); tanpa waMessageId
//                pakai ID sintetis stabil `mongo_<_id>` → rerun tetap dedup.
//   - AccessControl & SlaExclusion : REFRESH penuh (deleteMany → insert), karena
//                Mongo adalah sumber kebenaran & tabel ini kecil/tanpa unique key.
//
// Insert langsung via Prisma (BUKAN handler WA) → tak memicu auto-reply/SLA retroaktif.
//
// Sumber data = file JSON hasil `mongoexport` (lihat dump-mongo.sh):
//   bots.json conversations.json chatlogs.json accesscontrols.json slaexclusions.json

import { readFileSync, existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const DRY = process.argv.includes("--dry-run");
const DIR = process.env.MIGRATE_DIR || "/tmp/migrate";
const prisma = new PrismaClient();

// ── helper extended-JSON (mongoexport) ──────────────────────────────────────
const load = (f) => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8"));
const loadOpt = (f) => (existsSync(`${DIR}/${f}`) ? load(f) : []);
const oid = (v) => (v && typeof v === "object" ? v.$oid : v) ?? null;
const dateOf = (v) => {
  if (!v) return null;
  const raw = typeof v === "object" ? v.$date : v;
  const ms =
    raw && typeof raw === "object" && raw.$numberLong
      ? Number(raw.$numberLong)
      : raw;
  const d = new Date(ms);
  return isNaN(d.getTime()) ? null : d;
};
// Digit-only identifier (selaras lib/ai/access-control.normalizeIdentifier).
const norm = (jid) =>
  (jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
const suffixOf = (jid) => (jid || "").split("@")[1] || "";
const ROLE = { sales: "SALES", support: "SUPPORT", admin: "ADMIN", "sales-internal": "SALES_INTERNAL" };
const MSGTYPE = new Set(["TEXT", "IMAGE", "VIDEO", "AUDIO", "DOCUMENT", "STICKER", "OTHER"]);
const msgType = (t) => {
  const u = (t || "text").toUpperCase();
  return MSGTYPE.has(u) ? u : "OTHER";
};
const ymdToDate = (s) => (s ? dateOf(`${s}T00:00:00+07:00`) : null); // lastGreetingDate WIB
// Clamp ke INT4 (Postgres Int 32-bit) — data lama bisa punya ms > 2.1M (mis. dead-air berhari-hari).
const i32 = (n) => Math.min(Math.max(0, Math.trunc(Number(n) || 0)), 2147483647);

const stats = {};
const bump = (k, n = 1) => (stats[k] = (stats[k] || 0) + n);

async function main() {
  console.log(`\n=== Migrasi/resync Mongo → Postgres ${DRY ? "(DRY-RUN, tanpa tulis)" : "(LIVE)"} ===\n`);

  // 1) BOTS — petakan oldBotId → bot existing (via phoneNumber, lalu name). Bikin
  //    baru HANYA bila belum ada. Mencegah duplikasi saat resync.
  const bots = load("bots.json");
  const botMap = new Map();
  for (const b of bots) {
    const oldId = oid(b._id);
    const role = ROLE[b.role] || "ADMIN";
    const phone = norm(b.phoneNumber) || null;
    let existing =
      (phone && (await prisma.bot.findFirst({ where: { phoneNumber: phone } }))) ||
      (await prisma.bot.findFirst({ where: { name: b.name } }));
    if (existing) {
      botMap.set(oldId, existing.id);
      bump("bot_existing");
      continue;
    }
    if (DRY) {
      botMap.set(oldId, `dry_${oldId}`);
      bump("bot_new");
      console.log(`  bot BARU: ${b.name} (${b.role}→${role}) phone=${phone}`);
      continue;
    }
    const created = await prisma.bot.create({
      data: {
        name: b.name,
        role,
        phoneNumber: phone,
        status: "DISCONNECTED", // session Baileys tidak dimigrasi → scan QR ulang
        groupMentionEnabled: !!b.groupMentionEnabled,
      },
    });
    botMap.set(oldId, created.id);
    bump("bot_new");
  }

  // 2) CONVERSATIONS — semua kecuali broadcast (enum baru hanya DIRECT/GROUP)
  const convs = load("conversations.json");
  for (const c of convs) {
    const suf = suffixOf(c.jid);
    if (suf === "broadcast" || c.jid?.includes("broadcast")) { bump("conv_skip_broadcast"); continue; }
    const botId = botMap.get(oid(c.botId));
    if (!botId) { bump("conv_skip_nobot"); continue; }
    const type = suf === "g.us" ? "GROUP" : "DIRECT";
    const phoneNumber = suf === "s.whatsapp.net" ? norm(c.jid) || null : null;
    const data = {
      botId,
      remoteJid: c.jid,
      type,
      name: c.customerName || null,
      phoneNumber,
      takenOver: !!c.isTakenOver,
      unreadCount: c.unreadCount || 0,
      lastMessageAt: dateOf(c.lastMessageTime),
      lastMessageText: c.lastMessage || null,
      lastGreetedAt: ymdToDate(c.lastGreetingDate),
    };
    if (DRY) { bump("conv"); if (type === "GROUP") bump("conv_group"); if (data.takenOver) bump("conv_takenover"); continue; }
    await prisma.conversation.upsert({
      where: { botId_remoteJid: { botId, remoteJid: c.jid } },
      create: data,
      // Resync: perbarui state penting + preview pesan terakhir.
      update: {
        takenOver: data.takenOver,
        lastGreetedAt: data.lastGreetedAt,
        unreadCount: data.unreadCount,
        lastMessageAt: data.lastMessageAt,
        lastMessageText: data.lastMessageText,
        name: data.name,
      },
    });
    bump("conv");
  }

  // Peta (botId+jid) → conversationId untuk pasang pesan
  const convIdMap = new Map();
  if (!DRY) {
    const rows = await prisma.conversation.findMany({ select: { id: true, botId: true, remoteJid: true } });
    for (const r of rows) convIdMap.set(`${r.botId}|${r.remoteJid}`, r.id);
  }

  // 3) MESSAGES — chatlogs (sudah difilter 7 hari di dump). Media: path saja.
  const logs = load("chatlogs.json");
  let batch = [];
  const flush = async () => {
    if (DRY || batch.length === 0) { batch = []; return; }
    const res = await prisma.message.createMany({ data: batch, skipDuplicates: true });
    bump("msg_inserted", res.count);
    batch = [];
  };
  for (const m of logs) {
    const suf = suffixOf(m.jid);
    if (suf === "broadcast" || m.jid?.includes("broadcast")) { bump("msg_skip_broadcast"); continue; }
    const botId = botMap.get(oid(m.botId));
    if (!botId) { bump("msg_skip_nobot"); continue; }
    const convId = DRY ? "dry" : convIdMap.get(`${botId}|${m.jid}`);
    if (!convId) { bump("msg_skip_noconv"); continue; }
    const md = m.metadata || {};
    const row = {
      conversationId: convId,
      botId,
      waMessageId: m.waMessageId || `mongo_${oid(m._id)}`,
      direction: m.isFromBot ? "OUTBOUND" : "INBOUND",
      fromMe: !!m.isFromBot,
      senderJid: m.senderJid || null,
      senderName: m.senderName || null,
      type: msgType(m.messageType),
      text: m.messageContent ?? null,
      quotedText: md.quotedMessage || null,
      mediaPath: md.mediaUrl || null,
      mediaMime: md.mimeType || null,
      mediaName: md.fileName || null,
      revoked: !!m.isRevoked,
      editedAt: dateOf(m.editedAt),
      metadata: md.source ? { source: md.source } : undefined,
      timestamp: dateOf(m.timestamp) || new Date(0),
    };
    bump("msg");
    if (DRY) continue;
    batch.push(row);
    if (batch.length >= 1000) await flush();
  }
  await flush();

  // 4) ACCESS CONTROL — BLACKLIST only. REFRESH penuh (Mongo = sumber kebenaran).
  const acl = load("accesscontrols.json").filter((a) => a.listType === "BLACKLIST");
  const aclSeen = new Set();
  const aclRows = [];
  for (const a of acl) {
    const botId = a.scope === "PER_BOT" ? botMap.get(oid(a.botId)) : null;
    const identifier = norm(a.identifier);
    if (!identifier) { bump("acl_skip_empty"); continue; }
    const key = `${a.scope}|${botId || ""}|${identifier}`;
    if (aclSeen.has(key)) { bump("acl_skip_dup"); continue; }
    aclSeen.add(key);
    aclRows.push({ identifier, scope: a.scope, botId: botId || null, note: `migrasi:${a.identifierType}` });
    bump("acl");
  }
  if (!DRY) {
    await prisma.accessControl.deleteMany({ where: { note: { startsWith: "migrasi:" } } });
    if (aclRows.length) await prisma.accessControl.createMany({ data: aclRows });
  }

  // 5) SLA EXCLUSION — REFRESH penuh.
  const sla = load("slaexclusions.json");
  const slaSeen = new Set();
  const slaRows = [];
  for (const s of sla) {
    const botId = s.scope === "PER_BOT" ? botMap.get(oid(s.botId)) : null;
    const identifier = norm(s.jid);
    if (!identifier) { bump("sla_skip_empty"); continue; }
    const key = `${s.scope}|${botId || ""}|${identifier}`;
    if (slaSeen.has(key)) { bump("sla_skip_dup"); continue; }
    slaSeen.add(key);
    slaRows.push({ identifier, scope: s.scope, botId: botId || null, label: s.label || null });
    bump("sla");
  }
  if (!DRY) {
    await prisma.slaExclusion.deleteMany({});
    if (slaRows.length) await prisma.slaExclusion.createMany({ data: slaRows });
  }

  // 6) USERS — admin/operator. Upsert by username (admin lama merge ke seed).
  //    password (bcrypt) → passwordHash apa adanya; allowedBots ObjectId→Bot.id.
  const PAGE = (p) => (p === "chat-logs" ? "chat" : p);
  for (const u of loadOpt("users.json")) {
    const allowedBots = (u.allowedBots || [])
      .map((b) => botMap.get(oid(b)))
      .filter(Boolean);
    const data = {
      username: u.username,
      passwordHash: u.password, // bcrypt cost 10 — kompatibel bcryptjs
      displayName: u.displayName || null,
      role: (u.role || "operator").toUpperCase(), // admin→ADMIN, operator→OPERATOR
      isActive: u.isActive !== false,
      allBotsAccess: u.allBotsAccess ?? (u.role === "admin"),
      allowedBots,
      allPagesAccess: true, // lama tak punya flag ini → izinkan semua halaman
      allowedPages: (u.allowedPages || []).map(PAGE),
      lastLoginAt: dateOf(u.lastLogin),
      createdAt: dateOf(u.createdAt) || new Date(),
    };
    bump("user");
    if (DRY) { console.log(`  user: ${u.username} (${data.role})`); continue; }
    await prisma.user.upsert({ where: { username: u.username }, create: data, update: data });
  }

  // 7) WHATSAPP CONTACT — seed nama kontak (di-refresh runtime saat bot CONNECTED).
  const contacts = loadOpt("whatsappcontacts.json");
  let cbatch = [];
  const cflush = async () => {
    if (DRY || cbatch.length === 0) { cbatch = []; return; }
    // upsert massal: skipDuplicates + (botId,jid) PK → idempotent
    const res = await prisma.whatsAppContact.createMany({ data: cbatch, skipDuplicates: true });
    bump("contact_inserted", res.count);
    cbatch = [];
  };
  for (const c of contacts) {
    const botId = botMap.get(oid(c.botId));
    if (!botId || !c.jid) { bump("contact_skip"); continue; }
    bump("contact");
    if (DRY) continue;
    cbatch.push({
      botId, jid: c.jid, lid: c.lid || null, phoneNumber: c.phoneNumber || null,
      name: c.name || null, notify: c.notify || null, verifiedName: c.verifiedName || null,
      imgUrl: c.imgUrl ?? null, lastSyncedAt: dateOf(c.lastSyncedAt) || new Date(),
    });
    if (cbatch.length >= 1000) await cflush();
  }
  await cflush();

  // 8) RESPONSE METRIC — riwayat SLA. id deterministik `m_<oid>` → idempotent &
  //    tak menimpa metrik live (ber-cuid) yang muncul setelah bot CONNECTED.
  const rmRows = [];
  for (const r of loadOpt("responsemetrics.json")) {
    const botId = botMap.get(oid(r.botId));
    const convId = convIdMap.get(`${botId}|${r.jid}`);
    if (!botId || !convId) { bump("rm_skip"); continue; }
    rmRows.push({
      id: `m_${oid(r._id)}`, botId, conversationId: convId,
      inboundAt: dateOf(r.userTimestamp), replyAt: dateOf(r.botTimestamp),
      responseMs: i32(r.responseTimeMs),
      businessHoursMs: r.withinBusinessHours ? i32(r.responseTimeMs) : 0,
      withinBusinessHours: r.withinBusinessHours !== false,
      breached: !!r.slaBreach, createdAt: dateOf(r.createdAt) || new Date(),
    });
    bump("rm");
  }
  if (!DRY && rmRows.length) await prisma.responseMetric.createMany({ data: rmRows, skipDuplicates: true });

  // 9) DEAD-AIR INCIDENT — riwayat. conversationId WAJIB (unique) → skip bila tak ada.
  const daRows = [];
  for (const d of loadOpt("deadairincidents.json")) {
    const botId = botMap.get(oid(d.botId));
    const convId = convIdMap.get(`${botId}|${d.jid}`);
    if (!botId || !convId) { bump("da_skip"); continue; }
    daRows.push({
      id: `m_${oid(d._id)}`, botId, conversationId: convId, remoteJid: d.jid,
      lastInboundAt: dateOf(d.lastInboundAt), detectedAt: dateOf(d.detectedAt) || new Date(),
      resolvedAt: dateOf(d.resolvedAt), businessHoursElapsedMs: i32(d.businessHoursElapsedMs),
      state: (d.state || "open").toUpperCase(), // open→OPEN, resolved→RESOLVED
    });
    bump("da");
  }
  if (!DRY && daRows.length) await prisma.deadAirIncident.createMany({ data: daRows, skipDuplicates: true });

  console.log("\n=== Ringkasan ===");
  for (const [k, v] of Object.entries(stats).sort()) console.log(`  ${k}: ${v}`);
  console.log(DRY ? "\nDRY-RUN selesai (tidak ada tulisan ke DB).\n" : "\nMigrasi/resync selesai.\n");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
