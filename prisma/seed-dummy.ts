import "dotenv/config";
import { PrismaClient, type Prisma } from "@prisma/client";

// Seed DUMMY untuk uji menu Transkrip/Funnel/Laporan Balasan. Aman & idempotent:
// hanya menyentuh bot "Bot Dummy (test)" + percakapan ber-nomor 62899xxxx.
// Jalankan: npm run db:seed-dummy   (hapus ulang: otomatis bersihkan dummy lama)

const prisma = new PrismaClient();

const DUMMY_BOT_NAME = "Bot Dummy (test)";
const JID_PREFIX = "62899"; // penanda data dummy

type Outcome =
  | "ordered" | "quoted" | "declined" | "referred" | "fizzled" | "info_only" | "awaiting" | "unknown";

interface Scenario {
  outcome: Outcome;
  name: string;
  turns: { who: "user" | "bot"; text: string }[];
  kpi: { helpfulness: number; clarity: number; politeness: number; resolution: number };
  responseSec: number; // waktu balas pertama (untuk ResponseMetric)
  corrected?: boolean;
}

// Template percakapan CCTV (Bahasa Indonesia). ≥3 turn tiap sisi → "engaged".
const SCENARIOS: Scenario[] = [
  {
    outcome: "ordered", name: "Pak Hendra", responseSec: 25,
    kpi: { helpfulness: 5, clarity: 5, politeness: 5, resolution: 5 },
    turns: [
      { who: "user", text: "Selamat pagi, mau tanya kamera DS-2CD1023G0-I ready?" },
      { who: "bot", text: "Pagi Pak Hendra, ready Pak. Untuk berapa titik ya?" },
      { who: "user", text: "4 titik, sekalian DVR sama pasang" },
      { who: "bot", text: "Paket 4 kamera 2MP + DVR + pemasangan area Bogor Rp 4.250.000 Pak." },
      { who: "user", text: "Oke deal, tolong dijadwalkan pemasangan besok ya" },
      { who: "bot", text: "Siap Pak, pesanan dicatat. Teknisi datang besok jam 10. Terima kasih!" },
    ],
  },
  {
    outcome: "quoted", name: "Bu Sinta", responseSec: 40,
    kpi: { helpfulness: 4, clarity: 4, politeness: 5, resolution: 3 },
    turns: [
      { who: "user", text: "Halo, kalau 8 kamera untuk ruko berapa ya?" },
      { who: "bot", text: "Halo Bu, untuk 8 kamera 2MP + DVR 8CH + HDD 1TB sekitar Rp 6.900.000." },
      { who: "user", text: "Itu udah termasuk pasang?" },
      { who: "bot", text: "Sudah termasuk pemasangan & kabel 20m/titik Bu." },
      { who: "user", text: "Oke saya pikir-pikir dulu ya, makasih" },
      { who: "bot", text: "Baik Bu, ditunggu kabarnya. Boleh hubungi kami kapan saja." },
    ],
  },
  {
    outcome: "declined", name: "Mas Doni", responseSec: 90,
    kpi: { helpfulness: 4, clarity: 4, politeness: 4, resolution: 2 },
    turns: [
      { who: "user", text: "Bang, 2 kamera murah ada?" },
      { who: "bot", text: "Ada Mas, paket 2 kamera 2MP + DVR Rp 1.850.000 terpasang." },
      { who: "user", text: "Wah kemahalan, di tempat lain 1,2 jt" },
      { who: "bot", text: "Itu sudah garansi 1 tahun & pemasangan Mas. Kualitas beda." },
      { who: "user", text: "Ga jadi deh kalau gitu" },
      { who: "bot", text: "Baik Mas, terima kasih sudah menghubungi kami." },
    ],
  },
  {
    outcome: "referred", name: "Pak Budi", responseSec: 60,
    kpi: { helpfulness: 4, clarity: 3, politeness: 5, resolution: 4 },
    turns: [
      { who: "user", text: "Saya butuh CCTV untuk pabrik 30 titik + integrasi NVR" },
      { who: "bot", text: "Untuk skala besar & integrasi, saya teruskan ke tim project ya Pak." },
      { who: "user", text: "Oke boleh, tolong dihubungi ya" },
      { who: "bot", text: "Sudah saya teruskan ke Pak Anto (tim project), beliau akan menghubungi." },
      { who: "user", text: "Siap terima kasih" },
      { who: "bot", text: "Sama-sama Pak Budi." },
    ],
  },
  {
    outcome: "fizzled", name: "Rina", responseSec: 320,
    kpi: { helpfulness: 3, clarity: 3, politeness: 4, resolution: 1 },
    turns: [
      { who: "user", text: "kak cctv wireless ada?" },
      { who: "bot", text: "Ada Kak, ada tipe baterai & tipe colok adaptor. Untuk indoor atau outdoor?" },
      { who: "user", text: "outdoor" },
      { who: "bot", text: "Untuk outdoor rekomen yang adaptor + solar panel Kak, lebih stabil." },
      { who: "bot", text: "Halo Kak, jadi pesan yang mana?" },
    ],
  },
  {
    outcome: "info_only", name: "Pak Eko", responseSec: 35,
    kpi: { helpfulness: 5, clarity: 5, politeness: 5, resolution: 4 },
    turns: [
      { who: "user", text: "Mau tanya, CCTV bisa dipantau dari HP?" },
      { who: "bot", text: "Bisa Pak, lewat aplikasi (Hik-Connect/iVMS) gratis, asal ada internet." },
      { who: "user", text: "Oh gitu, perlu langganan ga?" },
      { who: "bot", text: "Tidak perlu langganan Pak, cukup internet di lokasi." },
      { who: "user", text: "Oke makasih infonya" },
      { who: "bot", text: "Sama-sama Pak Eko, semoga membantu." },
    ],
  },
  {
    outcome: "awaiting", name: "Bu Yanti", responseSec: 50,
    kpi: { helpfulness: 4, clarity: 4, politeness: 4, resolution: 3 },
    turns: [
      { who: "user", text: "Tolong dibuatkan penawaran 6 kamera untuk rumah 2 lantai" },
      { who: "bot", text: "Baik Bu, saya siapkan penawaran detail ya, mohon ditunggu." },
      { who: "user", text: "Oke ditunggu" },
      { who: "bot", text: "Sedang saya hitung kebutuhan kabel & posisi titik Bu." },
    ],
  },
  {
    outcome: "unknown", name: "Anto", responseSec: 70,
    kpi: { helpfulness: 2, clarity: 2, politeness: 3, resolution: 2 },
    turns: [
      { who: "user", text: "halo" },
      { who: "bot", text: "Halo, ada yang bisa dibantu?" },
      { who: "user", text: "cctv" },
      { who: "bot", text: "Maksudnya gimana ya?" },
      { who: "user", text: "ya cctv lah masa ga ngerti" },
      { who: "bot", text: "Mohon maaf, boleh diperjelas kebutuhannya?" },
    ],
  },
];

