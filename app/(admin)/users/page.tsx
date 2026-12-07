"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection,
  query,
  limit,
  getDocs,
} from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";
import { suspendUser, restoreUser } from "@/lib/admin";
import { formatCoins, formatPkr, pkrToCoins } from "@/lib/wallet";
import { formatDate, toDate } from "@/lib/format";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";

interface AppUser {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  role: string;
  status: string;
  suspensionReason: string;
  createdAt: unknown;
  availablePkr: number;
  pendingPkr: number;
}

export default function UsersPage() {
  const { profile } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AppUser[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"newest" | "name" | "coins">("newest");
  const [page, setPage] = useState(1);
  const [suspendTarget, setSuspendTarget] = useState<AppUser | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<AppUser | null>(null);
  const [doneMsg, setDoneMsg] = useState("");

  const load = useCallback(async () => {
    const { db } = getFirebase();
    const [userSnap, walletSnap] = await Promise.all([
      getDocs(query(collection(db, COLLECTIONS.users), limit(300))),
      getDocs(query(collection(db, COLLECTIONS.wallets), limit(1000))),
    ]);
    const wallets = new Map<string, { available: number; pending: number }>();
    walletSnap.forEach((d) => {
      wallets.set(d.id, {
        available: (d.data().cached_available as number) ?? 0,
        pending: (d.data().cached_pending as number) ?? 0,
      });
    });
    const list: AppUser[] = userSnap.docs.map((d) => {
      const data = d.data();
      const w = wallets.get(d.id);
      return {
        uid: d.id,
        displayName: (data.displayName as string) ?? "",
        username: (data.username as string) ?? "",
        email: (data.email as string) ?? "",
        role: (data.role as string) ?? "user",
        status: (data.status as string) ?? "active",
        suspensionReason: (data.suspensionReason as string) ?? "",
        createdAt: data.createdAt,
        availablePkr: w?.available ?? 0,
        pendingPkr: w?.pending ?? 0,
      };
    });
    list.sort(
      (a, b) =>
        (toDate(b.createdAt)?.getTime() ?? 0) -
        (toDate(a.createdAt)?.getTime() ?? 0),
    );
    setRows(list);
  }, []);

  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Could not load users."),
    );
  }, [load]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const q = search.trim().toLowerCase();
    const list = q
      ? rows.filter(
          (u) =>
            u.displayName.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.uid.toLowerCase().includes(q),
        )
      : [...rows];
    switch (sort) {
      case "name":
        return list.sort((a, b) =>
          (a.displayName || a.username).localeCompare(
            b.displayName || b.username,
          ),
        );
      case "coins":
        return list.sort(
          (a, b) => b.availablePkr + b.pendingPkr - (a.availablePkr + a.pendingPkr),
        );
      default:
        return list.sort(
          (a, b) =>
            (toDate(b.createdAt)?.getTime() ?? 0) -
            (toDate(a.createdAt)?.getTime() ?? 0),
        );
    }
  }, [rows, search, sort]);

  const PAGE_SIZE = 20;
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const paged = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  return (
    <div>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Suspending is the app&apos;s own block: a suspended user sees the
        suspended screen in the app and cannot post. The reason is recorded
        on the account. Tap a user to see their full details.
      </p>
      {doneMsg && (
        <p className="mt-4 rounded-2xl bg-green-50 px-4 py-3 font-medium text-green-800 ring-1 ring-green-100 dark:bg-green-900/30 dark:text-green-300 dark:ring-green-900/50">
          {doneMsg}
        </p>
      )}
      {error && (
        <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 font-medium text-red-700 ring-1 ring-red-100 dark:bg-red-900/30 dark:text-red-300 dark:ring-red-900/50">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search by name, username, email or uid…"
          className="w-full max-w-md flex-1 rounded-xl border border-violet-200 bg-white px-3 py-2.5 text-navy-900 shadow-soft outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-night-600 dark:bg-night-700 dark:text-white"
        />
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          Sort by
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as "newest" | "name" | "coins");
              setPage(1);
            }}
            className="rounded-lg bg-white px-2.5 py-2.5 text-sm font-semibold text-navy-900 shadow-soft ring-1 ring-violet-200 outline-none dark:bg-night-700 dark:text-white dark:ring-night-600"
          >
            <option value="newest">Newest first</option>
            <option value="name">Name A–Z</option>
            <option value="coins">Most coins</option>
          </select>
        </label>
      </div>
      {rows && filtered.length === 0 && (
        <div className="mt-6 rounded-2xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
          No users match.
        </div>
      )}
      <div className="mt-5 space-y-3">
        {paged.map((u) => (
          <div
            key={u.uid}
            onClick={() => router.push(`/users/${u.uid}`)}
            className="cursor-pointer rounded-2xl bg-white p-5 shadow-card ring-1 ring-violet-100 transition hover:ring-violet-300 dark:bg-night-700 dark:ring-night-600 dark:hover:ring-violet-600"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-navy-900 dark:text-white">
                    {u.displayName || (u.username ? `@${u.username}` : "User")}
                  </span>
                  {u.role === "admin" && (
                    <span className="rounded-full bg-navy-800 px-2.5 py-0.5 text-xs font-bold text-white dark:bg-violet-600">
                      ADMIN
                    </span>
                  )}
                  {u.status === "suspended" ? (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 dark:bg-red-900/50 dark:text-red-300">
                      Suspended
                    </span>
                  ) : (
                    <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800 dark:bg-green-900/50 dark:text-green-300">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  {u.username ? `@${u.username} · ` : ""}
                  {u.email || "no email stored"}
                </div>
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  Wallet:{" "}
                  <span className="font-semibold">
                    {formatCoins(pkrToCoins(u.availablePkr))} coins
                  </span>{" "}
                  available ({formatPkr(u.availablePkr)})
                  {u.pendingPkr > 0 &&
                    ` · ${formatCoins(pkrToCoins(u.pendingPkr))} coins pending`}
                </div>
                <div className="text-xs text-slate-400 dark:text-slate-500">
                  Joined {formatDate(u.createdAt)} · {u.uid}
                </div>
                {u.status === "suspended" && u.suspensionReason && (
                  <div className="text-xs text-red-500 dark:text-red-400">
                    Reason: {u.suspensionReason}
                  </div>
                )}
                <div className="mt-1 text-xs font-bold text-violet-600 dark:text-violet-400">
                  View details →
                </div>
              </div>
              {u.role !== "admin" &&
                (u.status === "suspended" ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setRestoreTarget(u);
                    }}
                    className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-500"
                  >
                    Restore
                  </button>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSuspendTarget(u);
                    }}
                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
                  >
                    Suspend
                  </button>
                ))}
            </div>
          </div>
        ))}
      </div>

      {pageCount > 1 && (
        <div className="mt-5 flex items-center justify-between rounded-2xl bg-white px-5 py-3 text-sm shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
          <span className="font-medium text-slate-500 dark:text-slate-400">
            Page {safePage} of {pageCount} · {filtered.length} users
          </span>
          <div className="flex gap-2">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
              className="rounded-lg bg-lav-100 px-3 py-1.5 font-bold text-navy-900 disabled:opacity-40 dark:bg-night-600 dark:text-white"
            >
              ← Prev
            </button>
            <button
              disabled={safePage >= pageCount}
              onClick={() => setPage(safePage + 1)}
              className="rounded-lg bg-lav-100 px-3 py-1.5 font-bold text-navy-900 disabled:opacity-40 dark:bg-night-600 dark:text-white"
            >
              Next →
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!suspendTarget}
        title="Suspend this user"
        body={
          suspendTarget && (
            <>
              Suspend <strong>{suspendTarget.displayName || suspendTarget.username}</strong>?
              They will see the suspended screen in the app and will not be
              able to post until restored.
            </>
          )
        }
        confirmLabel="Suspend user"
        danger
        inputLabel="Reason (recorded on the account)"
        inputPlaceholder="e.g. Repeated spam uploads"
        inputRequired
        onCancel={() => setSuspendTarget(null)}
        onConfirm={async (reason) => {
          if (!profile || !suspendTarget) return;
          const { db } = getFirebase();
          await suspendUser(db, profile.uid, suspendTarget.uid, reason);
          setSuspendTarget(null);
          setDoneMsg("User suspended.");
          await load();
        }}
      />
      <ConfirmDialog
        open={!!restoreTarget}
        title="Restore this user"
        body={
          restoreTarget && (
            <>
              Restore <strong>{restoreTarget.displayName || restoreTarget.username}</strong>?
              Their account becomes active again.
            </>
          )
        }
        confirmLabel="Restore user"
        onCancel={() => setRestoreTarget(null)}
        onConfirm={async () => {
          if (!profile || !restoreTarget) return;
          const { db } = getFirebase();
          await restoreUser(db, profile.uid, restoreTarget.uid);
          setRestoreTarget(null);
          setDoneMsg("User restored.");
          await load();
        }}
      />
    </div>
  );
}
