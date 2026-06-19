import crypto from "crypto";

// Enkripsi simetris untuk secret per-user (CRM API key SmartJMP).
// AES-256-GCM (authenticated) — key dari env ENCRYPTION_SECRET (base64 32 byte).
// Format ciphertext: "v1:<iv_b64>:<tag_b64>:<cipher_b64>". IV acak tiap encrypt.
// Generate secret sekali: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_SECRET;
  if (!raw) throw new Error("ENCRYPTION_SECRET belum diisi");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32)
    throw new Error("ENCRYPTION_SECRET harus base64 dari 32 byte (256-bit)");
  return key;
}

export function encrypt(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

export function decrypt(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1")
    throw new Error("Format ciphertext tidak dikenal");
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getKey(),
    Buffer.from(ivB64, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/** Sanity check ringan: apakah nilai terlihat seperti hasil encrypt() kita. */
export function looksEncrypted(value: unknown): boolean {
  return typeof value === "string" && /^v1:[^:]+:[^:]+:[^:]+$/.test(value);
}
