"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export interface DashboardShellProps {
  isAdmin: boolean;
  /** Operator: true = boleh semua halaman. Admin abaikan. */
  allPagesAccess?: boolean;
  /** Operator: halaman yang boleh diakses (dipakai saat allPagesAccess=false). */
  allowedPages?: string[];
  user: { username: string; displayName: string | null; role?: string };
  children: React.ReactNode;
}

type IconName =
  | "dashboard"
  | "bots"
  | "chat"
  | "performance"
  | "accounts"
  | "settings"
  | "export-call";

type NavGroup = "MONITORING" | "OPERASI" | "SISTEM";

const LINKS = [
  { key: "dashboard", href: "/dashboard", label: "Dashboard", admin: false, group: "MONITORING" },
  { key: "performance", href: "/dashboard/performance", label: "Performa", admin: false, group: "MONITORING" },
  { key: "bots", href: "/dashboard/bots", label: "Bot", admin: false, group: "OPERASI" },
  { key: "chat", href: "/dashboard/chat", label: "Percakapan", admin: false, group: "OPERASI" },
  { key: "export-call", href: "/dashboard/export-call", label: "Export Call", admin: false, group: "OPERASI" },
  { key: "accounts", href: "/dashboard/accounts", label: "Akun", admin: true, group: "SISTEM" },
  { key: "settings", href: "/dashboard/settings", label: "Pengaturan", admin: true, group: "SISTEM" },
] as const;

const GROUP_ORDER: NavGroup[] = ["MONITORING", "OPERASI", "SISTEM"];

function Icon({ name }: { name: IconName }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (name) {
    case "dashboard":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case "bots":
      return (
        <svg {...common}>
          <rect x="4" y="7" width="16" height="12" rx="2.5" />
          <path d="M12 7V4M9 12h.01M15 12h.01M9 16h6" />
        </svg>
      );
    case "chat":
      return (
        <svg {...common}>
          <path d="M21 11.5a8.4 8.4 0 0 1-12.1 7.5L3 21l2-5.9A8.4 8.4 0 1 1 21 11.5Z" />
        </svg>
      );
    case "performance":
      return (
        <svg {...common}>
          <path d="M4 19V5M4 19h16M8 16v-5M12 16V8M16 16v-3" />
        </svg>
      );
    case "accounts":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 8.5a3 3 0 0 1 0 5M18 19a5 5 0 0 0-3-4.6" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 13.5a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.1a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-2.9-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.1-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V4a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 2.9 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1H20a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
      );
    case "export-call":
      return (
        <svg {...common}>
          <path d="M14 4h6v6M20 4l-7 7" />
          <path d="M21 15.5v3a2 2 0 0 1-2.2 2 19 19 0 0 1-8.3-3 18.5 18.5 0 0 1-5.7-5.7 19 19 0 0 1-3-8.4A2 2 0 0 1 3.8 3h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L8 10.4a15 15 0 0 0 5.6 5.6l1-1a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2Z" />
        </svg>
      );
  }
}

function canSee(
  link: (typeof LINKS)[number],
  isAdmin: boolean,
  allPagesAccess?: boolean,
  allowedPages?: string[],
): boolean {
  if (link.admin) return isAdmin;
  if (isAdmin) return true;
  if (allPagesAccess) return true;
  return (allowedPages ?? []).includes(link.key);
}

function activeKey(pathname: string): string {
  if (pathname === "/dashboard") return "dashboard";
  if (pathname.startsWith("/dashboard/bots")) return "bots";
  if (pathname.startsWith("/dashboard/chat")) return "chat";
  if (pathname.startsWith("/dashboard/export-call")) return "export-call";
  if (pathname.startsWith("/dashboard/performance")) return "performance";
  if (pathname.startsWith("/dashboard/accounts")) return "accounts";
  if (pathname.startsWith("/dashboard/settings")) return "settings";
  if (pathname.startsWith("/dashboard/profile")) return "profile";
  return "";
}

