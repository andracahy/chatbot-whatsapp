"use client";

import { useRef, useState } from "react";
import type { MessageView } from "@/lib/types";
import { fmtTime, dayLabel, fmtDuration } from "./utils";

// Pemisah hari ala WhatsApp: chip terpusat melayang (sticky) di atas thread.
export function DaySeparator({ iso }: { iso: string }) {
  return (
    <div className="pointer-events-none sticky top-2 z-20 flex justify-center py-0.5">
      <span className="rounded-full bg-surface-3/95 px-3 py-1 text-[11px] font-medium text-ink shadow-md ring-1 ring-line-strong backdrop-blur">
        {dayLabel(iso)}
      </span>
    </div>
  );
}

export function MessageBubble({
  m,
  isGroup,
  onEdit,
  onDelete,
}: {
  m: MessageView;
  isGroup: boolean;
  onEdit?: (m: MessageView) => void;
  onDelete?: (m: MessageView) => void;
}) {
  const mine = m.fromMe;
  const canAct = mine && !m.revoked && (Boolean(onEdit) || Boolean(onDelete));
  // Sticker tanpa caption/quote → tampil tanpa "gelembung" (transparan), ala WA.
  const bare =
    !m.revoked && m.type === "STICKER" && !m.text && !m.quotedText && !m.quotedSender;
  return (
    <div className={`group flex items-center gap-1 ${mine ? "justify-end" : "justify-start"}`}>
      {canAct && (
        <MessageActions
          m={m}
          onEdit={m.type === "TEXT" ? onEdit : undefined}
          onDelete={onDelete}
        />
      )}
      {/* Bungkus bubble + reactions agar max-w berlaku untuk keduanya */}
      <div className={`flex flex-col gap-0.5 ${bare ? "max-w-[45%]" : "max-w-[75%]"} ${mine ? "items-end" : "items-start"}`}>
        <div
          className={
            bare
              ? ""
              : `w-full rounded-2xl px-3 py-2 text-sm ${
                  mine
                    ? "rounded-br-sm bg-chat-out text-white"
                    : "rounded-bl-sm border border-line bg-surface text-ink"
                }`
          }
        >
          {isGroup && !mine && m.senderName && (
            <p className="mb-0.5 text-xs font-medium text-brand">
              {m.senderName}
            </p>
          )}
          {m.revoked ? (
            <p className="italic opacity-70">🚫 pesan ditarik</p>
          ) : (
            <>
              {(m.quotedText || m.quotedSender) && (
                <QuotedPreview
                  sender={m.quotedSender}
                  text={m.quotedText}
                  mine={mine}
                />
              )}
              <MessageContent m={m} mine={mine} />
              {m.text && (
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
              )}
            </>
          )}
          <p
            className={`mt-1 text-right text-[10px] ${mine && !bare ? "text-white/60" : "text-faint"}`}
          >
            {m.editedAt && !m.revoked && <span className="mr-1">diedit ·</span>}
            {fmtTime(m.timestamp)}
          </p>
        </div>
        {m.reactions.length > 0 && <ReactionBadges reactions={m.reactions} mine={mine} />}
      </div>
    </div>
  );
}

// Agregasi emoji → hitung berapa orang bereaksi dengan emoji yang sama.
function ReactionBadges({
  reactions,
  mine,
}: {
  reactions: MessageView["reactions"];
  mine: boolean;
}) {
  const counts = new Map<string, number>();
  for (const r of reactions) {
    counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
  }
  return (
    <div className={`flex flex-wrap gap-1 ${mine ? "justify-end" : "justify-start"}`}>
      {[...counts.entries()].map(([emoji, count]) => (
        <span
          key={emoji}
          className="flex items-center gap-0.5 rounded-full border border-line bg-surface px-1.5 py-0.5 text-xs shadow-sm"
          title={`${count} reaksi`}
        >
          {emoji}
          {count > 1 && <span className="text-[10px] text-faint">{count}</span>}
        </span>
      ))}
    </div>
  );
}

