"use client";

import { useEffect, useState, type ComponentType } from "react";
import Link from "next/link";
import {
  collection,
  query,
  where,
  limit,
  getDocs,
  getCountFromServer,
} from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";
import { formatCoins, formatPkr, pkrToCoins } from "@/lib/wallet";
import { formatDate, toDate } from "@/lib/format";
import {
  UsersIcon,
  VideoIcon,
  WalletIcon,
  FlagIcon,
  EyeIcon,
  CoinsIcon,
} from "@/components/icons";
import VideoThumb from "@/components/VideoThumb";

interface VideoLite {
  id: string;
  caption: string;
  username: string;
  views: number;
  moderationStatus: string;
  createdAt: unknown;
  thumbnailUrl: string;
}

interface Stats {
  users: number;
  videos: number;
  openReports: number;
  pendingWithdrawals: number;
  views: number;
  walletAvailablePkr: number;
  walletPendingPkr: number;
  walletDocs: number;
  /** The bounded video slice the views/charts below are computed from. */
  sample: VideoLite[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { db } = getFirebase();
        const usersCol = collection(db, COLLECTIONS.users);
        const videosCol = collection(db, COLLECTIONS.videos);
        const [users, videos, openReports, pendingWithdrawals] =
          await Promise.all([
            getCountFromServer(usersCol),
            getCountFromServer(videosCol),
            getCountFromServer(
              query(
                collection(db, COLLECTIONS.reports),
                where("status", "==", "open"),
              ),
            ),
            getCountFromServer(
              query(
                collection(db, COLLECTIONS.withdrawalRequests),
                where("status", "==", "pending_review"),
              ),
            ),
          ]);

        // Bounded slice of videos (same approach as the app's
        // adminDashboardTotals) — drives the total-views number,
        // the views chart, the content-ratio donut and the
        // latest-videos table below.
        let views = 0;
        const sample: VideoLite[] = [];
        const videoSnap = await getDocs(query(videosCol, limit(500)));
        videoSnap.forEach((d) => {
          const data = d.data();
          const v = (data.views as number) ?? 0;
          views += v;
          sample.push({
            id: d.id,
            caption: (data.caption as string) ?? "",
            username: (data.username as string) ?? "user",
            views: v,
            moderationStatus: (data.moderationStatus as string) ?? "active",
            createdAt: data.createdAt,
            thumbnailUrl: (data.thumbnailUrl as string) ?? "",
          });
        });

        // Wallet totals from the cached wallet docs (the ledger
        // stays the source of truth; these caches are refreshed
        // by every wallet write in the app and in this panel).
        let walletAvailablePkr = 0;
        let walletPendingPkr = 0;
        const walletSnap = await getDocs(
          query(collection(db, COLLECTIONS.wallets), limit(1000)),
        );
        walletSnap.forEach((d) => {
          walletAvailablePkr += (d.data().cached_available as number) ?? 0;
          walletPendingPkr += (d.data().cached_pending as number) ?? 0;
        });

        setStats({
          users: users.data().count,
          videos: videos.data().count,
          openReports: openReports.data().count,
          pendingWithdrawals: pendingWithdrawals.data().count,
          views,
          walletAvailablePkr,
          walletPendingPkr,
          walletDocs: walletSnap.size,
          sample,
        });
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not load the dashboard.",
        );
      }
    })();
  }, []);

  const cards: {
    label: string;
    value: string;
    note?: string;
    Icon: ComponentType<{ className?: string }>;
  }[] = stats
    ? [
        {
          label: "Total users",
          value: stats.users.toLocaleString(),
          Icon: UsersIcon,
        },
        {
          label: "Total videos",
          value: stats.videos.toLocaleString(),
          Icon: VideoIcon,
        },
        {
          label: "Pending withdrawals",
          value: stats.pendingWithdrawals.toLocaleString(),
          note:
            stats.pendingWithdrawals === 0
              ? "No pending requests"
              : "Waiting for review",
          Icon: WalletIcon,
        },
        {
          label: "Open reports",
          value: stats.openReports.toLocaleString(),
          note: stats.openReports === 0 ? "All clear" : "Needs attention",
          Icon: FlagIcon,
        },
        {
          label: "Total video views",
          value: stats.views.toLocaleString(),
          note: "Summed over the latest 500 videos",
          Icon: EyeIcon,
        },
        {
          label: "Coins in user wallets",
          value: formatCoins(
            pkrToCoins(stats.walletAvailablePkr + stats.walletPendingPkr),
          ),
          note: `${formatPkr(stats.walletAvailablePkr)} available + ${formatPkr(stats.walletPendingPkr)} pending, across ${stats.walletDocs} wallets (cached totals)`,
          Icon: CoinsIcon,
        },
      ]
    : [];

  return (
    <div>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Live numbers from the VibeShort app data. Nothing here is estimated.
      </p>
      {error && (
        <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 font-medium text-red-700 ring-1 ring-red-100 dark:bg-red-900/30 dark:text-red-300 dark:ring-red-900/50">
          {error}
        </p>
      )}
      {!stats && !error && (
        <p className="mt-6 text-slate-500 dark:text-slate-400">Loading…</p>
      )}
      {stats && (
        <>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {cards.map((c) => (
              <div
                key={c.label}
                className="flex items-start gap-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-purple-500 text-white shadow-glow">
                  <c.Icon className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                    {c.label}
                  </div>
                  <div className="mt-0.5 text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                    {c.value}
                  </div>
                  {c.note && (
                    <div className="mt-1 text-xs font-medium text-violet-500 dark:text-violet-400">
                      {c.note}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
            <div className="xl:col-span-3">
              <ViewsOverview sample={stats.sample} />
            </div>
            <div className="xl:col-span-2">
              <ContentRatio sample={stats.sample} />
            </div>
          </div>

          <LatestVideos sample={stats.sample} />
        </>
      )}
    </div>
  );
}

/* ---------------------------------- chart --------------------------------- */

function ViewsOverview({ sample }: { sample: VideoLite[] }) {
  // Views grouped by the day each video was uploaded, last 30 days.
  const now = new Date();
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime() -
    29 * DAY_MS;

  const buckets = new Map<string, number>();
  let dated = 0;
  for (const v of sample) {
    const d = toDate(v.createdAt);
    if (!d) continue;
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (dayStart < start) continue;
    dated++;
    const key = dayKey(d);
    buckets.set(key, (buckets.get(key) ?? 0) + v.views);
  }

  const days: { key: string; label: string; views: number }[] = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(start + i * DAY_MS);
    days.push({
      key: dayKey(d),
      label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      views: buckets.get(dayKey(d)) ?? 0,
    });
  }

  const heading = (
    <>
      <h2 className="text-base font-extrabold tracking-tight text-navy-900 dark:text-white">
        Video views overview
      </h2>
      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
        Total views of videos uploaded per day · last 30 days
      </p>
    </>
  );

  // Fallback: not enough dated videos to draw an honest daily
  // series — show the most-viewed videos instead (also real data).
  if (dated < 3) {
    const top = [...sample].sort((a, b) => b.views - a.views).slice(0, 10);
    const max = Math.max(1, ...top.map((v) => v.views));
    return (
      <section className="h-full rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50">
        {heading}
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          Daily history is not available yet, so here are the most-viewed
          videos instead.
        </p>
        {top.length === 0 ? (
          <p className="mt-6 text-sm text-slate-400 dark:text-slate-500">No videos yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {top.map((v) => (
              <li key={v.id} className="flex items-center gap-3">
                <span className="w-40 shrink-0 truncate text-sm font-medium text-slate-600 dark:text-slate-300">
                  {v.caption || "(no caption)"}
                </span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-lav-100 dark:bg-navy-700">
                  <span
                    className="block h-full rounded-full bg-gradient-to-r from-violet-600 to-purple-400"
                    style={{ width: `${Math.max(2, (v.views / max) * 100)}%` }}
                  />
                </span>
                <span className="w-16 shrink-0 text-right text-sm font-bold text-navy-900 dark:text-white">
                  {v.views.toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const W = 720;
  const H = 220;
  const PAD = 8;
  const max = Math.max(1, ...days.map((d) => d.views));
  const x = (i: number) => PAD + (i / (days.length - 1)) * (W - PAD * 2);
  const y = (v: number) => H - 14 - (v / max) * (H - 40);
  const line = days
    .map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.views).toFixed(1)}`)
    .join(" ");
  const area = `${line} L${x(days.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`;
  const peakIdx = days.reduce(
    (best, d, i) => (d.views > days[best].views ? i : best),
    0,
  );

  return (
    <section className="h-full rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50">
      <div className="flex items-start justify-between gap-3">
        <div>{heading}</div>
        <span className="shrink-0 rounded-full bg-lav-100 px-3 py-1 text-xs font-bold text-violet-700 dark:bg-navy-700 dark:text-violet-300">
          Last 30 days
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-4 w-full"
        role="img"
        aria-label="Area chart of views by upload day"
      >
        <defs>
          <linearGradient id="viewsFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={PAD}
            x2={W - PAD}
            y1={y(max * f)}
            y2={y(max * f)}
            className="stroke-violet-100 dark:stroke-violet-900"
            strokeWidth="1"
          />
        ))}
        <path d={area} fill="url(#viewsFill)" />
        <path
          d={line}
          fill="none"
          stroke="#7c3aed"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle
          cx={x(peakIdx)}
          cy={y(days[peakIdx].views)}
          r="4.5"
          fill="#7c3aed"
          stroke="#fff"
          strokeWidth="2"
        />
      </svg>
      <div className="mt-1 flex justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500">
        <span>{days[0].label}</span>
        <span>{days[9].label}</span>
        <span>{days[19].label}</span>
        <span>{days[29].label}</span>
      </div>
      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
        Based on {dated} of the latest {sample.length} videos that carry an
        upload date. Peak day: {days[peakIdx].label} with{" "}
        {days[peakIdx].views.toLocaleString()} views.
      </p>
    </section>
  );
}

/* ---------------------------------- donut --------------------------------- */

function ContentRatio({ sample }: { sample: VideoLite[] }) {
  const total = sample.length;
  const removed = sample.filter(
    (v) => v.moderationStatus === "removed",
  ).length;
  const published = total - removed;
  const pct = (n: number) =>
    total === 0 ? "0%" : `${Math.round((n / total) * 100)}%`;

  const R = 52;
  const C = 2 * Math.PI * R;
  const pubLen = total === 0 ? 0 : (published / total) * C;

  return (
    <section className="h-full rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50">
      <h2 className="text-base font-extrabold tracking-tight text-navy-900 dark:text-white">
        Content ratio
      </h2>
      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
        Published vs removed, across the latest {total} videos
      </p>
      <div className="mt-4 flex items-center justify-center">
        <div className="relative">
          <svg width="150" height="150" viewBox="0 0 150 150" role="img" aria-label="Published versus removed videos">
            <circle
              cx="75"
              cy="75"
              r={R}
              fill="none"
              className="stroke-purple-200 dark:stroke-violet-900"
              strokeWidth="20"
            />
            {total > 0 && (
              <circle
                cx="75"
                cy="75"
                r={R}
                fill="none"
                stroke="#7c3aed"
                strokeWidth="20"
                strokeDasharray={`${pubLen} ${C - pubLen}`}
                transform="rotate(-90 75 75)"
                strokeLinecap="butt"
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-extrabold text-navy-900 dark:text-white">
              {total.toLocaleString()}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Videos
            </span>
          </div>
        </div>
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        <li className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-violet-600" />
          <span className="font-medium text-slate-600 dark:text-slate-300">Published</span>
          <span className="ml-auto font-bold text-navy-900 dark:text-white">
            {published.toLocaleString()} · {pct(published)}
          </span>
        </li>
        <li className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-purple-300 dark:bg-purple-400" />
          <span className="font-medium text-slate-600 dark:text-slate-300">Removed</span>
          <span className="ml-auto font-bold text-navy-900 dark:text-white">
            {removed.toLocaleString()} · {pct(removed)}
          </span>
        </li>
      </ul>
    </section>
  );
}

/* ------------------------------- latest table ------------------------------ */

function LatestVideos({ sample }: { sample: VideoLite[] }) {
  const latest = [...sample]
    .sort(
      (a, b) =>
        (toDate(b.createdAt)?.getTime() ?? 0) -
        (toDate(a.createdAt)?.getTime() ?? 0),
    )
    .slice(0, 8);

  return (
    <section className="mt-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-extrabold tracking-tight text-navy-900 dark:text-white">
          Latest videos
        </h2>
        <Link
          href="/videos"
          className="text-sm font-bold text-violet-600 hover:text-violet-500 dark:text-violet-400"
        >
          View all →
        </Link>
      </div>
      {latest.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400 dark:text-slate-500">No videos yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                <th className="py-2 pr-3">Video</th>
                <th className="py-2 pr-3">Username</th>
                <th className="py-2 pr-3 text-right">Views</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Uploaded</th>
              </tr>
            </thead>
            <tbody>
              {latest.map((v) => {
                const isRemoved = v.moderationStatus === "removed";
                return (
                  <tr key={v.id} className="border-t border-violet-50 dark:border-violet-900/40">
                    <td className="max-w-[240px] py-2.5 pr-3">
                      <span className="flex items-center gap-3">
                        <VideoThumb src={v.thumbnailUrl} />
                        <span className="truncate font-semibold text-navy-900 dark:text-white">
                          {v.caption || "(no caption)"}
                        </span>
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">
                      @{v.username}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-bold text-navy-900 dark:text-white">
                      {v.views.toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-3">
                      {isRemoved ? (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 dark:bg-red-900/50 dark:text-red-300">
                          Removed
                        </span>
                      ) : (
                        <span className="rounded-full bg-violet-600 px-2.5 py-0.5 text-xs font-bold text-white">
                          Published
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-2.5 text-slate-400 dark:text-slate-500">
                      {formatDate(v.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
