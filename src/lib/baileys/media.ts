import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Lokasi simpan media. Default ./data/media (di Docker = volume persist).
export const MEDIA_DIR =
  process.env.MEDIA_DIR ?? path.join(process.cwd(), "data", "media");

// Tebak ekstensi file dari mime / nama dokumen.
export function extFromMime(mime?: string, fileName?: string): string {
  if (fileName && fileName.includes(".")) {
    return fileName.split(".").pop()!.toLowerCase();
  }
  if (!mime) return "bin";
  const sub = mime.split(";")[0].split("/")[1] ?? "bin";
  const map: Record<string, string> = {
    jpeg: "jpg",
    "svg+xml": "svg",
    quicktime: "mov",
    mpeg: "mp3",
    ogg: "ogg",
    "vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  };
  return map[sub] ?? sub;
}

// Kompres gambar (JPEG mozjpeg/PNG) untuk hemat storage. Fallback ke asli bila
// sharp gagal. JANGAN dipakai untuk sticker/video/audio.
export async function compressImage(
  buffer: Buffer,
  mime?: string,
): Promise<{ buffer: Buffer; ext: string; mime: string }> {
  try {
    if (mime?.includes("png")) {
      const out = await sharp(buffer).png({ compressionLevel: 9 }).toBuffer();
      return { buffer: out, ext: "png", mime: "image/png" };
    }
    const out = await sharp(buffer).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
    return { buffer: out, ext: "jpg", mime: "image/jpeg" };
  } catch {
    return { buffer, ext: extFromMime(mime), mime: mime ?? "application/octet-stream" };
  }
}

// Simpan buffer ke MEDIA_DIR/{botId}/{name}. Return path RELATIF (untuk disimpan
// di DB & dilayani via /api/media).
export async function saveMediaBuffer(
  botId: string,
  fileName: string,
  buffer: Buffer,
): Promise<string> {
  const dir = path.join(MEDIA_DIR, botId);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, fileName), buffer);
  return path.posix.join(botId, fileName);
}
