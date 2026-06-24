# 013 — Riwayat versi + rollback prompt penilaian

> **Status**: Accepted
> **Tanggal**: 2026-06-24

## Konteks
Prompt penilaian (persona per-role) editable admin tersimpan di `ScoringPrompt`
(**1 baris per role**, role = PK). Tiap simpan menimpa teks lama; `version` cuma
counter naik tanpa menyimpan isi. Akibatnya: tak bisa **rollback**, dan tak bisa
audit "versi prompt mana yang menilai transkrip X".

Ini regresi dari sistem lama (`chatbot`) yang menyimpan riwayat versi `PromptTemplate`
penuh. Hilangnya history terasa karena dialog edit sudah punya **panel Akurasi AI**
(MAE/bias vs koreksi manusia) — tanpa history, mustahil menjawab "setelah prompt diubah,
akurasi naik/turun?".

Pemisahan persona (editable) vs kontrak output (terkunci di `OUTPUT_SPEC`) DIPERTAHANKAN
— itu sudah benar (parser stabil, konsisten antar-role). Yang ditambah hanya history.

## Keputusan
Tambah tabel append-only `ScoringPromptVersion` (`role`, `version`, `systemPrompt`,
`updatedBy`, `createdAt`; unique `(role,version)`). `ScoringPrompt` tetap = pointer versi
AKTIF. Tiap PUT `/api/scoring/prompt`: transaksi atomik = update pointer aktif + insert
baris riwayat. Migrasi men-seed prompt aktif yang sudah ada sebagai versi pertamanya.

**Rollback = non-destruktif**: "Pakai versi lama" memuat teksnya ke editor → Simpan →
jadi versi BARU (mis. aktif v4, pakai v2 → simpan → v5 berisi teks v2). Riwayat tetap linear,
tak ada versi yang hilang/ditimpa.

Endpoint: `GET /api/scoring/prompt/versions?role=` (daftar versi), `POST /api/scoring/prompt/activate`
(aktifkan versi tertentu). UI dialog: panel "Riwayat versi" collapsible + tombol "Pakai"/"Aktif".

**Model pointer** (revisi UX): `ScoringPrompt.version` = nomor versi yang sedang AKTIF (pointer),
bukan sekadar counter. Dua operasi:
- **Simpan teks baru** (PUT): versi baru = `MAX(riwayat)+1` → create baris riwayat → pointer ke situ.
- **Rollback / "Pakai vN"** (POST activate): arahkan pointer ke isi vN **tanpa** membuat versi baru →
  UI menampilkan "vN · aktif". Tetap non-destruktif (tak ada baris dihapus). `MAX+1` saat edit
  berikutnya menjamin nomor tetap unik walau pointer sempat mundur.

## Alasan
Aditif → split persona/kontrak tetap utuh, `getScoringPrompt` (baca pointer aktif) tak
berubah. Rollback-sebagai-versi-baru lebih aman & audit-friendly daripada revert destruktif.
Memberi paritas dengan sistem lama untuk kemampuan yang relevan (history), tanpa membawa
kembali yang tak relevan (placeholder `{{...}}`).

## Konsekuensi
**Positif:** bisa rollback + bandingkan dampak prompt ke akurasi; audit "versi mana".
**Negatif / Trade-off:**
- Riwayat mulai dari migrasi (seed = 1 versi per role aktif). Edit-edit SEBELUM fitur ini
  tak terekam (memang sudah tertimpa).
- Belum ada penautan eksplisit `TranscriptScore.promptVersion` → baris `ScoringPromptVersion`
  (sekarang hanya angka `promptVersion` di-stamp). Cukup untuk audit dasar; tautan kuat = lanjutan.
- Tabel tumbuh per-edit (kecil; 4 role × jarang diedit → tak ada masalah retensi).
