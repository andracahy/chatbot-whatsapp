"use client";

import { useEffect, useState } from "react";
import type { ConversationView } from "@/lib/types";
import { convTitle, initials, avatarColor } from "./utils";

// Avatar percakapan: foto profil WA bila ada, jika tidak → ikon grup / inisial /
// ikon orang. Foto gagal dimuat → fallback otomatis.
export function ConvAvatar({
  c,
  size = "md",
}: {
  c: ConversationView;
  size?: "sm" | "md";
}) {
  const dim = size === "sm" ? "h-10 w-10" : "h-12 w-12";
  const icon = size === "sm" ? "h-5 w-5" : "h-6 w-6";
  const person = size === "sm" ? "h-6 w-6" : "h-7 w-7";
  const base = `flex ${dim} shrink-0 items-center justify-center rounded-full text-white`;

  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [c.avatarUrl]);

  if (c.avatarUrl && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={c.avatarUrl}
        alt={convTitle(c)}
        onError={() => setImgFailed(true)}
        className={`${dim} shrink-0 rounded-full object-cover`}
      />
    );
  }

  if (c.type === "GROUP") {
    return (
      <span className={`${base} bg-surface-3 text-muted`}>
        <svg viewBox="0 0 24 24" className={icon} fill="currentColor">
          <path d="M16 11c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
        </svg>
      </span>
    );
  }

  if (c.name) {
    return (
      <span className={`${base} ${avatarColor(c.name)} text-sm font-semibold`}>
        {initials(c.name)}
      </span>
    );
  }

  // Direct tanpa nama -> ikon orang generik (ala WhatsApp kontak tak tersimpan).
  return (
    <span className={`${base} bg-surface-3 text-muted`}>
      <svg viewBox="0 0 24 24" className={person} fill="currentColor">
        <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
      </svg>
    </span>
  );
}
