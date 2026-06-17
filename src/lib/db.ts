import { PrismaClient } from "@prisma/client";

// Prisma client singleton. Disimpan di globalThis supaya tidak bikin koneksi
// baru tiap hot-reload (dev) dan konsisten lintas konteks (server + API routes).
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
