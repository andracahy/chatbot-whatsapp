import crypto from "crypto";

// Mirror implementasi HMAC token dari ALVAMITRA-NEXTJS/lib/quotation/token.ts.
// Secret harus sama: QUOTATION_LINK_SECRET (shared antara chatbot & frontend).
// idEstimasi diset "0" sebagai sentinel "direct cart" (bukan dari quotation).

const TTL_SEC = 10 * 60; // 10 menit, sama dengan quotation

function getSecret(): string {
  const s = process.env.QUOTATION_LINK_SECRET;
  if (!s || s.length < 32)
    throw new Error("QUOTATION_LINK_SECRET belum diisi atau < 32 karakter");
  return s;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function sign(payloadB64: string): string {
  return b64url(crypto.createHmac("sha256", getSecret()).update(payloadB64).digest());
}

/**
 * Generate signed cart token untuk guest access ke halaman cart Alvamitra.
 * Format identik dengan QuotationTokenPayload di ALVAMITRA-NEXTJS.
 */
export function signCartToken(opts: {
  idPengguna: string;
  orgCode: string;
}): string {
  const payload = {
    idEstimasi: "0", // sentinel: direct cart, bukan quotation
    idPengguna: opts.idPengguna,
    orgCode: opts.orgCode,
    exp: Math.floor(Date.now() / 1000) + TTL_SEC,
  };
  const payloadB64 = b64url(Buffer.from(JSON.stringify(payload), "utf-8"));
  return `${payloadB64}.${sign(payloadB64)}`;
}

/**
 * Generate URL cart siap kirim ke customer.
 * Return null bila QUOTATION_LINK_SECRET atau ALVAMITRA_STORE_URL belum diisi.
 */
export function generateCartUrl(opts: {
  idPengguna: string;
  orgCode: string;
}): string | null {
  const base = process.env.ALVAMITRA_STORE_URL;
  if (!base) return null;
  try {
    const token = signCartToken(opts);
    return `${base}/cart?guest_token=${token}`;
  } catch {
    return null;
  }
}
