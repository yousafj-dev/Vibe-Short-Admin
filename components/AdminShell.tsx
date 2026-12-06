"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "./AuthProvider";

const NAV = [
  { href: "/", label: "Dashboard", icon: "▦" },
  { href: "/withdrawals", label: "Withdrawals", icon: "💸" },
  { href: "/reports", label: "Reports", icon: "🚩" },
  { href: "/users", label: "Users", icon: "👥" },
  { href: "/videos", label: "Videos", icon: "🎬" },
];

export default function AdminShell({ children }: { children: ReactNode }) {
  const { loading, user, profile, isAdmin, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-slate-500">
        Loading…
      </div>
    );
  }

  if (!user) return null;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow">
          <div className="text-4xl">🔒</div>
          <h1 className="mt-3 text-xl font-bold text-navy-900">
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
            className="mt-5 rounded-lg bg-navy-800 px-5 py-2.5 font-semibold text-white hover:bg-navy-700"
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

  return (
    <div className="min-h-screen bg-slate-100 lg:flex">
      {/* Sidebar (desktop) / top nav (mobile) */}
      <aside className="bg-navy-950 text-white lg:flex lg:min-h-screen lg:w-60 lg:flex-col">
        <div className="flex items-center justify-between px-4 py-4 lg:px-5">
          <div>
            <div className="text-lg font-extrabold tracking-tight">
              VibeShort
            </div>
            <div className="text-xs font-semibold uppercase tracking-wider text-brand-500">
              Admin Panel
            </div>
          </div>
          <button
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="rounded-md bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20 lg:hidden"
          >
            Logout
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0">
          {NAV.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-semibold ${
                  active
                    ? "bg-brand-600 text-white"
                    : "text-slate-200 hover:bg-white/10"
                }`}
              >
                <span aria-hidden>{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto hidden px-5 py-4 lg:block">
          <div className="text-sm font-semibold">{adminName}</div>
          <div className="truncate text-xs text-slate-300">
            {profile?.email}
          </div>
          <button
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="mt-3 w-full rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20"
          >
            Logout
          </button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
