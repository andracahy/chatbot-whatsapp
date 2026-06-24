### A. Gate-level (semua role)

- **A1**: Kirim chat, AI OFF → Bot diam == Sukses
- **A2**: AI ON, kirim teks → Bot balas == Sukses
- **A3**: Kirim sticker/gambar tanpa caption → Bot diam == Sukses
- **A4**: Aktifkan takeover, kirim → Bot diam == Sukses
- **A5**: Matikan takeover, kirim → Bot balas == Sukses
- **A6**: Nomor di blacklist, kirim DIRECT → Bot diam == Sukses
- **A7**: Jam kerja tutup + closedMessage → Bot kirim closedMessage == Sukses
- **A8**: Jam kerja tutup + pesan tutup kosong → Bot diam total == Sukses
- **A9**: Pesan fromMe (HP sendiri) → Tidak trigger balasan == Sukses

---

### B. Grup

- **B1**: groupMentionEnabled OFF, chat grup tanpa mention → Diam == Sukses
- **B2**: ON, chat grup tanpa mention → Diam == Sukses

---

### C. Role umum

- **C1**: Chat pertama hari ini → Salam harian + balasan (2 pesan) == Sukses
- **C2**: Chat kedua hari sama → Balasan saja == Sukses
- **C3**: Kirim “bicara dengan CS manusia” → Balas handoff + takeover
- **C4**: (RAG ON) tanya isi KB → Jawaban sertakan info KB

---

### D. Role SALES

- **D1**: Nomor belum terdaftar → Minta nama
- **D2**: Nama <2 huruf → Minta ulang nama
- **D3**: Nama valid → Minta email
- **D4**: Email salah → Tolak, minta ulang
- **D5**: Email valid → Registrasi berhasil + sambutan
- **D6**: Customer terdaftar, “cari kamera 4mp” → DISCOVER produk bernomor
- **D7**: “pesan nomor 2” → ORDER context → cart link
- **D8**: “pesan SKU 2 unit” → ORDER via SKU → cart
- **D9**: Order SKU stok habis → Tawarkan alternatif bernomor
- **D10**: “status servis / RMA” → Balas kontak support 628881894950
- **D11**: “jam buka / alamat / garansi” → INFO via model info
- **D12**: Chat biasa (terdaftar) → INQUIRY dengan context nama customer
- **D13**: Nomor belum resolve (LID/phone null) → Fallback AI biasa

---

### E. Role SUPPORT

- **E1**: Pertanyaan teknis → Balas dari model technical-support-alvamitra
- **E2**: Bot SALES/ADMIN lain → Flow masing-masing tetap

---

### F. Role ADMIN

- **F1**: Kirim pesan → Balas dari model admin-bogor-cctv

---

### G. Anti-spam & SLA

- **G1**: >8 pesan dalam 60 detik → Balasan ke-9+ di-skip
- **G2**: Cek menu Performa → Muncul ResponseMetric
- **G3**: Customer revoke pesan → Dashboard tandai revoked

---

### H. Robustness

- **H1**: Putus AI provider, kirim chat → Bot diam, pesan tercatat
- **H2**: Restart server, scan ulang → Session DB pulih, balas normal

---

👉 Format ini sudah **ringkas, checklist-friendly**, cocok untuk manual testing di Notion atau dokumen QA. Mau saya buatkan versi **checkbox checklist** biar langsung bisa dipakai tester?