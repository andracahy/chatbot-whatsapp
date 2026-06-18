-- AlterTable: simpan nomor PN hasil resolve dari LID untuk display di chat logs.
ALTER TABLE "Conversation" ADD COLUMN "phoneNumber" TEXT;
