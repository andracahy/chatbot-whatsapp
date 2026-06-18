import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

// Transcode audio (mis. WebM/Opus dari MediaRecorder browser) ke OGG/Opus —
// format yang dipakai WhatsApp untuk voice note (ptt). Mono 48kHz, ~32kbps.
// Streaming via stdin/stdout (voice note kecil → aman tanpa file sementara).
export async function toVoiceOgg(input: Buffer): Promise<Buffer> {
  if (!ffmpegPath) throw new Error("ffmpeg tidak tersedia");
  return new Promise((resolve, reject) => {
    const args = [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-c:a", "libopus",
      "-b:a", "32k",
      "-ar", "48000",
      "-ac", "1",
      "-f", "ogg",
      "pipe:1",
    ];
    const ff = spawn(ffmpegPath as string, args, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    let err = "";
    ff.stdout.on("data", (d: Buffer) => out.push(d));
    ff.stderr.on("data", (d: Buffer) => (err += d.toString()));
    ff.on("error", reject);
    ff.on("close", (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`ffmpeg gagal (${code}): ${err.slice(0, 200)}`));
    });
    ff.stdin.on("error", () => undefined); // abaikan EPIPE bila ffmpeg tutup awal
    ff.stdin.end(input);
  });
}
