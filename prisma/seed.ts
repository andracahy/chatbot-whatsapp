import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/auth";

// Seed single admin dari env (MVP). Idempotent (upsert).
const prisma = new PrismaClient();

async function main() {
  const username = process.env.ADMIN_USERNAME ?? "admin";
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    throw new Error("ADMIN_PASSWORD wajib di-set di .env");
  }
  const passwordHash = await hashPassword(password);
  // Admin penuh + akses semua bot (RBAC Wave 4).
  await prisma.user.upsert({
    where: { username },
    create: {
      username,
      passwordHash,
      role: "ADMIN",
      allBotsAccess: true,
      displayName: "Administrator",
    },
    update: { passwordHash, role: "ADMIN", allBotsAccess: true },
  });
  // eslint-disable-next-line no-console
  console.log(`Admin di-seed: ${username}`);
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
