-- Bersihkan nama yang sebenarnya nomor ter-mask WA ("+62••••••06") agar UI
-- fallback ke nomor penuh. Kriteria: mengandung digit TAPI tanpa huruf latin.
-- nameSource di-null-kan supaya percakapan ter-resolusi ulang saat pesan berikut
-- (bisa terisi nama asli dari Alvamitra/kontak bila ada).
UPDATE "Conversation"
SET "name" = NULL, "nameSource" = NULL
WHERE "name" IS NOT NULL AND "name" ~ '[0-9]' AND "name" !~ '[A-Za-z]';

UPDATE "WhatsAppContact"
SET "name" = NULL
WHERE "name" IS NOT NULL AND "name" ~ '[0-9]' AND "name" !~ '[A-Za-z]';
