# 001 — Baileys v7 + runner esbuild (bukan v6, bukan tsx)

> **Status**: Accepted
> **Tanggal**: 2026-06-17

## Konteks
Butuh engine WhatsApp multi-device. User punya pengalaman produksi: **Baileys v6
gagal** — scan QR tidak jalan di kasusnya, dan v6 tidak bisa mengambil nomor
telepon dari LID. **v7 bisa keduanya**. Namun v7 (`7.0.0-rcXX`) menarik dependency
`whatsapp-rust-bridge` yang **ESM-only** (package.json export hanya kondisi
`import`/`types`, tanpa `require`/`default`).

Akibatnya saat custom server dijalankan via **`tsx`**, resolver tsx gagal
me-resolve bridge → `ERR_PACKAGE_PATH_NOT_EXPORTED` → server crash. (`next build`
lolos karena baileys di-`serverExternalPackages`, jadi tidak benar-benar di-load.)
Node ESM native ME-LOAD bridge dengan benar (terbukti via `node --import`).

## Keputusan
Pakai **Baileys v7**. Jalankan custom server **bukan via tsx**, melainkan:
1. Bundle `server.ts` (+ `src/lib`) dengan **esbuild**, node_modules **external**
   (`scripts/esbuild-server.mjs`).
2. Jalankan hasilnya `node .server-dist/server.mjs`.
Baileys di-resolve Node ESM native saat runtime. `seed.ts` boleh tetap tsx
(tidak mengimpor baileys).

## Alasan
- v7 memenuhi kebutuhan nyata user (QR & nomor dari LID) yang v6 tidak.
- Masalah hanya di loader, bukan di Baileys → esbuild bundle menyelesaikannya
  dengan benar, bukan workaround rapuh.
- Bundle kecil (~9kb), startup cepat, portable.

## Konsekuensi
**Positif:** v7 features; runner deterministik; node_modules tetap di luar bundle.
**Negatif / Trade-off:**
- Ada build step server (`scripts/build-server.mjs`) + dev watcher
  (`scripts/dev-server.mjs`).
- v7 masih rc → pantau perubahan API.

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Baileys v6 + tsx (simpel) | v6 gagal QR & tak bisa nomor dari LID (kebutuhan user) |
| v7 + tsx | tsx gagal resolve `whatsapp-rust-bridge` ESM-only |
| v7 + Node native TS strip | tidak resolve path alias `@/` |
| patch `whatsapp-rust-bridge` | rapuh, lepas saat reinstall |
