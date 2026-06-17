"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ROLE_LABELS,
  type BotView,
  type ConversationView,
  type MessageView,
} from "@/lib/types";
import { useSocket } from "@/hooks/use-socket";

function jidUser(remoteJid: string): string {
  return remoteJid.split("@")[0].split(":")[0];
}

function convTitle(c: ConversationView): string {
  if (c.name) return c.name;
  return c.type === "GROUP" ? "Grup" : `+${jidUser(c.remoteJid)}`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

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

  async function openConversation(c: ConversationView) {
    setSelected(c);
    setMessages([]);
    setLoadingMsgs(true);
    try {
      const res = await fetch(`/api/conversations/${c.id}/messages`);
      const data = (await res.json()) as { messages: MessageView[] };
      setMessages(data.messages);
    } finally {
      setLoadingMsgs(false);
    }
  }

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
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

  const filtered = useMemo(
    () => (botFilter ? conversations.filter((c) => c.botId === botFilter) : conversations),
    [conversations, botFilter],
  );

  return (
    <div className="flex h-screen flex-col bg-zinc-100">
      <header className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3">
        <div className="flex items-center gap-4">
          <Link href="/dashboard" className="text-sm text-zinc-500 hover:text-zinc-900">
            ← Dashboard
          </Link>
          <h1 className="text-lg font-semibold text-zinc-900">Percakapan</h1>
        </div>
        <select
          value={botFilter}
          onChange={(e) => setBotFilter(e.target.value)}
          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-900"
        >
          <option value="">Semua bot</option>
          {bots.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({ROLE_LABELS[b.role]})
            </option>
          ))}
        </select>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Daftar percakapan */}
        <aside className="w-80 shrink-0 overflow-y-auto border-r border-zinc-200 bg-white">
          {filtered.length === 0 ? (
            <p className="p-4 text-sm text-zinc-400">Belum ada percakapan.</p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                onClick={() => openConversation(c)}
                className={`flex w-full flex-col gap-0.5 border-b border-zinc-100 px-4 py-3 text-left hover:bg-zinc-50 ${
                  selected?.id === c.id ? "bg-emerald-50" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-zinc-900">
                    {convTitle(c)}
                  </span>
                  <span className="shrink-0 text-xs text-zinc-400">
                    {fmtTime(c.lastMessageAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-zinc-500">
                    {c.lastMessageText ?? ""}
                  </span>
                  {c.type === "GROUP" && (
                    <span className="shrink-0 rounded bg-zinc-100 px-1.5 text-[10px] text-zinc-500">
                      grup
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-zinc-400">{botName(c.botId)}</span>
              </button>
            ))
          )}
        </aside>

        {/* Thread */}
        <section className="flex min-w-0 flex-1 flex-col">
          {selected ? (
            <>
              <div className="border-b border-zinc-200 bg-white px-4 py-3">
                <p className="font-semibold text-zinc-900">{convTitle(selected)}</p>
                <p className="text-xs text-zinc-500">
                  via {botName(selected.botId)} · {jidUser(selected.remoteJid)}
                </p>
              </div>

              <div ref={threadRef} className="flex-1 space-y-2 overflow-y-auto p-4">
                {loadingMsgs ? (
                  <p className="text-center text-sm text-zinc-400">Memuat...</p>
                ) : (
                  messages.map((m) => <MessageBubble key={m.id} m={m} isGroup={selected.type === "GROUP"} />)
                )}
              </div>

              <form
                onSubmit={onSend}
                className="flex gap-2 border-t border-zinc-200 bg-white p-3"
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Ketik balasan..."
                  className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  Kirim
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
              Pilih percakapan untuk melihat pesan.
            </div>
          )}
        </section>
      </div>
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
            ? "bg-emerald-600 text-white"
            : "bg-white text-zinc-900 shadow-sm"
        }`}
      >
        {isGroup && !mine && m.senderName && (
          <p className="mb-0.5 text-xs font-medium text-emerald-700">
            {m.senderName}
          </p>
        )}
        <MessageContent m={m} />
        {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
        <p className={`mt-1 text-right text-[10px] ${mine ? "text-emerald-100" : "text-zinc-400"}`}>
          {fmtTime(m.timestamp)}
        </p>
      </div>
    </div>
  );
}

function MessageContent({ m }: { m: MessageView }) {
  if (m.type === "TEXT") return null;

  // Media belum diunduh (mis. dari riwayat) -> tampilkan label tipe.
  if (!m.hasMedia) {
    return (
      <p className="mb-1 italic opacity-80">[{m.type.toLowerCase()}]</p>
    );
  }

  const url = `/api/media/${m.id}`;
  if (m.type === "IMAGE" || m.type === "STICKER") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="media" className="mb-1 max-h-64 rounded-lg" />;
  }
  if (m.type === "VIDEO") {
    return <video src={url} controls className="mb-1 max-h-64 rounded-lg" />;
  }
  if (m.type === "AUDIO") {
    return <audio src={url} controls className="mb-1 w-56" />;
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="mb-1 block underline">
      📎 {m.mediaName ?? "Unduh dokumen"}
    </a>
  );
}
