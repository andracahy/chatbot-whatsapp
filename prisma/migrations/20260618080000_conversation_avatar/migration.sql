-- AlterTable: cache foto profil (avatar) per percakapan
ALTER TABLE "Conversation" ADD COLUMN     "avatarPath" TEXT,
ADD COLUMN     "avatarUpdatedAt" TIMESTAMP(3);
