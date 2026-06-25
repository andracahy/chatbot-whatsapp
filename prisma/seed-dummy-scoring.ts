import "dotenv/config";
import { PrismaClient, type Prisma } from "@prisma/client";
import { hashPassword } from "../src/lib/auth";

// Seed DUMMY untuk menguji UI Transkrip/Scoring (alur "Nilai semua" + progress).
// - Percakapan BELUM dinilai (tanpa TranscriptScore) → bisa di-skor manual lewat UI.
// - Beberapa akun dummy berbagai role (admin + operator dgn akses bot berbeda).
// Aman & idempotent: hanya menyentuh bot "test-bot" + nomor ber-prefix 62898 +
// akun ber-prefix "demo_". Jalankan: npm run db:seed-dummy-scoring

const prisma = new PrismaClient();

const TARGET_BOT_NAME = "test-bot";
const JID_PREFIX = "62898"; // penanda data dummy (beda dari seed-dummy lama: 62899)
const DEMO_PASSWORD = "demo1234"; // password seragam akun dummy (dev only)

interface Scenario {
  name: string;
  turns: { who: "user" | "bot"; text: string }[];
  gapMin?: number; // jeda menit antar-turn (default 1–2)
}

// Skenario CCTV (SALES). Mayoritas ≥2 turn → bisa dinilai. Dua skenario 1-turn
// sengaja disisipkan untuk menguji counter "Dilewati" (SKIPPED) di progress UI.
const SCENARIOS: Scenario[] = [
  {
    name: "Pak Rahmat",
    turns: [
      { who: "user", text: "Selamat siang, saya cari paket CCTV 4 kamera untuk toko" },
      { who: "bot", text: "Siang Pak Rahmat. Paket 4 kamera 2MP + DVR 4CH + HDD 500GB Rp 3.150.000 terpasang." },
      { who: "user", text: "Resolusinya cukup buat baca plat motor ga?" },
      { who: "bot", text: "Untuk plat disarankan 5MP Pak, ada paket 4 kamera 5MP Rp 4.650.000." },
      { who: "user", text: "Oke ambil yang 5MP, pasang hari Sabtu bisa?" },
      { who: "bot", text: "Bisa Pak, Sabtu jam 09.00 saya jadwalkan teknisi. Terima kasih ordernya!" },
    ],
  },
  {
    name: "Bu Lestari",
    turns: [
      { who: "user", text: "Halo, kamera buat outdoor yang tahan hujan ada?" },
      { who: "bot", text: "Ada Bu, tipe bullet IP67 tahan cuaca. Untuk berapa titik ya?" },
      { who: "user", text: "3 titik depan rumah" },
      { who: "bot", text: "Paket 3 kamera 2MP outdoor + DVR Rp 2.750.000 terpasang Bu." },
      { who: "user", text: "Saya diskusi dulu sama suami ya" },
      { who: "bot", text: "Baik Bu Lestari, kami tunggu kabarnya. Penawaran berlaku 7 hari." },
    ],
  },
  {
    name: "Mas Galih",
    turns: [
      { who: "user", text: "bro cctv yang bisa rekam suara ada?" },
      { who: "bot", text: "Ada Mas, kamera audio built-in. Cocok indoor. Berapa titik?" },
      { who: "user", text: "2 titik dalam kantor" },
      { who: "bot", text: "Paket 2 kamera audio 2MP + DVR Rp 2.100.000 Mas, sudah pasang." },
      { who: "user", text: "kabelnya rapi ga? takut berantakan" },
      { who: "bot", text: "Rapi Mas, pakai tray/klem & jalur plafon. Teknisi kami berpengalaman." },
      { who: "user", text: "oke nanti saya kabari" },
    ],
  },
  {
    name: "Pak Surya",
    turns: [
      { who: "user", text: "Saya butuh upgrade NVR existing, merknya Hikvision 16CH" },
      { who: "bot", text: "Untuk upgrade & integrasi NVR existing saya teruskan ke tim teknis ya Pak." },
      { who: "user", text: "boleh, segera ya" },
      { who: "bot", text: "Sudah saya teruskan ke tim teknis, akan dihubungi maks 1x24 jam Pak Surya." },
    ],
  },
  {
    name: "Kak Mira",
    turns: [
      { who: "user", text: "kak cctv mini buat kamar bayi ada yg bisa dr hp?" },
      { who: "bot", text: "Ada Kak, kamera mini PT 3MP, bisa dipantau & 2-way audio dari HP." },
      { who: "user", text: "berapaan tuh" },
      { who: "bot", text: "Rp 385.000 unit Kak (tanpa pasang, plug & play wifi)." },
      { who: "user", text: "ok nanti aku order ya makasih" },
      { who: "bot", text: "Sama-sama Kak Mira, ditunggu ordernya 🙏" },
    ],
  },
  {
    name: "Pak Joko",
    turns: [
      { who: "user", text: "Mau tanya garansi kamera berapa lama?" },
      { who: "bot", text: "Garansi unit 1 tahun Pak, plus garansi pemasangan 3 bulan." },
      { who: "user", text: "kalau rusak gimana prosesnya?" },
      { who: "bot", text: "Bawa/kirim ke kami, dicek & diganti bila kerusakan pabrik Pak Joko." },
      { who: "user", text: "oke jelas, makasih infonya" },
    ],
  },
  {
    name: "Bu Wulan",
    turns: [
      { who: "user", text: "Tolong dibuatkan penawaran lengkap 12 kamera untuk gudang" },
      { who: "bot", text: "Baik Bu, saya susun penawaran 12 kamera + NVR 16CH + HDD 2TB, mohon ditunggu." },
      { who: "user", text: "ok ditunggu hari ini ya" },
    ],
  },
  {
    name: "Mas Fadli",
    turns: [
      { who: "user", text: "harga 1 kamera aja berapa yang murah?" },
      { who: "bot", text: "Kamera 2MP indoor mulai Rp 165.000 unit Mas (tanpa pasang)." },
      { who: "user", text: "kalau sekalian dvr 4ch?" },
      { who: "bot", text: "DVR 4CH Rp 450.000. Bisa paket hemat 4 kamera + DVR Rp 1.450.000 Mas." },
      { who: "user", text: "wah lumayan, tapi nanti dulu deh" },
      { who: "bot", text: "Siap Mas Fadli, kabari saja bila sudah siap. Terima kasih." },
    ],
  },
  // ── Dua skenario PENDEK (1 turn) → harusnya SKIPPED saat scoring ──
  {
    name: "Ping Singkat A",
    turns: [{ who: "user", text: "halo" }],
  },
  {
    name: "Ping Singkat B",
    turns: [{ who: "user", text: "min ada cctv?" }],
  },
];

