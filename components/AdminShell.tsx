"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode, type ComponentType } from "react";
import { useAuth } from "./AuthProvider";
import { ThemeToggle } from "./ThemeProvider";
import {
  NotificationsProvider,
  useNotifications,
} from "./NotificationsContext";
import GlobalSearch from "./GlobalSearch";
import {
  DashboardIcon,
  WalletIcon,
  FlagIcon,
  UsersIcon,
  VideoIcon,
  PlayIcon,
  LogoutIcon,
  LockIcon,
  BellIcon,
  ChatIcon,
  CoinsIcon,
  ChevronsLeftIcon,
} from "./icons";

interface NavItem {
  href: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
}

const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { href: "/", label: "Dashboard", Icon: DashboardIcon },
      { href: "/notifications", label: "Notifications", Icon: BellIcon },
    ],
  },
  {
    title: "Manage",
    items: [
      { href: "/users", label: "Users", Icon: UsersIcon },
      { href: "/videos", label: "Videos", Icon: VideoIcon },
      { href: "/comments", label: "Comments", Icon: ChatIcon },
      { href: "/reports", label: "Reports", Icon: FlagIcon },
    ],
  },
  {
    title: "Finance",
    items: [
      { href: "/earnings", label: "Earnings", Icon: CoinsIcon },
      { href: "/withdrawals", label: "Withdrawals", Icon: WalletIcon },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/notifications": "Notifications",
  "/users": "Users",
  "/videos": "Videos",
  "/comments": "Comments",
  "/reports": "Reports",
  "/earnings": "Earnings",
  "/withdrawals": "Withdrawals",
};

function NotificationBell() {
  const { unreadCount, markAllRead } = useNotifications();
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        // Tapping the bell means viewing the notifications — clear
        // the dot immediately; the notifications page marks read
        // again once its list has loaded (same idempotent call).
        markAllRead();
        router.push("/notifications");
      }}
      aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lav-100 text-slate-500 transition hover:bg-violet-100 hover:text-violet-700 dark:bg-night-600 dark:text-slate-300 dark:hover:bg-night-700 dark:hover:text-white"
    >
      <BellIcon className="h-5 w-5" />
      {unreadCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white ring-2 ring-white dark:ring-night-800">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </button>
  );
}

