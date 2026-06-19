"use client";

import { type RefObject } from "react";
import type { ConversationView, MessageView } from "@/lib/types";
import { BlockMenu } from "@/components/block-menu";
import { ConvAvatar } from "./conv-avatar";
import { DaySeparator, MessageBubble } from "./message-bubble";
import { StagedPreview, type StagedFile } from "./staged-preview";
import { convTitle, convNumber, dayKey, fmtDuration } from "./utils";

// Kelompokkan pesan berurutan per hari (untuk separator sticky non-overlap).
function groupByDay(messages: MessageView[]) {
  const groups: { key: string; iso: string; items: MessageView[] }[] = [];
  for (const m of messages) {
    const key = dayKey(new Date(m.timestamp));
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(m);
    else groups.push({ key, iso: m.timestamp, items: [m] });
  }
  return groups;
}

type Props = {
  selected: ConversationView | null;
  messages: MessageView[];
  loadingMsgs: boolean;
  text: string;
  sending: boolean;
  staged: StagedFile | null;
  recording: boolean;
  recSeconds: number;
  threadRef: RefObject<HTMLDivElement | null>;
  fileRef: RefObject<HTMLInputElement | null>;
  botName: (botId: string) => string;
  editing: MessageView | null;
  onBack: () => void;
  onPickFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCancelStaged: () => void;
  onTextChange: (value: string) => void;
  onSend: (e: React.FormEvent) => void;
  onToggleTakeover: () => void;
  onBlock: (scope: "GLOBAL" | "PER_BOT") => void;
  onUnblock: () => void;
  onExport: () => void;
  onExportCall: () => void;
  onEditMessage: (m: MessageView) => void;
  onDeleteMessage: (m: MessageView) => void;
  onCancelEdit: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onCancelRecording: () => void;
};

