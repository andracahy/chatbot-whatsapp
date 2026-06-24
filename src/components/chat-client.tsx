"use client";

import {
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
import type { ReactionUpdatePayload } from "@/lib/realtime";
import { BotFilter } from "@/components/bot-filter";
import { ConversationList } from "@/components/chat/conversation-list";
import { MessageThread } from "@/components/chat/message-thread";
import CrmCallExportModal from "@/components/chat/crm-call-export-modal";
import type { StagedFile } from "@/components/chat/staged-preview";

// Batas lebar panel daftar percakapan (px), desktop.
const LIST_MIN = 240;
const LIST_MAX = 560;
const LIST_DEFAULT = 320;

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
  // Pesan yang sedang diedit (null = mode kirim biasa).
  const [editing, setEditing] = useState<MessageView | null>(null);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ConversationView[] | null>(null);
  // File yang sudah dipilih tapi BELUM dikirim (mode konfirmasi/compose).
  const [staged, setStaged] = useState<StagedFile | null>(null);
  // Modal Export-to-Call (CRM SmartJMP) — export pesan termuat percakapan ini.
  const [crmExportOpen, setCrmExportOpen] = useState(false);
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

  // Lebar panel daftar (resizable, desktop) — preferensi di localStorage.
  const containerRef = useRef<HTMLDivElement>(null);
  const widthRef = useRef(LIST_DEFAULT);
  const [listWidth, setListWidth] = useState(LIST_DEFAULT);
  useEffect(() => {
    const saved = Number(localStorage.getItem("chat-list-width"));
    if (saved >= LIST_MIN && saved <= LIST_MAX) {
      widthRef.current = saved;
      setListWidth(saved);
    }
  }, []);

  function startResize(e: React.MouseEvent) {
    e.preventDefault();
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    function onMove(ev: MouseEvent) {
      const left = containerRef.current?.getBoundingClientRect().left ?? 0;
      const w = Math.min(LIST_MAX, Math.max(LIST_MIN, ev.clientX - left));
      widthRef.current = w;
      setListWidth(w);
    }
    function onUp() {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      localStorage.setItem("chat-list-width", String(widthRef.current));
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function resetWidth() {
    widthRef.current = LIST_DEFAULT;
    setListWidth(LIST_DEFAULT);
    localStorage.setItem("chat-list-width", String(LIST_DEFAULT));
  }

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
    onMessageUpdate: (m) => {
      if (selectedRef.current && m.conversationId === selectedRef.current.id) {
        // Pertahankan reactions yang sudah ada (message:update = edit/revoke, bukan reaksi).
        setMessages((prev) =>
          prev.map((x) => (x.id === m.id ? { ...m, reactions: x.reactions } : x)),
        );
      }
    },
    onReactionUpdate: ({ messageId, senderJid, emoji }: ReactionUpdatePayload) => {
      setMessages((prev) =>
        prev.map((x) => {
          if (x.id !== messageId) return x;
          const filtered = x.reactions.filter((r) => r.senderJid !== senderJid);
          return {
            ...x,
            reactions: emoji ? [...filtered, { senderJid, emoji }] : filtered,
          };
        }),
      );
    },
  });

  // Scroll ke bawah saat pesan bertambah.
  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [messages]);

  // ESC: keluar bertahap — batal rekam → batal media → tutup percakapan.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (recording) cancelRecording();
      else if (editing) cancelEdit();
      else if (staged) cancelStaged();
      else if (selected) setSelected(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, editing, staged, selected]);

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
    setEditing(null);
    setText("");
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
    if (editing) return void onSaveEdit();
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

  // === Edit & hapus pesan ===
  function startEdit(m: MessageView) {
    cancelStaged();
    setEditing(m);
    setText(m.text ?? "");
  }

  function cancelEdit() {
    setEditing(null);
    setText("");
  }

  async function onSaveEdit() {
    if (!selected || !editing || !text.trim()) return;
    setSending(true);
    try {
      const res = await fetch(
        `/api/conversations/${selected.id}/messages/${editing.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text.trim() }),
        },
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Gagal mengedit");
      }
      // Tampilan nyata via event message:update.
      setEditing(null);
      setText("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengedit");
    } finally {
      setSending(false);
    }
  }

  async function deleteMessage(m: MessageView) {
    if (!selected) return;
    if (!confirm("Tarik pesan ini untuk semua orang?")) return;
    try {
      const res = await fetch(
        `/api/conversations/${selected.id}/messages/${m.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Gagal menarik pesan");
      }
      if (editing?.id === m.id) cancelEdit();
      // Tampilan nyata via event message:update.
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menarik pesan");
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

  // Reset konteks AI (non-destruktif): set memoryResetAt → AI lupa giliran lama,
  // transkrip tetap utuh. Endpoint: DELETE /memory.
  async function onResetMemory() {
    if (!selected) return;
    if (!confirm("Reset konteks AI untuk percakapan ini? Transkrip tetap utuh."))
      return;
    try {
      const res = await fetch(`/api/conversations/${selected.id}/memory`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal mereset konteks AI");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mereset konteks AI");
    }
  }

  // Hapus percakapan (destruktif): pesan ikut terhapus via cascade. Tutup thread
  // & buang dari daftar. Endpoint: DELETE /[id].
  async function onDeleteConversation() {
    if (!selected) return;
    if (!confirm("Hapus percakapan ini beserta semua pesannya? Tidak bisa dibatalkan."))
      return;
    const id = selected.id;
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus percakapan");
      setSelected(null);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setResults((prev) => (prev ? prev.filter((c) => c.id !== id) : prev));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menghapus percakapan");
    }
  }

  // Export transkrip ke CSV: endpoint ber-attachment, cukup picu unduhan via anchor.
  function onExport() {
    if (!selected) return;
    const a = document.createElement("a");
    a.href = `/api/conversations/${selected.id}/export`;
    a.download = `chat-${selected.id}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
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

      <div
        ref={containerRef}
        className="flex min-h-0 flex-1"
        style={{ ["--list-w" as string]: `${listWidth}px` }}
      >
        <ConversationList
          conversations={filtered}
          selected={selected}
          search={search}
          results={results}
          botFilter={botFilter}
          onSearch={setSearch}
          onOpen={openConversation}
          botName={botName}
        />

        {/* Pegangan resize daftar (desktop) — drag ubah lebar, klik-dua reset */}
        <div
          onMouseDown={startResize}
          onDoubleClick={resetWidth}
          title="Geser untuk ubah lebar (klik dua kali untuk reset)"
          className="hidden w-1 shrink-0 cursor-col-resize bg-line/40 transition-colors hover:bg-brand/50 md:block"
        />

        <MessageThread
          selected={selected}
          messages={messages}
          loadingMsgs={loadingMsgs}
          text={text}
          sending={sending}
          staged={staged}
          recording={recording}
          recSeconds={recSeconds}
          threadRef={threadRef}
          fileRef={fileRef}
          botName={botName}
          editing={editing}
          onBack={() => setSelected(null)}
          onPickFile={onPickFile}
          onCancelStaged={cancelStaged}
          onTextChange={setText}
          onSend={onSend}
          onToggleTakeover={onToggleTakeover}
          onBlock={onBlock}
          onUnblock={onUnblock}
          onExport={onExport}
          onExportCall={() => setCrmExportOpen(true)}
          onResetMemory={onResetMemory}
          onDeleteConversation={onDeleteConversation}
          onEditMessage={startEdit}
          onDeleteMessage={deleteMessage}
          onCancelEdit={cancelEdit}
          onStartRecording={startRecording}
          onStopRecording={stopRecording}
          onCancelRecording={cancelRecording}
        />
      </div>

      {crmExportOpen && selected && (
        <CrmCallExportModal
          conversationId={selected.id}
          customerName={selected.name ?? selected.phoneNumber ?? selected.remoteJid.split("@")[0]}
          messageIds={messages.filter((m) => !m.revoked).map((m) => m.id)}
          imageCount={messages.filter((m) => m.type === "IMAGE" && !m.revoked).length}
          onClose={() => setCrmExportOpen(false)}
          onSuccess={() => setCrmExportOpen(false)}
        />
      )}
    </div>
  );
}