function NotificationBadge() {
  const { unreadCount } = useNotifications();
  if (unreadCount === 0) return null;
  return (
    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
      {unreadCount > 99 ? "99+" : unreadCount}
    </span>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const { loading, user, profile, isAdmin, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    try {
      setCollapsed(
        window.localStorage.getItem("vs-admin-sidebar-collapsed") === "1",
      );
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(
          "vs-admin-sidebar-collapsed",
          c ? "0" : "1",
        );
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lav-100 text-slate-500 dark:bg-night-900 dark:text-slate-400">
        Loading…
      </div>
    );
  }

  if (!user) return null;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lav-100 px-4 dark:bg-night-900">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-glow">
            <LockIcon className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy-900 dark:text-white">
            Not authorized
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            This panel is only for the VibeShort admin account. The account
            you signed in with does not have admin access.
          </p>
          <button
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="mt-5 rounded-xl bg-gradient-to-r from-[#853beb] to-[#a66bff] px-5 py-2.5 font-semibold text-white shadow-glow hover:opacity-95"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const adminName =
    profile?.displayName ||
    (profile?.username ? `@${profile.username}` : "Admin");
  const adminInitial = (adminName.replace("@", "").charAt(0) || "A").toUpperCase();
  const title = pathname.startsWith("/users/")
    ? "User details"
    : TITLES[pathname] ??
      NAV_SECTIONS.flatMap((s) => s.items).find(
        (n) => n.href !== "/" && pathname.startsWith(n.href),
      )?.label ??
      "Dashboard";

  const signOut = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <NotificationsProvider uid={profile?.uid ?? ""}>
      <div className="min-h-screen bg-lav-100 dark:bg-night-900 lg:flex lg:gap-5 lg:p-5">
        {/* Sidebar: floating card on desktop (collapsible), top card on mobile */}
        <aside
          className={`m-3 mb-0 flex flex-col rounded-2xl bg-white shadow-card ring-1 ring-violet-100 dark:bg-night-800 dark:ring-night-600 lg:sticky lg:top-5 lg:m-0 lg:h-[calc(100vh-2.5rem)] lg:shrink-0 ${
            collapsed ? "lg:w-[76px]" : "lg:w-64"
          }`}
        >
          <div className="flex items-center justify-between px-5 pt-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#853beb] to-[#a66bff] text-white shadow-glow">
                <PlayIcon className="h-5 w-5" />
              </div>
              {!collapsed && (
                <div>
                  <div className="text-lg font-extrabold leading-tight tracking-tight text-navy-900 dark:text-white">
                    VibeShort
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
                    Admin Panel
                  </div>
                </div>
              )}
            </div>
            <button
              onClick={signOut}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-500 hover:bg-lav-100 hover:text-violet-700 dark:text-slate-400 dark:hover:bg-night-600 dark:hover:text-violet-300 lg:hidden"
            >
              <LogoutIcon className="h-4 w-4" />
              Logout
            </button>
            <button
              type="button"
              onClick={toggleCollapsed}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-lav-100 hover:text-violet-700 dark:text-slate-500 dark:hover:bg-night-600 dark:hover:text-violet-300 lg:flex"
            >
              <ChevronsLeftIcon
                className={`h-5 w-5 transition-transform ${collapsed ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          <nav className="flex gap-1.5 overflow-x-auto px-4 py-4 lg:flex-col lg:overflow-visible">
            {NAV_SECTIONS.map((section) => (
              <div key={section.title} className="contents lg:block">
                {!collapsed && (
                  <div className="hidden px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500 lg:block">
                    {section.title}
                  </div>
                )}
                {section.items.map((item) => {
                  const active =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? item.label : undefined}
                      className={`flex items-center gap-2.5 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition ${
                        collapsed ? "lg:justify-center lg:px-0" : ""
                      } ${
                        active
                          ? "bg-gradient-to-r from-[#853beb] to-[#a66bff] text-white shadow-glow"
                          : "text-slate-500 hover:bg-lav-100 hover:text-navy-900 dark:text-slate-400 dark:hover:bg-night-600 dark:hover:text-white"
                      }`}
                    >
                      <item.Icon className="h-[18px] w-[18px] shrink-0" />
                      {!collapsed && <span>{item.label}</span>}
                      {!collapsed && item.href === "/notifications" && (
                        <NotificationBadge />
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="mt-auto hidden border-t border-violet-100 px-5 py-4 dark:border-night-600 lg:block">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#853beb] to-[#a66bff] text-sm font-bold text-white">
                {adminInitial}
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-navy-900 dark:text-white">
                    {adminName}
                  </div>
                  <div className="truncate text-xs text-slate-400 dark:text-slate-500">
                    {profile?.email}
                  </div>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                onClick={signOut}
                className="mt-3 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 transition hover:bg-lav-100 hover:text-violet-700 dark:text-slate-400 dark:hover:bg-night-600 dark:hover:text-violet-300"
              >
                <LogoutIcon className="h-[18px] w-[18px]" />
                Logout
              </button>
            )}
          </div>
        </aside>

        {/* Content column */}
        <div className="min-w-0 flex-1 px-3 pb-6 lg:px-0 lg:pb-0">
          {/* Compact top bar: title, global search, bell, theme, profile */}
          <header className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-white/80 px-4 py-3 shadow-soft ring-1 ring-violet-100 backdrop-blur dark:bg-night-700/80 dark:ring-night-600 lg:mt-0">
            <h1 className="shrink-0 text-lg font-extrabold tracking-tight text-navy-900 dark:text-white sm:text-xl">
              {title}
            </h1>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2.5">
              <GlobalSearch />
              <ThemeToggle />
              <NotificationBell />
              <span className="hidden text-right md:block">
                <span className="block text-sm font-bold leading-tight text-navy-900 dark:text-white">
                  {adminName}
                </span>
                <span className="block text-xs leading-tight text-slate-400 dark:text-slate-500">
                  Administrator
                </span>
              </span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#853beb] to-[#a66bff] text-sm font-bold text-white">
                {adminInitial}
              </span>
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl pt-5">{children}</main>
        </div>
      </div>
    </NotificationsProvider>
  );
}
