"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  Bell,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  FileText,
  History,
  Info,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PhoneCall,
  Settings,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { BrandName } from "@/components/Brand";
import { cx, IconButton } from "@/components/ui";
import { initials, timeAgo } from "@/lib/display";

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

type SessionUser = { name?: string | null; email?: string | null; organizationName?: string; role?: string };

const NAV = [
  {
    group: "Calling",
    items: [
      { name: "Dashboard", href: "/", icon: LayoutDashboard },
      { name: "Campaigns", href: "/campaigns", icon: Megaphone },
      { name: "Leads", href: "/customers", icon: Users },
      { name: "Call simulator", href: "/simulator", icon: PhoneCall },
      { name: "Call logs", href: "/logs", icon: History },
    ],
  },
  {
    group: "Setup",
    items: [
      { name: "Call scripts", href: "/prompts", icon: FileText },
      { name: "Knowledge base", href: "/knowledge-base", icon: BookOpen },
      { name: "Settings", href: "/settings", icon: Settings },
    ],
  },
];

const READ_KEY = "bolosetu:read-notifications";

function loadReadIds(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

/** Polls notifications while the tab is visible. */
function useNotifications(enabled: boolean) {
  const [items, setItems] = useState<Notification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // Read state is kept in the browser; there is no server endpoint for it yet.
    const stored = loadReadIds();

    async function load() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/dashboard-stats");
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.notifications)) {
          setItems(data.notifications);
          setReadIds(stored);
        }
      } catch {
        /* offline: keep what we have */
      }
    }

    load();
    const timer = setInterval(load, 30000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [enabled]);

  const unread = items.filter((n) => !n.isRead && !readIds.has(n.id)).length;

  const markAllRead = useCallback(() => {
    const next = new Set([...readIds, ...items.map((n) => n.id)]);
    setReadIds(next);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify([...next].slice(-200)));
    } catch {
      /* storage full or blocked */
    }
  }, [items, readIds]);

  return { items, unread, isRead: (n: Notification) => n.isRead || readIds.has(n.id), markAllRead };
}

function NotificationIcon({ type }: { type: string }) {
  if (type === "SUCCESS") return <CheckCircle2 size={16} className="text-good" />;
  if (type === "WARNING") return <AlertTriangle size={16} className="text-warn" />;
  if (type === "ERROR") return <XCircle size={16} className="text-bad" />;
  return <Info size={16} className="text-info" />;
}

function NotificationsButton({ notifications }: { notifications: ReturnType<typeof useNotifications> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { items, unread, isRead, markAllRead } = notifications;

  return (
    <div className="relative" ref={ref}>
      <IconButton
        label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="relative"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-on-accent">
            {unread}
          </span>
        )}
      </IconButton>

      {open && (
        <div className="animate-rise fixed inset-x-3 top-16 z-50 overflow-hidden rounded-xl border border-line bg-surface shadow-pop sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96 lg:left-0 lg:right-auto">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="text-sm font-semibold text-ink">Notifications</span>
            {unread > 0 && (
              <button onClick={markAllRead} className="text-[13px] font-medium text-accent-ink hover:underline">
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-[60dvh] divide-y divide-line overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-3">You&apos;re all caught up.</p>
            ) : (
              items.map((n) => (
                <div key={n.id} className={cx("flex gap-3 px-4 py-3", !isRead(n) && "bg-accent-soft/40")}>
                  <div className="mt-0.5">
                    <NotificationIcon type={n.type} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{n.title}</p>
                    <p className="mt-0.5 text-[13px] text-ink-2">{n.message}</p>
                    <p className="mt-1 text-xs text-ink-3">{timeAgo(n.createdAt)}</p>
                  </div>
                  {!isRead(n) && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="space-y-6" aria-label="Main">
      {NAV.map((section) => (
        <div key={section.group}>
          <p className="mb-1.5 px-3 text-xs font-medium text-ink-3">{section.group}</p>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(item.href + "/");
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                      active ? "bg-accent-soft font-medium text-accent-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                    )}
                  >
                    <Icon size={17} aria-hidden />
                    {item.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserCard({ user }: { user?: SessionUser }) {
  const name = user?.name || user?.email || "Signed in";
  return (
    <div className="flex items-center gap-3 rounded-lg p-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-ink-2">
        {initials(user?.name || user?.email)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">{name}</span>
        {user?.email && user?.name && <span className="block truncate text-xs text-ink-3">{user.email}</span>}
      </span>
      <IconButton label="Sign out" onClick={() => signOut({ callbackUrl: "/login" })}>
        <LogOut size={16} />
      </IconButton>
    </div>
  );
}

export default function LayoutShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  // Public pages (and the landing page for signed-out visitors) render without the app chrome.
  const isPublic =
    pathname.startsWith("/login") || pathname.startsWith("/register") || (pathname === "/" && status !== "authenticated");

  const notifications = useNotifications(!isPublic && status === "authenticated");

  // Close the mobile menu with Escape and lock page scroll while it is open.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [menuOpen]);

  if (isPublic) return <>{children}</>;

  const user = session?.user as SessionUser | undefined;
  const org = user?.organizationName || "Workspace";

  return (
    <div className="min-h-dvh lg:pl-60">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center justify-between gap-2 px-4">
          <Link href="/" className="min-w-0 rounded-lg">
            <BrandName org={org} />
          </Link>
          <NotificationsButton notifications={notifications} />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <NavLinks pathname={pathname} />
        </div>
        <div className="border-t border-line p-2">
          <UserCard user={user} />
        </div>
      </aside>

      {/* Mobile / tablet top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface/95 px-2 backdrop-blur lg:hidden">
        <IconButton label="Open menu" onClick={() => setMenuOpen(true)}>
          <Menu size={20} />
        </IconButton>
        <Link href="/" className="rounded-lg">
          <BrandName />
        </Link>
        <NotificationsButton notifications={notifications} />
      </header>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} aria-hidden />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="animate-in-left absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-pop"
          >
            <div className="flex h-14 items-center justify-between border-b border-line pl-4 pr-2">
              <BrandName org={org} />
              <IconButton label="Close menu" onClick={() => setMenuOpen(false)}>
                <X size={20} />
              </IconButton>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              <NavLinks pathname={pathname} onNavigate={() => setMenuOpen(false)} />
            </div>
            <div className="border-t border-line p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              <UserCard user={user} />
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
