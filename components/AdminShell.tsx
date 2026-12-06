"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "./AuthProvider";
import {
  DashboardIcon,
  WalletIcon,
  FlagIcon,
  UsersIcon,
  VideoIcon,
  PlayIcon,
  LogoutIcon,
  LockIcon,
} from "./icons";

const NAV = [
  { href: "/", label: "Dashboard", Icon: DashboardIcon },
  { href: "/withdrawals", label: "Withdrawals", Icon: WalletIcon },
  { href: "/reports", label: "Reports", Icon: FlagIcon },
  { href: "/users", label: "Users", Icon: UsersIcon },
  { href: "/videos", label: "Videos", Icon: VideoIcon },
];

const TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/withdrawals": "Withdrawals",
  "/reports": "Reports",
  "/users": "Users",
  "/videos": "Videos",
};

export default function AdminShell({ children }: { children: ReactNode }) {
  const { loading, user, profile, isAdmin, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lav-100 text-slate-500">
        Loading…
      </div>
    );
  }

  if (!user) return null;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lav-100 px-4">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-card ring-1 ring-violet-100">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-glow">
            <LockIcon className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy-900">
            Not authorized
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            This panel is only for the VibeShort admin account. The account
            you signed in with does not have admin access.
          </p>
          <button
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="mt-5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-500 px-5 py-2.5 font-semibold text-white shadow-glow hover:opacity-95"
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
  const title =
    TITLES[pathname] ??
    NAV.find((n) => n.href !== "/" && pathname.startsWith(n.href))?.label ??
    "Dashboard";

  const signOut = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <div className="min-h-screen bg-lav-100 lg:flex lg:gap-5 lg:p-5">
      {/* Sidebar: floating white card on desktop, top card on mobile */}
      <aside className="m-3 mb-0 flex flex-col rounded-3xl bg-white shadow-card ring-1 ring-violet-100 lg:sticky lg:top-5 lg:m-0 lg:h-[calc(100vh-2.5rem)] lg:w-64 lg:shrink-0">
        <div className="flex items-center justify-between px-5 pt-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-purple-500 text-white shadow-glow">
              <PlayIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-lg font-extrabold leading-tight tracking-tight text-navy-900">
                VibeShort
              </div>
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                Admin Panel
              </div>
            </div>
          </div>
          <button
            onClick={signOut}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-500 hover:bg-lav-100 hover:text-violet-700 lg:hidden"
          >
            <LogoutIcon className="h-4 w-4" />
            Logout
          </button>
        </div>

        <nav className="flex gap-1.5 overflow-x-auto px-4 py-4 lg:flex-col lg:overflow-visible">
          {NAV.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2.5 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition ${
                  active
                    ? "bg-gradient-to-r from-violet-600 to-purple-500 text-white shadow-glow"
                    : "text-slate-500 hover:bg-lav-100 hover:text-navy-900"
                }`}
              >
                <item.Icon className="h-[18px] w-[18px]" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto hidden border-t border-violet-100 px-5 py-4 lg:block">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-purple-500 text-sm font-bold text-white">
              {adminInitial}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-navy-900">
                {adminName}
              </div>
              <div className="truncate text-xs text-slate-400">
                {profile?.email}
              </div>
            </div>
          </div>
          <button
            onClick={signOut}
            className="mt-3 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 transition hover:bg-lav-100 hover:text-violet-700"
          >
            <LogoutIcon className="h-[18px] w-[18px]" />
            Logout
          </button>
        </div>
      </aside>

      {/* Content column */}
      <div className="min-w-0 flex-1 px-3 pb-6 lg:px-0 lg:pb-0">
        {/* Top bar */}
        <header className="mt-3 flex items-center justify-between gap-3 rounded-3xl bg-white/80 px-5 py-3.5 shadow-soft ring-1 ring-violet-100 backdrop-blur lg:mt-0">
          <h1 className="text-lg font-extrabold tracking-tight text-navy-900 sm:text-xl">
            {title}
          </h1>
          <div className="flex items-center gap-2.5">
            <span className="hidden text-right sm:block">
              <span className="block text-sm font-bold leading-tight text-navy-900">
                {adminName}
              </span>
              <span className="block text-xs leading-tight text-slate-400">
                Administrator
              </span>
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-purple-500 text-sm font-bold text-white">
              {adminInitial}
            </span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl pt-5">{children}</main>
      </div>
    </div>
  );
}