async function seedConversations(botId: string): Promise<number> {
  // Bersihkan dummy lama (hanya bot ini + nomor prefix 62898).
  const old = await prisma.conversation.findMany({
    where: { botId, remoteJid: { startsWith: JID_PREFIX } },
    select: { id: true },
  });
  const oldIds = old.map((c) => c.id);
  if (oldIds.length) {
    await prisma.transcriptScore.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.responseMetric.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.message.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.conversation.deleteMany({ where: { id: { in: oldIds } } });
  }

  let made = 0;
  for (let i = 0; i < SCENARIOS.length; i++) {
    const sc = SCENARIOS[i];
    const dayAgo = i % 14; // sebar 0..13 hari lalu (dalam window backfill 30 hari)
    const base = new Date();
    base.setDate(base.getDate() - dayAgo);
    base.setHours(10 + (i % 6), 20, 0, 0);

    const remoteJid = `${JID_PREFIX}${String(2000 + i)}@s.whatsapp.net`;
    const conv = await prisma.conversation.create({
      data: {
        botId,
        remoteJid,
        phoneNumber: `${JID_PREFIX}${2000 + i}`,
        type: "DIRECT",
        name: sc.name,
        nameSource: "pushname",
        takenOver: false,
      },
    });

    let t = base.getTime();
    const msgs: Prisma.MessageCreateManyInput[] = sc.turns.map((turn, ti) => {
      t += (sc.gapMin ?? 60 + (ti % 3) * 30) * 1000;
      const out = turn.who === "bot";
      return {
        conversationId: conv.id,
        botId,
        waMessageId: `dummy-score-${i}-${ti}`,
        direction: out ? "OUTBOUND" : "INBOUND",
        fromMe: out,
        senderName: out ? TARGET_BOT_NAME : sc.name,
        type: "TEXT",
        text: turn.text,
        timestamp: new Date(t),
      };
    });
    await prisma.message.createMany({ data: msgs });

    await prisma.conversation.update({
      where: { id: conv.id },
      data: { lastMessageAt: new Date(t), lastMessageText: sc.turns[sc.turns.length - 1].text },
    });
    made++;
  }
  return made;
}

async function seedAccounts(targetBotId: string): Promise<string[]> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  // Akun dummy berbagai role/akses (username prefix "demo_" → aman dibedakan).
  // UserRole hanya ADMIN | OPERATOR; variasi nyata operator = cakupan bot/halaman.
  const accounts: Prisma.UserCreateInput[] = [
    { username: "demo_admin", passwordHash, role: "ADMIN", displayName: "Demo Admin", allBotsAccess: true },
    { username: "demo_op_all", passwordHash, role: "OPERATOR", displayName: "Demo Operator (semua bot)", allBotsAccess: true },
    {
      username: "demo_op_sales", passwordHash, role: "OPERATOR", displayName: "Demo Operator (test-bot saja)",
      allBotsAccess: false, allowedBots: [targetBotId],
    },
    {
      username: "demo_op_none", passwordHash, role: "OPERATOR", displayName: "Demo Operator (tanpa bot)",
      allBotsAccess: false, allowedBots: [],
    },
  ];

  const created: string[] = [];
  for (const a of accounts) {
    await prisma.user.upsert({
      where: { username: a.username },
      create: a,
      update: {
        passwordHash, role: a.role, displayName: a.displayName,
        allBotsAccess: a.allBotsAccess, allowedBots: a.allowedBots ?? [],
      },
    });
    created.push(`${a.username} (${a.role})`);
  }
  return created;
}

async function main() {
  const bot = await prisma.bot.findFirst({ where: { name: TARGET_BOT_NAME } });
  if (!bot) {
    throw new Error(`Bot "${TARGET_BOT_NAME}" tidak ditemukan. Cek nama bot di DB.`);
  }

  const convCount = await seedConversations(bot.id);
  const accounts = await seedAccounts(bot.id);

  // eslint-disable-next-line no-console
  console.log(
    `Dummy scoring di-seed:\n` +
      `  Bot   : ${TARGET_BOT_NAME} (${bot.id})\n` +
      `  Conv  : ${convCount} percakapan BELUM dinilai (8 scoreable + 2 ping pendek → SKIPPED)\n` +
      `  Akun  : ${accounts.join(", ")}\n` +
      `  Login : password semua akun = "${DEMO_PASSWORD}"\n` +
      `  Tes   : buka Performa → Transkrip → "Nilai semua" untuk lihat progress UI.`,
  );
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
