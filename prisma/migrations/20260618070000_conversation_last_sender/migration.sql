-- AlterTable: nama pengirim pesan terakhir (preview grup "Nama: pesan")
ALTER TABLE "Conversation" ADD COLUMN     "lastMessageSender" TEXT;
