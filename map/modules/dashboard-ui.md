# Modul: Dashboard UI

> **Tanggung jawab**: Halaman login & dashboard kelola bot + QR realtime.
> **Last updated**: 2026-06-18

## Desain (KRITIS — tema gelap)
- **Design system terpusat** di `src/app/globals.css`: token warna via Tailwind v4
  `@theme` (jadi utility: `bg-surface`, `text-muted`, `border-line`, `bg-brand`,
  dst.) + class reusable di `@layer components`: `.card`, `.input`, `.btn-primary`,
  `.btn-ghost`, `.btn-danger`, `.label`, `.section-title`. **Pakai class ini**, jangan
  hardcode `zinc/emerald` lagi.
- Tema **dark penuh**, aksen **hijau modern** (`--color-brand #25d97e`), `color-scheme:dark`.
  Jangan masukkan warna terang/`bg-white` (kecuali QR code yang memang butuh latar putih).
- **Shell sidebar**: `src/app/dashboard/layout.tsx` (server, fetch session sekali) →
  `src/components/sidebar.tsx` (`DashboardShell`, client). Sidebar pegang state drawer
  mobile + `usePathname` untuk active. **Halaman TIDAK lagi render nav sendiri** &
  tidak pakai wrapper `min-h-screen`/`max-w` luar — cukup konten + container
  `mx-auto max-w-6xl ... py-8`. `dashboard-nav.tsx` (top-nav lama) sudah dihapus.

## Peta route → komponen (PASCA reorg IA 2026-06-18)
> ⚠️ Root `/dashboard` BUKAN lagi daftar bot. Bot dipindah ke `/dashboard/bots`.

| Route | Komponen | Peran |
|---|---|---|
| `/dashboard` | `DashboardLiveClient` | **Monitoring SLA live** ala dashboard ops project lama: header+PulseDot + tombol admin "Ambang"/"Blacklist" (dialog), KPI strip 4, chart "Kecepatan Balas · 7 Hari" (legend cepat/lambat/telat + 3 stat box + histogram berwarna per-ambang), lane bawah 2-kolom: "Belum Dibalas" (`PendingQueue` — kartu compact: dot tier + nama + chip bot + preview pesan terakhir + timer menit+detik `fmtLive` (`16m 13d`) + tombol "Abaikan") & "Sedang Chat" (chat aktif ≤1 jam), fullscreen halaman + "Fokus" antrean. Dialog: `sla-threshold-dialog`, `sla-blacklist-dialog`. Ikon inline (tanpa lucide) |
| `/dashboard/bots` | `DashboardClient` | Kelola bot (CRUD, QR, settings, status socket) |
| `/dashboard/chat` | `ChatClient` | Chat logging + balas manual + media + tombol **Export to Call** (modal `CrmCallExportModal` → CRM SmartJMP) |
| `/dashboard/export-call` | `ExportCallClient` | **Export Call (bulk)**: filter bot+tanggal+Inbound/Outbound, centang session, push ke CRM Call. Gated `pageKey=export-call`. Lihat ADR 009 |
| `/dashboard/performance` | — | **Hub**: `redirect()` → `performance/leaderboard`. Tab (`PerfTabs`): Peringkat · Laporan Balasan · Funnel · Transkrip |
| `…/performance/leaderboard` | `LeaderboardClient` | Peringkat agen: KPI tim (Nilai Tim/Chat Dinilai/Median Balas/Perlu Perhatian) + tabel (bar volume, Nilai `scoreTone`, Median Balas, Sparkline tren, badge perlu perhatian) |
| `…/performance/agents/[botId]` | `AgentClient` | Drilldown: 3 sorotan + 5 kartu KPI (label sederhana) + Sparkline tren tiap KPI + distribusi waktu balas (`RtBars`) + daftar percakapan dinilai (→ chat) |
| `…/performance/reply-report` | `ReplyReportClient` | Laporan balas: KPI + tren harian (StackedBar) + per-bot (nama) + balasan terlama. Filter `AgentFilter` (per-bot) + `TimeRangeFilter` |
| `…/performance/funnel` | `FunnelClient` | **Funnel**: corong 4 tahap (Chat Masuk→Ngobrol Aktif→Dapat Penawaran→Jadi Order) + "tahap paling bocor" + donut Hasil Percakapan (outcome) + tombol admin "Hitung sekarang" (re-score). Tren harian compliance kini di Laporan Balasan |
| `…/performance/transcripts` | `TranscriptScoreClient` | **Transkrip Ter-skor** master-detail: daftar (filter periode/bot/outcome/flagged/cari + paginasi) + detail (panel skor 4 KPI+composite+reasoning, "Skor ulang", "Koreksi" admin) + transkrip chat read-only. Toolbar admin: "Prompt" (buka `ScoringPromptDialog` — editor prompt penilaian per-role) + "Nilai semua" (batch `POST /api/scoring/cron`, mirror tombol Funnel). `?c=` shareable |
| `/dashboard/accounts` | `AccountsClient` | CRUD user RBAC (admin) |
| `/dashboard/settings` | `SettingsClient` | **Hanya daftar blokir/blacklist** (admin). Knowledge base & editor prompt penilaian DIHAPUS dari sini (2026-06-19): prompt pindah ke dialog di Transkrip; UI knowledge dilepas (backend `/api/knowledge` tetap ada) |
| `/dashboard/profile` | `ProfileClient` | Edit nama + ganti password + kartu **Integrasi CRM** (set/hapus CRM API key, terenkripsi) |