// Menu aksi pesan keluar (Edit/Hapus) — muncul saat hover bubble. Pola dropdown
// solid (bg-surface + border + shadow) mengikuti BlockMenu.
function MessageActions({
  m,
  onEdit,
  onDelete,
}: {
  m: MessageView;
  onEdit?: (m: MessageView) => void;
  onDelete?: (m: MessageView) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative self-center">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Aksi pesan"
        className={`flex h-7 w-7 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink ${
          open ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
          <circle cx="12" cy="5" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="12" cy="19" r="1.6" />
        </svg>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-1 min-w-[130px] overflow-hidden rounded-lg border border-line bg-surface p-1 shadow-2xl">
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onEdit(m);
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-ink transition hover:bg-surface-2"
              >
                ✏️ Edit
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onDelete(m);
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-danger transition hover:bg-danger-soft"
              >
                🗑️ Hapus
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// Kutipan pesan yang dibalas (reply), ala WhatsApp: aksen kiri + sender + preview.
function QuotedPreview({
  sender,
  text,
  mine,
}: {
  sender: string | null;
  text: string | null;
  mine: boolean;
}) {
  return (
    <div
      className={`mb-1 overflow-hidden rounded-md border-l-[3px] py-1 pl-2 pr-2 ${
        mine
          ? "border-white/40 bg-black/20"
          : "border-brand bg-surface-2"
      }`}
    >
      {sender && (
        <p
          className={`truncate text-xs font-medium ${
            mine ? "text-white/85" : "text-brand"
          }`}
        >
          {sender}
        </p>
      )}
      <p className="truncate text-xs opacity-70">{text ?? "Pesan"}</p>
    </div>
  );
}

function MessageContent({ m, mine }: { m: MessageView; mine: boolean }) {
  if (m.type === "TEXT") return null;

  // Media belum diunduh (mis. dari riwayat) -> placeholder tipe yang rapi.
  if (!m.hasMedia) {
    const label =
      m.type === "STICKER"
        ? "🩷 Stiker"
        : m.type === "IMAGE"
        ? "🖼️ Foto"
        : m.type === "VIDEO"
          ? "🎬 Video"
          : m.type === "AUDIO"
            ? "🎙️ Pesan suara"
            : "📎 Dokumen";
    return (
      <div
        className={`mb-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
          mine ? "bg-black/10" : "bg-surface-2"
        }`}
      >
        <span>{label}</span>
        <span className="opacity-60">belum diunduh</span>
      </div>
    );
  }

  const url = `/api/media/${m.id}`;
  // Sticker WebP: tampil apa adanya (transparan, tak dipotong, ukuran kecil).
  if (m.type === "STICKER") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt="Stiker"
        className="mb-1 max-h-32 w-auto object-contain"
      />
    );
  }
  if (m.type === "IMAGE") {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={m.mediaName ?? "Foto"}
          className="mb-1 max-h-72 w-auto rounded-xl object-cover transition hover:brightness-90"
        />
      </a>
    );
  }
  if (m.type === "VIDEO") {
    return (
      <video src={url} controls className="mb-1 max-h-72 rounded-xl" />
    );
  }
  if (m.type === "AUDIO") {
    return <AudioNote url={url} mine={mine} />;
  }
  return <DocTile url={url} name={m.mediaName} mime={m.mediaMime} mine={mine} />;
}

// Tile dokumen ala WhatsApp: ikon + nama + meta, seluruh kartu klik = unduh.
function DocTile({
  url,
  name,
  mime,
  mine,
}: {
  url: string;
  name: string | null;
  mime: string | null;
  mine: boolean;
}) {
  const ext = (name?.split(".").pop() ?? "").toUpperCase().slice(0, 4);
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={`mb-1 flex items-center gap-3 rounded-xl p-2.5 transition ${
        mine ? "bg-black/10 hover:bg-black/20" : "bg-surface-2 hover:bg-surface-3"
      }`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${
          mine ? "bg-white/15 text-white" : "bg-brand-soft text-brand"
        }`}
      >
        {ext || "FILE"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          {name ?? "Dokumen"}
        </span>
        <span className="block truncate text-[11px] opacity-60">
          {mime ?? "Unduh"}
        </span>
      </span>
      <span className="shrink-0 opacity-70">⬇</span>
    </a>
  );
}

// Pemutar pesan suara custom (kontrol native default jelek di dark mode).
export function AudioNote({ url, mine }: { url: string; mine: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);

  const accent = mine ? "bg-white" : "bg-brand";
  const track = mine ? "bg-white/30" : "bg-surface-3";
  const pct = dur > 0 ? (cur / dur) * 100 : 0;

  function toggle() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || !dur) return;
    const rect = e.currentTarget.getBoundingClientRect();
    el.currentTime = ((e.clientX - rect.left) / rect.width) * dur;
  }

  return (
    <div className="mb-1 flex w-56 items-center gap-3 py-1">
      <audio
        ref={ref}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
        onEnded={() => setPlaying(false)}
        className="hidden"
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Jeda" : "Putar"}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm ${
          mine ? "bg-white/15 text-white" : "bg-brand-soft text-brand"
        }`}
      >
        {playing ? "❚❚" : "▶"}
      </button>
      <div className="min-w-0 flex-1">
        <div
          onClick={seek}
          className={`h-1.5 cursor-pointer rounded-full ${track}`}
        >
          <div
            className={`h-full rounded-full ${accent}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-1 text-[10px] tabular-nums opacity-70">
          {fmtDuration(cur)} / {fmtDuration(dur)}
        </div>
      </div>
    </div>
  );
}
