"use client";

import { useEffect, useState } from "react";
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

interface Stats {
  users: number;
  videos: number;
  openReports: number;
  pendingWithdrawals: number;
  views: number;
  walletAvailablePkr: number;
  walletPendingPkr: number;
  walletDocs: number;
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

        // Total views, summed over a bounded slice (same approach
        // as the app's adminDashboardTotals).
        let views = 0;
        const videoSnap = await getDocs(query(videosCol, limit(500)));
        videoSnap.forEach((d) => {
          views += (d.data().views as number) ?? 0;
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
        });
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not load the dashboard.",
        );
      }
    })();
  }, []);

  const cards = stats
    ? [
        { label: "Total users", value: stats.users.toLocaleString() },
        { label: "Total videos", value: stats.videos.toLocaleString() },
        {
          label: "Pending withdrawals",
          value: stats.pendingWithdrawals.toLocaleString(),
          accent: stats.pendingWithdrawals > 0,
        },
        {
          label: "Open reports",
          value: stats.openReports.toLocaleString(),
          accent: stats.openReports > 0,
        },
        {
          label: "Total video views",
          value: stats.views.toLocaleString(),
          note: "summed over the latest 500 videos",
        },
        {
          label: "Coins in user wallets (available)",
          value: formatCoins(
            pkrToCoins(stats.walletAvailablePkr + stats.walletPendingPkr),
          ),
          note: `${formatPkr(stats.walletAvailablePkr)} available + ${formatPkr(stats.walletPendingPkr)} pending, across ${stats.walletDocs} wallets`,
        },
      ]
    : [];

  return (
    <div>
      <h1 className="text-2xl font-extrabold text-navy-900">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-600">
        Live numbers from the VibeShort app data. Nothing here is estimated.
      </p>
      {error && (
        <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 font-medium text-red-700">
          {error}
        </p>
      )}
      {!stats && !error && (
        <p className="mt-6 text-slate-500">Loading…</p>
      )}
      {stats && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <div
              key={c.label}
              className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
            >
              <div className="text-sm font-semibold text-slate-500">
                {c.label}
              </div>
              <div
                className={`mt-1 text-3xl font-extrabold ${
                  c.accent ? "text-red-600" : "text-navy-900"
                }`}
              >
                {c.value}
              </div>
              {c.note && (
                <div className="mt-1 text-xs text-slate-400">{c.note}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
