-- AlterTable: simpan konteks reply (pesan yang dibalas) pada Message
ALTER TABLE "Message" ADD COLUMN     "quotedId" TEXT,
ADD COLUMN     "quotedText" TEXT,
ADD COLUMN     "quotedSender" TEXT;
