"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type BotView,
  type ConversationView,
  type MessageView,
} from "@/lib/types";
import { useSocket } from "@/hooks/use-socket";
import { BotFilter } from "@/components/bot-filter";
import { BlockMenu } from "@/components/block-menu";

function jidUser(remoteJid: string): string {
  return remoteJid.split("@")[0].split(":")[0];
}

// Nomor untuk display: PN hasil resolve dari LID bila ada, jika tidak fallback
// ke bagian user dari JID (DIRECT non-LID, itu memang nomornya).
function convNumber(c: ConversationView): string {
  return c.phoneNumber ?? jidUser(c.remoteJid);
}

function convTitle(c: ConversationView): string {
  if (c.name) return c.name;
  return c.type === "GROUP" ? "Grup" : `+${convNumber(c)}`;
}

// Nama pendek untuk preview grup: maks 2 kata pertama (nama depan), buang "+".
function shortName(name: string): string {
  const parts = name.replace(/^\+/, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return name;
  return parts.slice(0, 2).join(" ");
}

// Preview pesan terakhir: untuk grup, prefix "Nama: " (ala WhatsApp).
function convPreview(c: ConversationView): string {
  const body = c.lastMessageText || "Media";
  if (c.type === "GROUP" && c.lastMessageSender) {
    return `${shortName(c.lastMessageSender)}: ${body}`;
  }
  return body;
}

function initials(title: string): string {
  const parts = title
    .replace(/^\+/, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Palet warna avatar (selaras tema gelap). Dipilih deterministik dari nama.
const AVATAR_BG = [
  "bg-[#2a6f97]",
  "bg-[#1d7874]",
  "bg-[#6a4c93]",
  "bg-[#a4596b]",
  "bg-[#b5803a]",
  "bg-[#3a7d44]",
  "bg-[#5a6acf]",
  "bg-[#9c6644]",
];
function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_BG[Math.abs(h) % AVATAR_BG.length];
}

function fmtTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Kunci hari lokal (YYYY-MM-DD) untuk deteksi pergantian hari antar pesan.
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Label pemisah hari ala WhatsApp: "Hari ini" / "Kemarin" / "Senin, 23 Juni 2026".
function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return "Hari ini";
  if (dayKey(d) === dayKey(yesterday)) return "Kemarin";
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

type StagedFile = {
  file: File;
  previewUrl: string | null;
  kind: "image" | "video" | "file" | "voice";
  seconds?: number; // durasi voice note
};

export default function ChatClient({
  bots,
  initialConversations,
}: {
  bots: BotView[];
  initialConversations: ConversationView[];
}) {
  const [conversations, setConversations] =
    useState<ConversationView[]>(initialConversations);
  const [botFilter, setBotFilter] = useState<string>("");
  const [selected, setSelected] = useState<ConversationView | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ConversationView[] | null>(null);
  // File yang sudah dipilih tapi BELUM dikirim (mode konfirmasi/compose).
  const [staged, setStaged] = useState<StagedFile | null>(null);
  // Perekaman voice note.
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const recChunks = useRef<Blob[]>([]);
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<ConversationView | null>(null);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const botName = useCallback(
    (botId: string) => bots.find((b) => b.id === botId)?.name ?? "?",
    [bots],
  );

  // Realtime: percakapan baru/terupdate & pesan masuk.
  useSocket({
    onConversation: (c) =>
      setConversations((prev) => {
        const rest = prev.filter((x) => x.id !== c.id);
        return [c, ...rest].sort((a, b) =>
          (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""),
        );
      }),
    onMessage: (m) => {
      if (selectedRef.current && m.conversationId === selectedRef.current.id) {
        setMessages((prev) =>
          prev.some((x) => x.id === m.id) ? prev : [...prev, m],
        );
      }
    },
  });

  // Scroll ke bawah saat pesan bertambah.
  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [messages]);

  // Debounce pencarian percakapan.
  useEffect(() => {
    if (search.trim().length < 2) {
      setResults(null);
      return;
    }
    const t = setTimeout(() => {
      const url = `/api/conversations/search?q=${encodeURIComponent(search.trim())}`;
      fetch(url)
        .then((r) => r.json())
        .then((d) => setResults(d.conversations ?? []))
        .catch(() => setResults([]));
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const openConversation = useCallback(async (c: ConversationView) => {
    setSelected(c);
    setMessages([]);
    setLoadingMsgs(true);
    // Reset unread (optimistic) + mark-read di server.
    if (c.unreadCount > 0) {
      setConversations((prev) =>
        prev.map((x) => (x.id === c.id ? { ...x, unreadCount: 0 } : x)),
      );
      void fetch(`/api/conversations/${c.id}/read`, { method: "PUT" });
    }
    try {
      const res = await fetch(`/api/conversations/${c.id}/messages`);
      const data = (await res.json()) as { messages: MessageView[] };
      setMessages(data.messages);
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  // Auto-open dari dashboard (?c=<conversationId>): buka percakapan yang ditunjuk.
  // Pakai dari list awal bila ada; jika tidak, ambil satuannya. Sekali saja saat mount.
  const didAutoOpen = useRef(false);
  useEffect(() => {
    if (didAutoOpen.current) return;
    const cid = new URLSearchParams(window.location.search).get("c");
    if (!cid) return;
    didAutoOpen.current = true;
    const found = conversations.find((x) => x.id === cid);
    if (found) {
      void openConversation(found);
      return;
    }
    fetch(`/api/conversations/${cid}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { conversation?: ConversationView } | null) => {
        if (!d?.conversation) return;
        const conv = d.conversation;
        setConversations((prev) =>
          prev.some((x) => x.id === conv.id) ? prev : [conv, ...prev],
        );
        void openConversation(conv);
      })
      .catch(() => undefined);
  }, [conversations, openConversation]);

  // Pilih file -> JANGAN langsung kirim. Stage dulu untuk konfirmasi + caption.
  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // reset agar file sama bisa dipilih lagi
    if (!file) return;
    const kind = file.type.startsWith("image/")
      ? "image"
      : file.type.startsWith("video/")
        ? "video"
        : "file";
    const previewUrl =
      kind === "image" || kind === "video" ? URL.createObjectURL(file) : null;
    setStaged((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl, kind };
    });
  }

  function cancelStaged() {
    setStaged((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }

  // Bersihkan object URL saat unmount.
  useEffect(
    () => () => {
      if (staged?.previewUrl) URL.revokeObjectURL(staged.previewUrl);
    },
    [staged],
  );

  // Stop perekaman & mic bila komponen unmount saat masih merekam.
  useEffect(
    () => () => {
      if (recTimer.current) clearInterval(recTimer.current);
      const rec = recRef.current;
      if (rec && rec.state !== "inactive") {
        rec.onstop = null;
        try {
          rec.stop();
        } catch {
          // sudah berhenti
        }
        rec.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );

  // === Voice note ===
  function stopRecTimer() {
    if (recTimer.current) clearInterval(recTimer.current);
    recTimer.current = null;
  }

  async function startRecording() {
    if (recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
          ? "audio/ogg;codecs=opus"
          : "";
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recChunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recChunks.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        stopRecTimer();
        const type = rec.mimeType || "audio/webm";
        const blob = new Blob(recChunks.current, { type });
        if (blob.size > 0) {
          const ext = type.includes("ogg") ? "ogg" : "webm";
          const file = new File([blob], `voice-note.${ext}`, { type });
          const previewUrl = URL.createObjectURL(blob);
          // Pakai nilai detik terbaru lewat functional update.
          setRecSeconds((s) => {
            setStaged((prev) => {
              if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
              return { file, previewUrl, kind: "voice", seconds: s };
            });
            return s;
          });
        }
        setRecording(false);
      };
      recRef.current = rec;
      setRecSeconds(0);
      rec.start();
      setRecording(true);
      recTimer.current = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      alert("Tidak bisa mengakses mikrofon. Izinkan akses mic di browser.");
    }
  }

  function stopRecording() {
    recRef.current?.stop(); // → onstop menstage hasil
  }

  function cancelRecording() {
    const rec = recRef.current;
    if (rec) {
      rec.onstop = null;
      try {
        rec.stop();
      } catch {
        // sudah berhenti
      }
      rec.stream.getTracks().forEach((t) => t.stop());
    }
    stopRecTimer();
    recChunks.current = [];
    setRecording(false);
    setRecSeconds(0);
  }

  async function onSendStaged() {
    if (!selected || !staged) return;
    const fd = new FormData();
    fd.append("file", staged.file);
    if (text.trim()) fd.append("caption", text.trim());
    if (staged.kind === "voice") {
      fd.append("ptt", "1");
      if (staged.seconds) fd.append("seconds", String(staged.seconds));
    }
    setSending(true);
    try {
      const res = await fetch(`/api/conversations/${selected.id}/send-media`, {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Gagal kirim media");
      }
      setText("");
      cancelStaged();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal kirim media");
    } finally {
      setSending(false);
    }
  }

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
    if (staged) return void onSendStaged();
    if (!selected || !text.trim()) return;
    setSending(true);
    try {
      const res = await fetch(`/api/conversations/${selected.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim() }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Gagal mengirim");
      }
      setText("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengirim");
    } finally {
      setSending(false);
    }
  }

  async function onToggleTakeover() {
    if (!selected) return;
    const next = !selected.takenOver;
    try {
      const res = await fetch(`/api/conversations/${selected.id}/takeover`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ takenOver: next }),
      });
      if (!res.ok) throw new Error("Gagal mengubah status");
      setSelected((prev) => (prev ? { ...prev, takenOver: next } : prev));
      setConversations((prev) =>
        prev.map((c) => (c.id === selected.id ? { ...c, takenOver: next } : c)),
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengubah status");
    }
  }

  async function applyBlock(
    init: RequestInit,
    fallback: { blocked: boolean; blockScope: "GLOBAL" | "PER_BOT" | null },
  ) {
    if (!selected) return;
    try {
      const res = await fetch(
        `/api/conversations/${selected.id}/blacklist`,
        init,
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Gagal mengubah blokir");
      }
      const d = await res.json().catch(() => ({}));
      const blocked = typeof d.blocked === "boolean" ? d.blocked : fallback.blocked;
      const blockScope = (d.scope ?? fallback.blockScope) as
        | "GLOBAL"
        | "PER_BOT"
        | null;
      const patch = { blocked, blockScope };
      setSelected((prev) => (prev ? { ...prev, ...patch } : prev));
      setConversations((prev) =>
        prev.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)),
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengubah blokir");
    }
  }

  function onBlock(scope: "GLOBAL" | "PER_BOT") {
    void applyBlock(
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      },
      { blocked: true, blockScope: scope },
    );
  }

  function onUnblock() {
    void applyBlock({ method: "DELETE" }, { blocked: false, blockScope: null });
  }

  const filtered = useMemo(
    () => (botFilter ? conversations.filter((c) => c.botId === botFilter) : conversations),
    [conversations, botFilter],
  );

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-line bg-bg-soft/60 px-4 py-3 sm:px-6">
        <h1 className="text-lg font-semibold tracking-tight text-ink">
          Percakapan
        </h1>
        <BotFilter bots={bots} value={botFilter} onChange={setBotFilter} />
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Daftar percakapan */}
        <aside
          className={`w-full shrink-0 overflow-y-auto border-r border-line bg-bg-soft/40 md:w-80 ${
            selected ? "hidden md:block" : "block"
          }`}
        >
          <div className="sticky top-0 z-10 border-b border-line/70 bg-bg-soft/85 p-2.5 backdrop-blur">
            <div className="relative">
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4-4" strokeLinecap="round" />
              </svg>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / nomor / pesan…"
                className="input rounded-full py-2 pl-9"
              />
            </div>
          </div>
          {(results ?? filtered).length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
              <svg
                viewBox="0 0 24 24"
                className="h-9 w-9 text-faint/60"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path
                  d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <p className="text-sm text-faint">
                {results ? "Tidak ada hasil." : "Belum ada percakapan."}
              </p>
            </div>
          ) : (
            <div className="space-y-0.5 p-2">
              {(results ?? filtered).map((c) => {
                const active = selected?.id === c.id;
                const unread = c.unreadCount > 0;
                return (
                  <button
                    key={c.id}
                    onClick={() => openConversation(c)}
                    className={`group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors ${
                      active
                        ? "bg-surface-2"
                        : "hover:bg-surface-2/50 active:bg-surface-2/70"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 h-7 w-1 -translate-y-1/2 rounded-r-full bg-brand" />
                    )}
                    <ConvAvatar c={c} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`truncate ${
                            unread
                              ? "font-semibold text-ink"
                              : "font-medium text-ink/90"
                          }`}
                        >
                          {convTitle(c)}
                        </span>
                        <span
                          className={`shrink-0 text-[11px] tabular-nums ${
                            unread ? "font-medium text-brand" : "text-faint"
                          }`}
                        >
                          {fmtTime(c.lastMessageAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[13px] ${
                            unread ? "text-ink/80" : "text-muted"
                          }`}
                        >
                          {convPreview(c)}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {!botFilter && (
                            <span className="hidden rounded-full bg-surface-3/70 px-1.5 py-0.5 text-[9px] font-medium text-faint sm:inline">
                              {botName(c.botId)}
                            </span>
                          )}
                          {unread && (
                            <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-brand-ink">
                              {c.unreadCount > 99 ? "99+" : c.unreadCount}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Thread */}
        <section
          className={`min-h-0 min-w-0 flex-1 flex-col ${selected ? "flex" : "hidden md:flex"}`}
        >
          {selected ? (
            <>
              <div className="flex items-center gap-3 border-b border-line bg-bg-soft/70 px-3 py-2.5 backdrop-blur sm:px-4">
                <button
                  onClick={() => setSelected(null)}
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
              </div>

              <div
                ref={threadRef}
                className="chat-canvas flex-1 space-y-2 overflow-y-auto p-4"
              >
                {loadingMsgs ? (
                  <p className="text-center text-sm text-faint">Memuat...</p>
                ) : (
                  messages.map((m, i) => {
                    const prev = messages[i - 1];
                    const showDay =
                      !prev ||
                      dayKey(new Date(prev.timestamp)) !==
                        dayKey(new Date(m.timestamp));
                    return (
                      <Fragment key={m.id}>
                        {showDay && <DaySeparator iso={m.timestamp} />}
                        <MessageBubble
                          m={m}
                          isGroup={selected.type === "GROUP"}
                        />
                      </Fragment>
                    );
                  })
                )}
              </div>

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
                  <StagedPreview staged={staged} onCancel={cancelStaged} />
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
                      onClick={cancelRecording}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="btn-primary px-4 py-1.5 text-xs"
                    >
                      Selesai
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={sending}
                      title="Lampirkan foto / video / dokumen"
                      className="shrink-0 rounded-xl border border-line px-3 py-2 text-base text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
                    >
                      📎
                    </button>
                    <input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder={
                        staged ? "Tambah keterangan…" : "Ketik balasan..."
                      }
                      className="input flex-1"
                    />
                    {!staged && !text.trim() ? (
                      <button
                        type="button"
                        onClick={startRecording}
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
      </div>
    </div>
  );
}

// Avatar percakapan: foto profil WA bila ada, jika tidak → ikon grup / inisial /
// ikon orang. Foto gagal dimuat → fallback otomatis.
function ConvAvatar({ c, size = "md" }: { c: ConversationView; size?: "sm" | "md" }) {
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

// Pemisah hari ala WhatsApp: chip terpusat melayang (sticky) di atas thread.
function DaySeparator({ iso }: { iso: string }) {
  return (
    <div className="pointer-events-none sticky top-2 z-20 flex justify-center py-0.5">
      <span className="rounded-full bg-surface-3/95 px-3 py-1 text-[11px] font-medium text-ink shadow-md ring-1 ring-line-strong backdrop-blur">
        {dayLabel(iso)}
      </span>
    </div>
  );
}

function MessageBubble({ m, isGroup }: { m: MessageView; isGroup: boolean }) {
  const mine = m.fromMe;
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
          mine
            ? "rounded-br-sm bg-brand text-brand-ink"
            : "rounded-bl-sm border border-line bg-surface text-ink"
        }`}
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
          className={`mt-1 text-right text-[10px] ${mine ? "text-brand-ink/60" : "text-faint"}`}
        >
          {m.editedAt && !m.revoked && <span className="mr-1">diedit ·</span>}
          {fmtTime(m.timestamp)}
        </p>
      </div>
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
          ? "border-brand-ink/50 bg-black/10"
          : "border-brand bg-surface-2"
      }`}
    >
      {sender && (
        <p
          className={`truncate text-xs font-medium ${
            mine ? "text-brand-ink/80" : "text-brand"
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
      m.type === "IMAGE" || m.type === "STICKER"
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
  if (m.type === "IMAGE" || m.type === "STICKER") {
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
          mine ? "bg-brand-ink/15 text-brand-ink" : "bg-brand-soft text-brand"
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
function AudioNote({ url, mine }: { url: string; mine: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);

  const accent = mine ? "bg-brand-ink" : "bg-brand";
  const track = mine ? "bg-brand-ink/25" : "bg-surface-3";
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
          mine ? "bg-brand-ink/15 text-brand-ink" : "bg-brand-soft text-brand"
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

// Preview file yang dipilih sebelum dikirim (mode konfirmasi).
function StagedPreview({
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
