"use client";

import type { BotView, ConversationView } from "@/lib/types";
import { BotFilter } from "@/components/bot-filter";
import { ConvAvatar } from "./conv-avatar";
import { convTitle, convPreview, fmtTime } from "./utils";

type Props = {
  conversations: ConversationView[];
  selected: ConversationView | null;
  search: string;
  results: ConversationView[] | null;
  bots: BotView[];
  botFilter: string;
  onBotFilterChange: (botId: string) => void;
  onSearch: (value: string) => void;
  onOpen: (c: ConversationView) => void;
  botName: (botId: string) => string;
};

export function ConversationList({
  conversations,
  selected,
  search,
  results,
  bots,
  botFilter,
  onBotFilterChange,
  onSearch,
  onOpen,
  botName,
}: Props) {
  const list = results ?? conversations;

  return (
    <aside
      className={`w-full shrink-0 overflow-y-auto border-r border-line bg-bg-soft/40 md:w-[var(--list-w,20rem)] ${
        selected ? "hidden md:block" : "block"
      }`}
    >
      <div className="sticky top-0 z-10 space-y-2 border-b border-line/70 bg-bg-soft/85 p-2.5 backdrop-blur">
        <BotFilter bots={bots} value={botFilter} onChange={onBotFilterChange} />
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
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Cari nama / nomor / pesan…"
            className="input rounded-full py-2 pl-9"
          />
        </div>
      </div>

      {list.length === 0 ? (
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
          {list.map((c) => {
            const active = selected?.id === c.id;
            const unread = c.unreadCount > 0;
            return (
              <button
                key={c.id}
                onClick={() => onOpen(c)}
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
  );
}
