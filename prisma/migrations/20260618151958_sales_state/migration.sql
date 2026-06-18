-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "salesState" JSONB;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "metadata" JSONB;
