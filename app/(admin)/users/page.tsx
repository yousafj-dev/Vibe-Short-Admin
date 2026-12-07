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
    if (!q) return rows;
    return rows.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q),
    );
  }, [rows, search]);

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
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name, username, email or uid…"
        className="mt-5 w-full max-w-md rounded-xl border border-violet-200 bg-white px-3 py-2.5 text-navy-900 shadow-soft outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-violet-900 dark:bg-navy-800 dark:text-white"
      />
      {rows && filtered.length === 0 && (
        <div className="mt-6 rounded-3xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:text-slate-400 dark:ring-violet-900/50">
          No users match.
        </div>
      )}
      <div className="mt-5 space-y-3">
        {filtered.map((u) => (
          <div
            key={u.uid}
            onClick={() => router.push(`/users/${u.uid}`)}
            className="cursor-pointer rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 transition hover:ring-violet-300 dark:bg-navy-800 dark:ring-violet-900/50 dark:hover:ring-violet-600"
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
