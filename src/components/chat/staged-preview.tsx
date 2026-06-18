"use client";

import { AudioNote } from "./message-bubble";
import { fmtDuration, fmtBytes } from "./utils";

export type StagedFile = {
  file: File;
  previewUrl: string | null;
  kind: "image" | "video" | "file" | "voice";
  seconds?: number; // durasi voice note
};

// Preview file yang dipilih sebelum dikirim (mode konfirmasi).
export function StagedPreview({
  staged,
  onCancel,
}: {
  staged: StagedFile;
  onCancel: () => void;
}) {
  const { file, previewUrl, kind, seconds } = staged;

  // Voice note: tampil sebagai pemutar (preview sebelum kirim).
  if (kind === "voice" && previewUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 p-2 pl-3">
        <span className="text-sm">🎙️</span>
        <span className="shrink-0 text-xs text-faint">
          {fmtDuration(seconds ?? 0)}
        </span>
        <div className="min-w-0 flex-1">
          <AudioNote url={previewUrl} mine={false} />
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Batalkan rekaman"
          className="shrink-0 rounded-lg px-2 py-1 text-muted transition hover:bg-surface-3 hover:text-ink"
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-2.5">
      {kind === "image" && previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={previewUrl}
          alt={file.name}
          className="h-14 w-14 shrink-0 rounded-lg object-cover"
        />
      ) : kind === "video" && previewUrl ? (
        <video
          src={previewUrl}
          className="h-14 w-14 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-2xl">
          📄
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{file.name}</p>
        <p className="text-xs text-faint">
          {kind === "image"
            ? "Foto"
            : kind === "video"
              ? "Video"
              : "Dokumen"}{" "}
          · {fmtBytes(file.size)}
        </p>
      </div>
      <button
        type="button"
        onClick={onCancel}
        aria-label="Batalkan lampiran"
        className="shrink-0 rounded-lg px-2 py-1 text-muted transition hover:bg-surface-3 hover:text-ink"
      >
        ✕
      </button>
    </div>
  );
}