export function MessageThread({
  selected,
  messages,
  loadingMsgs,
  text,
  sending,
  staged,
  recording,
  recSeconds,
  threadRef,
  fileRef,
  botName,
  editing,
  onBack,
  onPickFile,
  onCancelStaged,
  onTextChange,
  onSend,
  onToggleTakeover,
  onBlock,
  onUnblock,
  onExport,
  onExportCall,
  onEditMessage,
  onDeleteMessage,
  onCancelEdit,
  onStartRecording,
  onStopRecording,
  onCancelRecording,
}: Props) {
  return (
    <section
      className={`min-h-0 min-w-0 flex-1 flex-col ${selected ? "flex" : "hidden md:flex"}`}
    >
      {selected ? (
        <>
          {/* Header thread */}
          <div className="flex items-center gap-3 border-b border-line bg-bg-soft/70 px-3 py-2.5 backdrop-blur sm:px-4">
            <button
              onClick={onBack}
              className="-ml-1 shrink-0 rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink md:hidden"
              aria-label="Kembali"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M15 18l-6-6 6-6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <ConvAvatar c={selected} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold leading-tight text-ink">
                {convTitle(selected)}
              </p>
              <p className="truncate text-xs leading-tight text-faint">
                <span className="text-muted">{botName(selected.botId)}</span>
                <span className="mx-1 opacity-50">·</span>
                {convNumber(selected)}
              </p>
            </div>
            {selected.type === "DIRECT" && (
              <BlockMenu
                blocked={selected.blocked}
                scope={selected.blockScope}
                onBlock={onBlock}
                onUnblock={onUnblock}
              />
            )}
            <button
              onClick={onToggleTakeover}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selected.takenOver
                  ? "bg-warn-soft text-warn hover:brightness-125"
                  : "border border-line-strong text-muted hover:bg-surface-2 hover:text-ink"
              }`}
              title="Jeda balasan AI untuk chat ini saat ditangani manual"
            >
              {selected.takenOver && (
                <span className="h-1.5 w-1.5 rounded-full bg-warn" />
              )}
              {selected.takenOver ? "Take over aktif" : "Take over"}
            </button>
            <button
              onClick={onExport}
              className="shrink-0 rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
              aria-label="Export chat ke CSV"
              title="Export chat (CSV)"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              onClick={onExportCall}
              className="shrink-0 rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
              aria-label="Export ke CRM Call"
              title="Export ke CRM Call (SmartJMP)"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 3h6v6M20 3l-8 8" />
                <path d="M20 15.5v3a2 2 0 0 1-2.2 2 18 18 0 0 1-7.8-2.8 17.5 17.5 0 0 1-5.4-5.4A18 18 0 0 1 1.8 2.5 2 2 0 0 1 3.8 3h2.7a2 2 0 0 1 2 1.7c.1.9.3 1.7.6 2.5a2 2 0 0 1-.5 2L7.3 12a14 14 0 0 0 4.7 4.7l.8-1.3a2 2 0 0 1 2-.5c.8.3 1.6.5 2.5.6a2 2 0 0 1 1.7 2Z" />
              </svg>
            </button>
            <button
              onClick={onBack}
              className="hidden shrink-0 rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink md:flex"
              aria-label="Tutup percakapan"
              title="Tutup (Esc)"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M18 6L6 18M6 6l12 12"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>

          {/* Daftar pesan */}
          <div
            ref={threadRef}
            className="chat-canvas flex-1 space-y-2 overflow-y-auto p-4"
          >
            {loadingMsgs ? (
              <p className="text-center text-sm text-faint">Memuat...</p>
            ) : (
              groupByDay(messages).map((g) => (
                // Wrapper per-hari = containing block bagi separator sticky,
                // agar chip hari ikut tergulir keluar (tak saling timpa).
                <div key={g.key} className="space-y-2">
                  <DaySeparator iso={g.iso} />
                  {g.items.map((m) => (
                    <MessageBubble
                      key={m.id}
                      m={m}
                      isGroup={selected.type === "GROUP"}
                      onEdit={onEditMessage}
                      onDelete={onDeleteMessage}
                    />
                  ))}
                </div>
              ))
            )}
          </div>

          {/* Form compose */}
          <form
            onSubmit={onSend}
            className="flex flex-col gap-2 border-t border-line bg-bg-soft/60 p-3"
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/*,application/pdf"
              onChange={onPickFile}
              className="hidden"
            />
            {staged && (
              <StagedPreview staged={staged} onCancel={onCancelStaged} />
            )}
            {editing && (
              <div className="flex items-center gap-2 rounded-xl border-l-[3px] border-brand bg-surface-2 px-3 py-2">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-brand" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-brand">Mengedit pesan</p>
                  <p className="truncate text-xs text-muted">{editing.text}</p>
                </div>
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-surface-3 hover:text-ink"
                >
                  Batal
                </button>
              </div>
            )}
            {recording ? (
              <div className="flex items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft px-3 py-2">
                <span className="flex items-center gap-2 text-sm text-danger">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />
                  Merekam… {fmtDuration(recSeconds)}
                </span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={onCancelRecording}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={onStopRecording}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  Selesai
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                {!editing && (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={sending}
                    title="Lampirkan foto / video / dokumen"
                    className="shrink-0 rounded-xl border border-line px-3 py-2 text-base text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
                  >
                    📎
                  </button>
                )}
                <input
                  value={text}
                  onChange={(e) => onTextChange(e.target.value)}
                  placeholder={
                    editing
                      ? "Edit pesan…"
                      : staged
                        ? "Tambah keterangan…"
                        : "Ketik balasan..."
                  }
                  className="input flex-1"
                  autoFocus={Boolean(editing)}
                />
                {editing ? (
                  <button type="submit" disabled={sending} className="btn-primary">
                    {sending ? "Menyimpan…" : "Simpan"}
                  </button>
                ) : !staged && !text.trim() ? (
                  <button
                    type="button"
                    onClick={onStartRecording}
                    disabled={sending}
                    title="Rekam pesan suara"
                    aria-label="Rekam pesan suara"
                    className="shrink-0 rounded-xl border border-line px-3 py-2 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="currentColor"
                    >
                      <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3z" />
                      <path d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V21a1 1 0 1 0 2 0v-3.08A7 7 0 0 0 19 11z" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={sending}
                    className="btn-primary"
                  >
                    {sending ? "Mengirim…" : "Kirim"}
                  </button>
                )}
              </div>
            )}
          </form>
        </>
      ) : (
        <div className="flex flex-1 items-center justify-center bg-bg text-sm text-faint">
          Pilih percakapan untuk melihat pesan.
        </div>
      )}
    </section>
  );
}
