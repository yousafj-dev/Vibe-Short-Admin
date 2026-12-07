"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";
import {
  balancesFromTransactions,
  formatCoins,
  formatPkr,
  pkrToCoins,
  type VibeTx,
} from "@/lib/wallet";
import { toDate } from "@/lib/format";

/** Coin-credit ledger types (from the app's CoinRules — never invented). */
const EARN_TYPES = new Set([
  "referral_inviter",
  "referral_welcome",
  "daily_checkin",
  "watch_reward",
]);

const TX_LIMIT = 5000;

interface EarnerRow {
  uid: string;
  name: string;
  username: string;
  coinsEarned: number;
  coinsBalance: number;
  withdrawals: number;
  withdrawnRs: number;
}

type SortKey = "earned" | "balance" | "withdrawals" | "name";

/** User-side earnings, all from real Firestore data:
 *  wallet caches, withdrawal requests and the transaction ledger.
 *  Owner/AdMob revenue is NOT shown here — it lives in the AdMob
 *  account, not in Firestore. */
export default function EarningsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalHeldPkr, setTotalHeldPkr] = useState(0);
  const [totalPaidPkr, setTotalPaidPkr] = useState(0);
  const [totalPendingPkr, setTotalPendingPkr] = useState(0);
  const [totalEarnedCoins, setTotalEarnedCoins] = useState(0);
  const [txTruncated, setTxTruncated] = useState(false);
  const [trend, setTrend] = useState<{ label: string; coins: number }[]>([]);
  const [rows, setRows] = useState<EarnerRow[]>([]);
  const [sort, setSort] = useState<SortKey>("earned");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { db } = getFirebase();
      const [walletSnap, reqSnap, txSnap, userSnap] = await Promise.all([
        getDocs(
          query(collection(db, COLLECTIONS.wallets), limit(1000)),
        ),
        getDocs(
          query(collection(db, COLLECTIONS.withdrawalRequests), limit(500)),
        ),
        getDocs(
          query(
            collection(db, COLLECTIONS.transactions),
            orderBy("created_at", "desc"),
            limit(TX_LIMIT),
          ),
        ),
        getDocs(
          query(
            collection(db, COLLECTIONS.users),
            orderBy("createdAt", "desc"),
            limit(300),
          ),
        ),
      ]);

      // 1. Coins currently held in all user wallets (cached totals, PKR).
      let held = 0;
      walletSnap.docs.forEach((d) => {
        const data = d.data();
        held +=
          (typeof data.cached_available === "number"
            ? data.cached_available
            : 0) +
          (typeof data.cached_pending === "number" ? data.cached_pending : 0);
      });
      setTotalHeldPkr(held);

      // 2. Withdrawal requests: paid out + pending payout + per-user.
      let paid = 0;
      let pending = 0;
      const wdByUser = new Map<string, { count: number; rs: number }>();
      reqSnap.docs.forEach((d) => {
        const data = d.data();
        const amount = typeof data.amount === "number" ? data.amount : 0;
        const uid = (data.user_id as string) ?? "";
        const status = (data.status as string) ?? "";
        if (status === "paid") paid += amount;
        if (status === "pending_review") pending += amount;
        if (uid) {
          const cur = wdByUser.get(uid) ?? { count: 0, rs: 0 };
          cur.count += 1;
          if (status === "paid") cur.rs += amount;
          wdByUser.set(uid, cur);
        }
      });
      setTotalPaidPkr(paid);
      setTotalPendingPkr(pending);

      // 3. Transaction ledger: earning credits + per-user balances.
      setTxTruncated(txSnap.size >= TX_LIMIT);
      const txs: VibeTx[] = txSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: (data.user_id as string) ?? "",
          type: (data.type as string) ?? "",
          amount: typeof data.amount === "number" ? data.amount : 0,
          currency: (data.currency as string) ?? "PKR",
          status: (data.status as string) ?? "",
          idempotencyKey: (data.idempotency_key as string) ?? "",
          reference: (data.reference as string) ?? "",
        };
      });
      let earnedPkr = 0;
      const earnedByUser = new Map<string, number>();
      const txsByUser = new Map<string, VibeTx[]>();
      const perDay = new Map<string, number>();
      const now = new Date();
      const dayMs = 24 * 60 * 60 * 1000;
      const startOfRange = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 29,
      );
      txSnap.docs.forEach((d, i) => {
        const tx = txs[i];
        const data = d.data();
        if (!EARN_TYPES.has(tx.type)) return;
        if (tx.status !== "available" && tx.status !== "pending") return;
        earnedPkr += tx.amount;
        earnedByUser.set(tx.userId, (earnedByUser.get(tx.userId) ?? 0) + tx.amount);
        const created = toDate(data.created_at);
        if (created && created >= startOfRange) {
          const key = `${created.getFullYear()}-${created.getMonth()}-${created.getDate()}`;
          perDay.set(key, (perDay.get(key) ?? 0) + tx.amount);
        }
      });
      txs.forEach((tx) => {
        if (!tx.userId) return;
        const list = txsByUser.get(tx.userId) ?? [];
        list.push(tx);
        txsByUser.set(tx.userId, list);
      });
      setTotalEarnedCoins(pkrToCoins(earnedPkr));

      // Trend: coins earned per day, last 30 days (only from real
      // created_at timestamps; omitted below if no dated credits).
      const trendRows: { label: string; coins: number }[] = [];
      for (let i = 29; i >= 0; i--) {
        const day = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() - i,
        );
        const key = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
        trendRows.push({
          label: `${day.getDate()}/${day.getMonth() + 1}`,
          coins: pkrToCoins(perDay.get(key) ?? 0),
        });
      }
      setTrend(trendRows);

      // 4. Per-user table (every user with any earning/withdrawal).
      const names = new Map<string, { name: string; username: string }>();
      userSnap.docs.forEach((d) => {
        const data = d.data();
        names.set(d.id, {
          name: (data.displayName as string) ?? "",
          username: (data.username as string) ?? "",
        });
      });
      const uids = new Set<string>([
        ...earnedByUser.keys(),
        ...txsByUser.keys(),
        ...wdByUser.keys(),
      ]);
      const table: EarnerRow[] = [];
      uids.forEach((uid) => {
        const balances = balancesFromTransactions(txsByUser.get(uid) ?? []);
        const wd = wdByUser.get(uid) ?? { count: 0, rs: 0 };
        const info = names.get(uid);
        table.push({
          uid,
          name: info?.name ?? "",
          username: info?.username ?? "",
          coinsEarned: pkrToCoins(earnedByUser.get(uid) ?? 0),
          coinsBalance: pkrToCoins(balances.available + balances.pending),
          withdrawals: wd.count,
          withdrawnRs: wd.rs,
        });
      });
      setRows(table);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load earnings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sorted = useMemo(() => {
    const copy = [...rows];
    switch (sort) {
      case "earned":
        return copy.sort((a, b) => b.coinsEarned - a.coinsEarned);
      case "balance":
        return copy.sort((a, b) => b.coinsBalance - a.coinsBalance);
      case "withdrawals":
        return copy.sort((a, b) => b.withdrawnRs - a.withdrawnRs);
      case "name":
        return copy.sort((a, b) =>
          (a.name || a.username).localeCompare(b.name || b.username),
        );
    }
  }, [rows, sort]);

  const trendMax = Math.max(1, ...trend.map((t) => t.coins));
  const trendHasData = trend.some((t) => t.coins > 0);

  if (loading) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
        Loading earnings…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        <button
          onClick={load}
          className="mt-4 rounded-xl bg-gradient-to-r from-[#853beb] to-[#a66bff] px-4 py-2 text-sm font-semibold text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  const stats = [
    {
      label: "Coins in user wallets",
      value: formatCoins(pkrToCoins(totalHeldPkr)),
      sub: `Rs value ${formatPkr(totalHeldPkr)} · 1,000 coins = Rs 100`,
    },
    {
      label: "Total coins ever earned",
      value: formatCoins(totalEarnedCoins),
      sub: "Watch, check-in & referral credits from the ledger",
    },
    {
      label: "Total paid out",
      value: formatPkr(totalPaidPkr),
      sub: "Approved withdrawal requests",
    },
    {
      label: "Pending payout",
      value: formatPkr(totalPendingPkr),
      sub: "Requests awaiting review",
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600"
          >
            <div className="text-xs font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              {s.label}
            </div>
            <div className="mt-1 text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
              {s.value}
            </div>
            <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              {s.sub}
            </div>
          </div>
        ))}
      </div>

      <p className="rounded-2xl bg-white px-5 py-3.5 text-sm text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
        App ki apni aamdani AdMob account me dikhti hai — yahan sirf users
        ki earning hai.
      </p>

      {trendHasData && (
        <section className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
          <h2 className="text-base font-extrabold tracking-tight text-navy-900 dark:text-white">
            Coins earned per day
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
            Last 30 days, from dated ledger credits.
          </p>
          <div className="mt-4 flex h-32 items-end gap-[3px]">
            {trend.map((t) => (
              <div
                key={t.label}
                title={`${t.label}: ${formatCoins(t.coins)} coins`}
                className="flex-1 rounded-t bg-gradient-to-t from-[#853beb] to-[#a66bff]"
                style={{ height: `${Math.max(2, (t.coins / trendMax) * 100)}%` }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-slate-400 dark:text-slate-500">
            <span>{trend[0]?.label}</span>
            <span>today</span>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-100 px-5 py-4 dark:border-night-600">
          <div>
            <h2 className="text-base font-bold text-navy-900 dark:text-white">
              Earnings by user
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
              {rows.length} users with earnings or withdrawals. Wallet totals
              are the cached values refreshed on every wallet write.
              {txTruncated
                ? " Ledger read capped at the latest 5,000 transactions."
                : ""}
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            Sort by
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="rounded-lg bg-lav-100 px-2.5 py-2 text-sm font-semibold text-navy-900 outline-none dark:bg-night-600 dark:text-white"
            >
              <option value="earned">Most earned</option>
              <option value="balance">Highest balance</option>
              <option value="withdrawals">Most withdrawn</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
        </div>
        {sorted.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No earnings recorded yet — no user has earned coins so far.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-violet-100 text-xs uppercase tracking-wide text-slate-400 dark:border-night-600 dark:text-slate-500">
                  <th className="px-5 py-3 font-bold">User</th>
                  <th className="px-3 py-3 text-right font-bold">Coins earned</th>
                  <th className="px-3 py-3 text-right font-bold">Balance</th>
                  <th className="px-3 py-3 text-right font-bold">Withdrawals</th>
                  <th className="px-5 py-3 text-right font-bold">Withdrawn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-100 dark:divide-night-600">
                {sorted.map((r) => (
                  <tr
                    key={r.uid}
                    className="transition hover:bg-lav-100 dark:hover:bg-night-600"
                  >
                    <td className="px-5 py-3">
                      <Link
                        href={`/users/${r.uid}`}
                        className="font-semibold text-navy-900 hover:text-violet-700 dark:text-white dark:hover:text-violet-300"
                      >
                        {r.name || `@${r.username || "user"}`}
                      </Link>
                      <div className="text-xs text-slate-400 dark:text-slate-500">
                        @{r.username || "user"}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-navy-900 dark:text-white">
                      {formatCoins(r.coinsEarned)}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-navy-900 dark:text-white">
                      {formatCoins(r.coinsBalance)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600 dark:text-slate-300">
                      {r.withdrawals}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-navy-900 dark:text-white">
                      {formatPkr(r.withdrawnRs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