export function DashboardShell({
  isAdmin,
  allPagesAccess,
  allowedPages,
  user,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Collapse (rail icon-only) — desktop saja, preferensi di localStorage.
  const [collapsed, setCollapsed] = useState(false);
  const active = activeKey(pathname);
  const links = LINKS.filter((l) => canSee(l, isAdmin, allPagesAccess, allowedPages));

  // Status bot (kartu glance) + flag CRM key (chip popover profil).
  const [botStats, setBotStats] = useState({ active: 0, total: 0 });
  const [hasCrmApiKey, setHasCrmApiKey] = useState(false);

  useEffect(() => {
    if (localStorage.getItem("sidebar-collapsed") === "1") setCollapsed(true);
  }, []);

  // Hitung bot aktif — refetch tiap 30s agar agak realtime tanpa polling agresif.
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/bots")
        .then((r) => r.json())
        .then((d) => {
          if (!alive) return;
          const bots = (d.bots ?? []) as { status: string }[];
          setBotStats({
            active: bots.filter((b) => b.status === "CONNECTED").length,
            total: bots.length,
          });
        })
        .catch(() => undefined);
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setHasCrmApiKey(!!d?.user?.hasCrmApiKey))
      .catch(() => undefined);
  }, []);

  function toggleCollapsed() {
    setCollapsed((c) => {
      const next = !c;
      localStorage.setItem("sidebar-collapsed", next ? "1" : "0");
      return next;
    });
  }

  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Overlay drawer mobile */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-bg-soft transition-all duration-200 md:relative md:z-0 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "md:w-[76px]" : "md:w-64"}`}
      >
        {/* Toggle collapse/expand — tombol bundar melayang di tepi (desktop) */}
        <button
          onClick={toggleCollapsed}
          title={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
          aria-label={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
          className="group absolute top-1/2 -right-3 z-50 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-lg shadow-black/40 transition-all duration-200 hover:scale-110 hover:border-brand/60 hover:bg-surface-2 hover:text-brand md:flex"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`transition-transform duration-300 ${collapsed ? "rotate-180" : ""}`}
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <div
          className={`flex items-center justify-between py-5 ${
            collapsed ? "px-5 md:justify-center md:px-0" : "px-5"
          }`}
        >
          <Brand collapsed={collapsed} />
          <button
            onClick={() => setOpen(false)}
            className="text-muted hover:text-ink md:hidden"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
          {GROUP_ORDER.map((group) => {
            const groupLinks = links.filter((l) => l.group === group);
            if (groupLinks.length === 0) return null;
            return (
              <div key={group} className="space-y-1">
                <p
                  className={`px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-faint ${
                    collapsed ? "md:hidden" : ""
                  }`}
                >
                  {group}
                </p>
                {groupLinks.map((l) => {
                  const isActive = active === l.key;
                  return (
                    <Link
                      key={l.key}
                      href={l.href}
                      onClick={() => setOpen(false)}
                      title={l.label}
                      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        collapsed ? "md:justify-center md:px-0" : ""
                      } ${
                        isActive
                          ? "bg-brand-soft text-brand"
                          : "text-muted hover:bg-surface-2 hover:text-ink"
                      }`}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-brand" />
                      )}
                      <span className={isActive ? "text-brand" : "text-faint group-hover:text-ink"}>
                        <Icon name={l.key as IconName} />
                      </span>
                      <span className={collapsed ? "md:hidden" : ""}>{l.label}</span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Kartu glance: status bot (X/Y aktif) — hanya saat expanded & ada bot */}
        {!collapsed && botStats.total > 0 && (
          <div className="shrink-0 px-3 pb-2 md:block hidden">
            <StatusBotCard active={botStats.active} total={botStats.total} />
          </div>
        )}
        {/* Versi mobile drawer (selalu expanded) */}
        {botStats.total > 0 && (
          <div className="shrink-0 px-3 pb-2 md:hidden">
            <StatusBotCard active={botStats.active} total={botStats.total} />
          </div>
        )}

        {/* Footer: UserMenu (profil + CRM key + logout) */}
        <div className="shrink-0 border-t border-line p-3">
          <UserMenu
            user={user}
            isAdmin={isAdmin}
            collapsed={collapsed}
            hasCrmApiKey={hasCrmApiKey}
            onLogout={onLogout}
            onNavigate={() => setOpen(false)}
          />
        </div>
      </aside>

      {/* Kolom konten */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar mobile */}
        <header className="flex items-center justify-between border-b border-line bg-bg-soft/80 px-4 py-3 backdrop-blur md:hidden">
          <Brand />
          <button
            onClick={() => setOpen(true)}
            className="btn-ghost px-2.5 py-1.5"
            aria-label="Menu"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

// Kartu glance status koneksi bot — pola dari project lama.
function StatusBotCard({ active, total }: { active: number; total: number }) {
  const pct = total ? (active / total) * 100 : 0;
  return (
    <div className="rounded-lg border border-line bg-surface-2/60 p-3">
      <div className="mb-2 flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12h4l2 6 4-14 2 8h6" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-wider text-faint">Status Bot</p>
          <p className="mt-0.5 text-sm font-semibold leading-tight text-ink">
            {active}{" "}
            <span className="text-xs font-normal text-faint">/ {total} aktif</span>
          </p>
        </div>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-surface-3">
        <div
          className="h-full rounded-full bg-brand transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// Profil pill di kaki sidebar + popover (identitas, CRM key, Profil Saya, Logout).
function UserMenu({
  user,
  isAdmin,
  collapsed,
  hasCrmApiKey,
  onLogout,
  onNavigate,
}: {
  user: { username: string; displayName: string | null; role?: string };
  isAdmin: boolean;
  collapsed: boolean;
  hasCrmApiKey: boolean;
  onLogout: () => void;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const name = user.displayName ?? user.username;
  const initials = name.slice(0, 2).toUpperCase();
  const roleLabel = user.role ?? (isAdmin ? "ADMIN" : "OPERATOR");

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  function goProfile() {
    setOpen(false);
    onNavigate();
    router.push("/dashboard/profile");
  }

  return (
    <div ref={ref} className="relative">
      {/* Trigger pill */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={name}
        className={`group flex w-full items-center rounded-xl transition ${
          collapsed ? "md:justify-center md:px-0 px-2 py-2" : "gap-2.5 px-2 py-2"
        } ${open ? "bg-surface-2 text-ink" : "text-muted hover:bg-surface-2 hover:text-ink"}`}
        aria-expanded={open}
      >
        <span className="relative shrink-0">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
            {initials}
          </span>
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-bg-soft ${
              hasCrmApiKey ? "bg-brand" : "bg-warn"
            }`}
            aria-hidden
          />
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-[13px] font-semibold leading-tight text-ink">
                {name}
              </span>
              <span className="block truncate text-[11px] capitalize leading-tight text-faint">
                {roleLabel.toLowerCase()}
              </span>
            </span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`shrink-0 text-faint transition-transform ${open ? "rotate-180" : ""}`}
            >
              <path d="m18 15-6-6-6 6" />
            </svg>
          </>
        )}
      </button>

      {/* Popover (muncul ke atas) */}
      {open && (
        <div
          className={`modal-pop absolute bottom-full z-50 mb-2 w-64 overflow-hidden rounded-xl border border-line bg-surface p-1.5 shadow-2xl ${
            collapsed ? "left-0 md:left-full md:bottom-0 md:mb-0 md:ml-3" : "left-0 right-0"
          }`}
        >
          {/* Header identitas */}
          <div className="flex items-start gap-2.5 px-2.5 pb-2 pt-2.5">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[13px] font-bold text-brand">
              {initials}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-[13px] font-semibold leading-none text-ink">{name}</p>
                <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-muted">
                  {roleLabel}
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] leading-none text-faint">@{user.username}</p>
            </div>
          </div>

          {/* Chip CRM key */}
          <button
            type="button"
            onClick={goProfile}
            className={`mx-2 mb-1.5 mt-0.5 flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] transition ${
              hasCrmApiKey
                ? "bg-brand-soft text-brand hover:brightness-110"
                : "bg-warn-soft text-warn hover:brightness-110"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${hasCrmApiKey ? "bg-brand" : "bg-warn"}`} aria-hidden />
            <span className="font-medium">CRM Key</span>
            <span className="opacity-70">·</span>
            <span>{hasCrmApiKey ? "Aktif" : "Belum diatur"}</span>
          </button>

          <div className="my-0.5 mx-1 h-px bg-line" />

          <button
            type="button"
            onClick={goProfile}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] text-ink transition hover:bg-surface-2"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-faint">
              <circle cx="12" cy="8" r="3.2" />
              <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
            </svg>
            <span>Profil Saya</span>
          </button>

          <div className="my-0.5 mx-1 h-px bg-line" />

          <button
            type="button"
            onClick={onLogout}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] text-muted transition hover:bg-danger-soft hover:text-danger"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            <span>Logout</span>
          </button>
        </div>
      )}
    </div>
  );
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 font-semibold text-ink">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#25D366] to-[#075E54] shadow-[0_4px_18px_-6px_var(--color-brand)]">
        <svg width="18" height="18" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M8 8 H24 Q25 8 25 9 V19 Q25 20 24 20 H14 L10 23 V20 H8 Q7 20 7 19 V9 Q7 8 8 8 Z" fill="white" />
          <circle cx="12" cy="14" r="1.5" fill="#075E54" />
          <circle cx="16" cy="14" r="1.5" fill="#075E54" />
          <circle cx="20" cy="14" r="1.5" fill="#075E54" />
        </svg>
      </span>
      <span className={`flex flex-col leading-tight ${collapsed ? "md:hidden" : ""}`}>
        <span className="text-[15px] tracking-tight">
          BogorCCTV <span className="text-brand">Chatbot</span>
        </span>
      </span>
    </span>
  );
}
