import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Baileys, pino, qrcode adalah lib Node-only (punya optional deps seperti
  // jimp/sharp). Jangan di-bundle; require dari node_modules saat runtime.
  serverExternalPackages: [
    "@whiskeysockets/baileys",
    "pino",
    "pino-pretty",
    "qrcode",
  ],
};

export default nextConfig;
