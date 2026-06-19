// Muat env SEBELUM modul lain (mis. Prisma) membaca process.env.
// Di-import paling awal di server.ts agar side-effect ini jalan lebih dulu.
// dotenv first-wins: .env.local (staging/local) menang; sisanya diisi dari .env (prod).
import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });
