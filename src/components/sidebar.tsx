"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

export interface DashboardShellProps {
  isAdmin: boolean;
  /** Operator: halaman yang boleh diakses (kosong = semua). Admin abaikan. */
  allowedPages?: string[];
  user: { username: string; displayName: string | null };
  children: React.ReactNode;
}

type IconName =
  | "dashboard"
  | "bots"
  | "chat"
  | "performance"
  | "accounts"
  | "settings";

type NavGroup = "MONITORING" | "OPERASI" | "SISTEM";

const LINKS = [
  { key: "dashboard", href: "/dashboard", label: "Dashboard", admin: false, group: "MONITORING" },
  { key: "performance", href: "/dashboard/performance", label: "Performa", admin: false, group: "MONITORING" },
  { key: "bots", href: "/dashboard/bots", label: "Bot", admin: false, group: "OPERASI" },
  { key: "chat", href: "/dashboard/chat", label: "Percakapan", admin: false, group: "OPERASI" },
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
  }
}

function canSee(
  link: (typeof LINKS)[number],
  isAdmin: boolean,
  allowedPages?: string[],
): boolean {
  if (link.admin) return isAdmin;
  if (isAdmin) return true;
  if (!allowedPages || allowedPages.length === 0) return true; // fail-open
  return allowedPages.includes(link.key);
}

function activeKey(pathname: string): string {
  if (pathname === "/dashboard") return "dashboard";
  if (pathname.startsWith("/dashboard/bots")) return "bots";
  if (pathname.startsWith("/dashboard/chat")) return "chat";
  if (pathname.startsWith("/dashboard/performance")) return "performance";
  if (pathname.startsWith("/dashboard/accounts")) return "accounts";
  if (pathname.startsWith("/dashboard/settings")) return "settings";
  if (pathname.startsWith("/dashboard/profile")) return "profile";
  return "";
}

export function DashboardShell({
  isAdmin,
  allowedPages,
  user,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const active = activeKey(pathname);
  const links = LINKS.filter((l) => canSee(l, isAdmin, allowedPages));
  const initial = (user.displayName ?? user.username).charAt(0).toUpperCase();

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
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-bg-soft transition-transform duration-200 md:static md:z-0 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5">
          <Brand />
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
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-faint">
                  {group}
                </p>
                {groupLinks.map((l) => {
                  const isActive = active === l.key;
                  return (
                    <Link
                      key={l.key}
                      href={l.href}
                      onClick={() => setOpen(false)}
                      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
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
                      {l.label}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Footer user */}
        <div className="border-t border-line p-3">
          <Link
            href="/dashboard/profile"
            onClick={() => setOpen(false)}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${
              active === "profile" ? "bg-surface-2" : "hover:bg-surface-2"
            }`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
              {initial}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">
                {user.displayName ?? user.username}
              </span>
              <span className="block truncate text-xs text-faint">
                Lihat profil
              </span>
            </span>
          </Link>
          <button
            onClick={onLogout}
            className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-danger-soft hover:text-danger"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="ml-0.5"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            Keluar
          </button>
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

function Brand() {
  return (
    <span className="flex items-center gap-2.5 font-semibold text-ink">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-xs font-bold text-brand-ink shadow-[0_4px_18px_-6px_var(--color-brand)]">
        WA
      </span>
      <span className="text-[15px] tracking-tight">
        Bot <span className="text-brand">Manager</span>
      </span>
    </span>
  );
}
