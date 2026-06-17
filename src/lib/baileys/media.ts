import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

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
