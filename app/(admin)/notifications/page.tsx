// Notifications — every new user, video, withdrawal request and
// open report, newest first. Clicking an item goes to the page
// where it can be acted on. Viewing this page marks everything
// currently shown as read automatically (the bell dot and the
// sidebar badge clear); "Mark all read" does the same on demand.
// Unread = created after the last-seen timestamp, stored per
// admin in localStorage — a new item reappears as unread only
// when it arrives after that timestamp.

"use client";

import Link from "next/link";
import { useEffect, useRef, type ComponentType } from "react";
import { useNotifications, type NotifKind } from "@/components/NotificationsContext";
import { formatRelative } from "@/lib/format";
import {
  UsersIcon,
  VideoIcon,
  WalletIcon,
  FlagIcon,
  BellIcon,
} from "@/components/icons";

const KIND_META: Record<
  NotifKind,
  { label: string; Icon: ComponentType<{ className?: string }>; chip: string }
> = {
  user: {
    label: "New user",
    Icon: UsersIcon,
    chip: "bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300",
  },
  video: {
    label: "New video",
    Icon: VideoIcon,
    chip: "bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300",
  },
  withdrawal: {
    label: "Withdrawal",
    Icon: WalletIcon,
    chip: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300",
  },
  report: {
    label: "Report",
    Icon: FlagIcon,
    chip: "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
  },
};

export default function NotificationsPage() {
  const { items, unreadCount, loading, isUnread, markAllRead, refresh } =
    useNotifications();

  // Auto-mark as read once per view, after the list has loaded —
  // so the bell dot and sidebar badge clear as soon as the admin
  // has seen the notifications. Guarded by a ref so the 60 s poll
  // (which keeps `loading` false) never re-triggers it: a new item
  // arriving while this page is open stays unread until the next view.
  const markedRef = useRef(false);
  useEffect(() => {
    if (!loading && !markedRef.current) {
      markedRef.current = true;
      markAllRead();
    }
  }, [loading, markAllRead]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {loading
            ? "Loading…"
            : items.length === 0
              ? "Nothing new yet — new users, videos, withdrawal requests and reports will appear here."
              : `${items.length} recent update${items.length === 1 ? "" : "s"} · ${unreadCount} unread`}
        </p>
        <div className="flex gap-2">
          <button
            onClick={refresh}
            className="rounded-lg border border-violet-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-lav-100 dark:border-night-600 dark:text-slate-200 dark:hover:bg-night-600"
          >
            Refresh
          </button>
          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              className="rounded-lg bg-gradient-to-r from-[#853beb] to-[#a66bff] px-4 py-2 text-sm font-bold text-white shadow-glow hover:opacity-95"
            >
              Mark all read
            </button>
          )}
        </div>
      </div>

      {items.length === 0 && !loading && (
        <div className="mt-6 rounded-2xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-lav-100 text-violet-600 dark:bg-night-600 dark:text-violet-300">
            <BellIcon className="h-6 w-6" />
          </div>
          <p className="mt-3 font-semibold text-navy-900 dark:text-white">
            No updates yet
          </p>
          <p className="mt-1 text-sm">
            When someone joins, uploads a video, asks for a withdrawal or
            files a report, it will show up here.
          </p>
        </div>
      )}

      <div className="mt-5 space-y-3">
        {items.map((item) => {
          const meta = KIND_META[item.kind];
          return (
            <Link
              key={item.key}
              href={item.href}
              className="block rounded-2xl bg-white p-5 shadow-card ring-1 ring-violet-100 transition hover:ring-violet-300 dark:bg-night-700 dark:ring-night-600 dark:hover:ring-violet-600"
            >
              <div className="flex items-start gap-3">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${meta.chip}`}
                >
                  <meta.Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {meta.label}
                    </span>
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {item.createdMs
                        ? formatRelative(new Date(item.createdMs))
                        : "—"}
                    </span>
                  </div>
                  <div className="mt-1 font-bold text-navy-900 dark:text-white">
                    {item.title}
                  </div>
                  <div className="truncate text-sm text-slate-500 dark:text-slate-400">
                    {item.subtitle}
                  </div>
                </div>
                {isUnread(item) && (
                  <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-violet-600" />
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
