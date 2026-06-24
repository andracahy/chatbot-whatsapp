# 011 — Dimensi product_knowledge khusus sales (Option C)

> **Status**: Accepted
> **Tanggal**: 2026-06-24

## Konteks
Scoring transkrip pakai 4 KPI tetap (helpfulness, clarity, politeness, resolution)
untuk SEMUA role; yang beda per-role hanya teks persona. Muncul 3 masalah:
1. Tak ada sinyal mutu khas-role (mis. pengetahuan produk untuk sales).
2. `resolution` (Tuntas) menghukum hasil di luar kendali agen (stok habis/harga) —
   padahal hasil bisnis sudah tercatat terpisah di `outcome`/`failureReason`.
3. Bila ditambah dimensi produk: tak relevan saat pelanggan tak menyinggung produk.

`KPI_DIMS` (4-tetap) dipakai 6+ pembaca (transcripts, detail, eval, leaderboard,
agents, funnel, UI, koreksi). Mengubahnya jadi variabel-per-role = blast radius besar
+ skor historis campur bentuk.

## Keputusan
**Option C (hybrid, aditif):**
- Pertahankan 4 KPI universal + `composite` (mean 4) tanpa perubahan → skor lintas-role
  tetap sebanding (leaderboard/eval aman).
- **Sinyal khusus-sales (role SALES saja)** dikumpulkan via klausa `SALES_SPEC` di `scorer.ts`,
  digerbangi `isSalesRole()` + `SALES_ROLES = ["SALES"]` (sumber tunggal di `schema.ts`):
  - `outcome` + `failureReason` (corong order) — admin/support/internal TIDAK menghasilkan order,
    jadi "order atau bukan" tak relevan → tak diminta & tak disimpan (UI sembunyikan badge).
  - `product_knowledge` (0..5 atau `null`=N/A bila tak ada bahasan produk; stok-habis TETAP dinilai).
    Disimpan di `scores.productKnowledge` + `scores.reasons.product_knowledge`. **TIDAK** dilebur ke
    composite — metrik sales terpisah di kartu skor.
  - Non-sales: semua field di atas absent → `readStoredScore` mengembalikan `outcome:null`,
    `productKnowledge:null`.
- **SALES_INTERNAL DIKECUALIKAN** (komunikasi internal, bukan order) → diperlakukan seperti
  admin/support: hanya 4 KPI inti.
- Perbaiki rubrik `resolution` (semua role): jangan turunkan semata karena faktor eksternal
  bila agen menangani optimal (info jelas + alternatif/eskalasi).

## Alasan
Aditif → invariant 4-dim aman, 6+ reader tak tersentuh, skor historis tetap valid
(reader toleran: absent → null, bukan 0). Memenuhi kebutuhan sinyal sales tanpa merusak
komparabilitas lintas-role. N/A mencegah dimensi tak-relevan mengotori skor.

## Konsekuensi
**Positif:** skor sales lebih kaya; resolution lebih adil; tanpa migrasi DB (scores = JSON).
**Negatif / Trade-off:**
- Hanya memengaruhi skor KE DEPAN + re-score manual; transkrip sales lama tak punya
  product_knowledge sampai di-skor ulang.
- product_knowledge belum masuk leaderboard/eval/funnel (sengaja, MVP). Bila kelak ingin
  agregasi product_knowledge per-agen sales, tambah reader terpisah (jangan lebur composite).
- Bergantung kepatuhan LLM mengisi field saat produk dibahas; klausa prompt eksplisit +
  fallback null bila absent.