const round1 = (n: number) => Math.round(n * 10) / 10;
const composite = (k: Scenario["kpi"]) =>
  round1((k.helpfulness + k.clarity + k.politeness + k.resolution) / 4);

async function main() {
  // 1) Bot dummy.
  let bot = await prisma.bot.findFirst({ where: { name: DUMMY_BOT_NAME } });
  if (!bot) {
    bot = await prisma.bot.create({
      data: { name: DUMMY_BOT_NAME, role: "SALES", status: "CONNECTED", phoneNumber: "628000000000" },
    });
  }

  // 2) Bersihkan dummy lama (hanya bot ini + nomor 62899).
  const old = await prisma.conversation.findMany({
    where: { botId: bot.id, remoteJid: { startsWith: JID_PREFIX } },
    select: { id: true },
  });
  const oldIds = old.map((c) => c.id);
  if (oldIds.length) {
    await prisma.transcriptScore.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.responseMetric.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.message.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.conversation.deleteMany({ where: { id: { in: oldIds } } });
  }

  // 3) Generate: ulang skenario beberapa kali, sebar di 25 hari terakhir.
  const COPIES = 4; // 8 skenario × 4 = 32 percakapan
  let made = 0;
  for (let copy = 0; copy < COPIES; copy++) {
    for (let s = 0; s < SCENARIOS.length; s++) {
      const sc = SCENARIOS[s];
      const idx = copy * SCENARIOS.length + s;
      const dayAgo = idx % 25; // sebar 0..24 hari lalu
      const base = new Date();
      base.setDate(base.getDate() - dayAgo);
      base.setHours(10 + (idx % 6), 15, 0, 0); // jam kerja 10–15

      const remoteJid = `${JID_PREFIX}${String(1000 + idx)}@s.whatsapp.net`;
      const conv = await prisma.conversation.create({
        data: {
          botId: bot.id,
          remoteJid,
          phoneNumber: `${JID_PREFIX}${1000 + idx}`,
          type: "DIRECT",
          name: `${sc.name} #${copy + 1}`,
          nameSource: "pushname",
          takenOver: true, // human-handled → masuk metrik SLA
        },
      });

      // Pesan: timestamp naik ~1–2 menit per turn.
      let t = base.getTime();
      const msgs: Prisma.MessageCreateManyInput[] = sc.turns.map((turn, ti) => {
        t += (60 + (ti % 3) * 45) * 1000;
        const out = turn.who === "bot";
        return {
          conversationId: conv.id,
          botId: bot!.id,
          waMessageId: `dummy-${idx}-${ti}`,
          direction: out ? "OUTBOUND" : "INBOUND",
          fromMe: out,
          senderName: out ? DUMMY_BOT_NAME : sc.name,
          type: "TEXT",
          text: turn.text,
          timestamp: new Date(t),
        };
      });
      await prisma.message.createMany({ data: msgs });

      const lastTs = new Date(t);
      await prisma.conversation.update({
        where: { id: conv.id },
        data: { lastMessageAt: lastTs, lastMessageText: sc.turns[sc.turns.length - 1].text },
      });

      // Lewati pembuatan skor & metrik bila SEED_SCORES=0 → percakapan saja,
      // supaya bisa di-skor MANUAL (lihat hasil AI asli).
      if (process.env.SEED_SCORES === "0") {
        made++;
        continue;
      }

      // Skor transkrip.
      const comp = composite(sc.kpi);
      const scores: Record<string, unknown> = { ...sc.kpi, composite: comp, outcome: sc.outcome };
      if (sc.corrected || idx % 7 === 0) {
        // sebagian "dikoreksi": simpan snapshot AI + naikkan sedikit.
        scores.ai = { ...sc.kpi, composite: comp, outcome: sc.outcome };
        scores.helpfulness = Math.min(5, sc.kpi.helpfulness + 0.5);
        scores.composite = round1(
          ((scores.helpfulness as number) + sc.kpi.clarity + sc.kpi.politeness + sc.kpi.resolution) / 4,
        );
        scores.correctedBy = "admin";
        scores.correctedAt = lastTs.toISOString();
      }
      await prisma.transcriptScore.create({
        data: {
          conversationId: conv.id,
          botId: bot.id,
          scores: scores as Prisma.InputJsonValue,
          reasoning: `Outcome ${sc.outcome}; layanan ${comp >= 4 ? "baik" : comp >= 3 ? "cukup" : "perlu perbaikan"}.`,
          messageCount: msgs.length,
          scoredAt: lastTs,
        },
      });

      // Metrik SLA (1 balasan pertama).
      const inboundAt = new Date(base.getTime());
      const replyAt = new Date(base.getTime() + sc.responseSec * 1000);
      const ms = sc.responseSec * 1000;
      await prisma.responseMetric.create({
        data: {
          botId: bot.id,
          conversationId: conv.id,
          inboundAt,
          replyAt,
          responseMs: ms,
          businessHoursMs: ms,
          withinBusinessHours: true,
          breached: ms > 300_000, // >5 menit
          createdAt: replyAt,
        },
      });
      made++;
    }
  }

  // eslint-disable-next-line no-console
  console.log(`Dummy di-seed: bot="${DUMMY_BOT_NAME}" (${bot.id}), ${made} percakapan + skor + metrik.`);
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
