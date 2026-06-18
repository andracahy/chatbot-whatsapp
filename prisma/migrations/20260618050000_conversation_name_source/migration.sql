-- AlterTable: lacak sumber display name (Alvamitra > contact > pushname) agar
-- sumber prioritas tinggi tak ditimpa yang rendah & tak lookup berulang.
ALTER TABLE "Conversation" ADD COLUMN "nameSource" TEXT;