Hub Performa dinavigasi via `perf/perf-tabs.tsx` (tab bar). Filter waktu/agent/jam-kerja
di `perf/filters.tsx` — **query-param driven** (shareable). Chart pakai `charts.tsx`
(Stat/Histogram/StackedBar/EmptyState — div primitif Tailwind-safe, tanpa lib chart).

## Sidebar (`sidebar.tsx`) — 3 grup
- **MONITORING**: Dashboard, Performa · **OPERASI**: Bot, Percakapan, Export Call · **SISTEM**: Akun, Pengaturan (admin)
- **Footer**: kartu `StatusBotCard` (bot aktif/total, fetch `/api/bots` tiap 30s) + `UserMenu`
  (popover ke atas: identitas, chip CRM Key `hasCrmApiKey`, Profil Saya, Logout). Lihat ADR 009.
- Active via `usePathname` (`startsWith`). `canSee(link,isAdmin,allPagesAccess,allowedPages)` sembunyikan link (`allPagesAccess=true` → semua; selain itu cek `allowedPages`). Footer: profil + Keluar.

## Lokasi inti
- `src/app/dashboard/layout.tsx` — server, fetch session sekali, render `DashboardShell`.
- `src/components/sidebar.tsx` — `DashboardShell` (sidebar + drawer mobile + children).
- `src/components/{dashboard-live-client,dashboard-client,chat-client,accounts-client,settings-client,profile-client}.tsx`
- `src/components/{bot-card,bot-settings-modal,qr-modal,status-badge,charts}.tsx`, `perf/*`, `ui/*`
- `src/hooks/use-socket.ts` (event bot:qr/bot:status + `onSlaAlert`), `src/lib/types.ts` (`BotView`, labels)

## Logika Inti (MENGAPA)
- Halaman server-component (`force-dynamic`) hanya fetch awal + render client;
  status realtime → no cache.
- **`dashboard-client.tsx`** pegang state bots + qrDataUrl; create bot → modal QR →
  tunggu `bot:qr` → `bot:status=CONNECTED` = sukses.
- **`BotView` DTO** (subset aman) — tanpa creds/keys. QR via data URL (`next/image unoptimized`).
- **`accounts-client.tsx`** "Tambah User" pakai modal seragam dgn "Tambah Bot"
  (header ikon + aksen gradient atas + footer `bg-bg-soft/50` Batal/Buat, `Select`
  bertema untuk role). Tombol pemicu di kanan header halaman. Edit user tetap modal
  terpisah (`EditUserModal`).

## Dependensi
| Dari | Yang dipakai |
|---|---|
| `src/hooks/use-socket` | event bot:qr / bot:status / sla:alert |
| API `/api/bots*` · `/api/sla*` · `/api/scoring*` | CRUD bot + data monitoring/performa |

## Area Berisiko
- State bot di client bisa drift dari DB kalau event socket terlewat (mis. koneksi
  socket putus). Refresh halaman = re-fetch dari server (sumber kebenaran).

## Gotchas
- `ROLE_LABELS`/`STATUS_LABELS` harus sinkron dengan enum Prisma.
- Komponen yang pakai hook/handler = `"use client"`. `page.tsx` dashboard tetap
  server component (hanya fetch + render client).
- Nav/izin halaman kini dievaluasi di `layout.tsx` + `sidebar.tsx` via flag
  `allPagesAccess` (BUKAN lagi fail-open "kosong=semua" — lihat `rbac.md`). Page server
  component **tetap** panggil `requirePageAccess` sebagai guard sebenarnya — sidebar
  hanya menyembunyikan link.
- Chat (`chat-client.tsx`) pakai `h-full` (bukan `h-screen`) karena tinggi disuplai
  shell. Modal (qr/settings/edit-user) tetap `fixed inset-0` overlay.
