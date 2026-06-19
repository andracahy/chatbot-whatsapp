-- Relasi 1-1 Conversation <-> TranscriptScore (FK) agar filter "belum dinilai"
-- bisa dilakukan di DB tanpa memuat seluruh id ter-skor (notIn) ke memori.

-- Buang skor yatim (conversation sudah terhapus) supaya penambahan FK tak gagal.
DELETE FROM "TranscriptScore" ts
WHERE NOT EXISTS (
  SELECT 1 FROM "Conversation" c WHERE c.id = ts."conversationId"
);

ALTER TABLE "TranscriptScore"
  ADD CONSTRAINT "TranscriptScore_conversationId_fkey"
  FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
