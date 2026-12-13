"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  collection,
  query,
  limit,
  getDocs,
  getDoc,
  doc,
} from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";
import { approveWithdrawal, rejectWithdrawal } from "@/lib/admin";
import { formatCoins, formatPkr, pkrToCoins } from "@/lib/wallet";
import { formatDate, toDate } from "@/lib/format";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";

interface Withdrawal {
  id: string;
  userId: string;
  userLabel: string;
  amount: number;
  payoutMethod: string;
  payoutAccount: string;
  payoutAccountTitle: string;
  status: string;
  createdAt: unknown;
  reviewedAt: unknown;
  providerReference: string;
  reviewReason: string;
}

const STATUS_STYLES: Record<string, string> = {
  pending_review:
    "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300",
  paid: "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300",
  rejected: "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
};

const STATUS_LABELS: Record<string, string> = {
  pending_review: "Pending review",
  paid: "Paid",
  rejected: "Rejected",
};

export default function WithdrawalsPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Withdrawal[] | null>(null);
  const [error, setError] = useState("");
  const [approveTarget, setApproveTarget] = useState<Withdrawal | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Withdrawal | null>(null);
  const [doneMsg, setDoneMsg] = useState("");

  const load = useCallback(async () => {
    const { db } = getFirebase();
    const snap = await getDocs(
      query(collection(db, COLLECTIONS.withdrawalRequests), limit(200)),
    );
    const list: Withdrawal[] = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        const userId = (data.user_id as string) ?? "";
        let userLabel = userId;
        try {
          const u = await getDoc(doc(db, COLLECTIONS.users, userId));
          if (u.exists()) {
            const ud = u.data();
            userLabel =
              (ud.displayName as string) ||
              (ud.username ? `@${ud.username}` : "") ||
              userId;
          }
        } catch {
          /* keep the uid as the label */
        }
        return {
          id: d.id,
          userId,
          userLabel,
          amount: (data.amount as number) ?? 0,
          payoutMethod: (data.payout_method as string) ?? "",
          payoutAccount: (data.payout_account as string) ?? "",
          payoutAccountTitle: (data.payout_account_title as string) ?? "",
          status: (data.status as string) ?? "pending_review",
          createdAt: data.created_at,
          reviewedAt: data.reviewed_at,
          providerReference: (data.provider_reference as string) ?? "",
          reviewReason: (data.review_reason as string) ?? "",
        };
      }),
    );
    // Pending review first, then newest — same as the app.
    list.sort((a, b) => {
      const ap = a.status === "pending_review";
      const bp = b.status === "pending_review";
      if (ap !== bp) return ap ? -1 : 1;
      return (toDate(b.createdAt)?.getTime() ?? 0) - (toDate(a.createdAt)?.getTime() ?? 0);
    });
    setRows(list);
  }, []);

  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Could not load withdrawals."),
    );
  }, [load]);

  const pendingCount = useMemo(
    () => rows?.filter((r) => r.status === "pending_review").length ?? 0,
    [rows],
  );

  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    if (!rows) return [];
    return statusFilter === "all"
      ? rows
      : rows.filter((r) => r.status === statusFilter);
  }, [rows, statusFilter]);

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
        {rows
          ? `${pendingCount} request(s) waiting for review. Approving marks the request paid and settles its ledger hold; rejecting releases the held coins back to the user — the same flow as the in-app admin panel.`
          : "Loading…"}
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
      {rows && rows.length === 0 && (
        <div className="mt-6 rounded-2xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
          No withdrawal requests yet.
        </div>
      )}
      {rows && rows.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {(
            [
              ["all", "All"],
              ["pending_review", "Pending review"],
              ["paid", "Paid"],
              ["rejected", "Rejected"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => {
                setStatusFilter(value);
                setPage(1);
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition ${
                statusFilter === value
                  ? "bg-gradient-to-r from-[#853beb] to-[#a66bff] text-white shadow-glow"
                  : "bg-white text-slate-500 ring-1 ring-violet-100 hover:text-navy-900 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600 dark:hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-sm font-medium text-slate-400 dark:text-slate-500">
            {filtered.length} of {rows.length} requests
          </span>
        </div>
      )}
      {rows && filtered.length === 0 && (
        <div className="mt-6 rounded-2xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
          No requests with this status.
        </div>
      )}
      <div className="mt-5 space-y-3">
        {paged.map((r) => (
          <div
            key={r.id}
            className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Link
                  href={`/users/${r.userId}`}
                  className="font-bold text-navy-900 hover:text-violet-600 dark:text-white dark:hover:text-violet-400"
                >
                  {r.userLabel}
                </Link>
                <div className="text-xs text-slate-400 dark:text-slate-500">{r.userId}</div>
                <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-navy-900 dark:text-white">
                    {formatPkr(r.amount)}
                  </span>{" "}
                  ({formatCoins(pkrToCoins(r.amount))} coins) ·{" "}
                  {r.payoutMethod}
                </div>
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  Account title:{" "}
                  <span className="font-medium">{r.payoutAccountTitle || "—"}</span>
                </div>
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  Account: <span className="font-medium">{r.payoutAccount}</span>
                </div>
                <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                  Requested {formatDate(r.createdAt)}
                  {r.reviewedAt ? ` · Reviewed ${formatDate(r.reviewedAt)}` : ""}
                </div>
                {r.providerReference && (
                  <div className="text-xs text-slate-400 dark:text-slate-500">
                    Provider reference: {r.providerReference}
                  </div>
                )}
                {r.reviewReason && (
                  <div className="text-xs text-red-500 dark:text-red-400">
                    Reject reason: {r.reviewReason}
                  </div>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLES[r.status] ?? "bg-slate-100 text-slate-600"}`}
                >
                  {STATUS_LABELS[r.status] ?? r.status}
                </span>
                {r.status === "pending_review" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => setApproveTarget(r)}
                      className="min-h-[48px] rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-500"
                    >
                      Approve (paid)
                    </button>
                    <button
                      onClick={() => setRejectTarget(r)}
                      className="min-h-[48px] rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {pageCount > 1 && (
        <div className="mt-5 flex items-center justify-between rounded-2xl bg-white px-5 py-3 text-sm shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
          <span className="font-medium text-slate-500 dark:text-slate-400">
            Page {safePage} of {pageCount} · {filtered.length} requests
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
        open={!!approveTarget}
        title="Approve withdrawal"
        body={
          approveTarget && (
            <>
              Pay <strong>{formatPkr(approveTarget.amount)}</strong> to{" "}
              <strong>{approveTarget.userLabel}</strong> via{" "}
              {approveTarget.payoutMethod} ({approveTarget.payoutAccount}).
              Only approve after you have actually sent the money.
            </>
          )
        }
        confirmLabel="Mark as paid"
        inputLabel="Provider reference (transaction id from Easypaisa/JazzCash/bank)"
        inputPlaceholder="e.g. the transaction id of your payment"
        onCancel={() => setApproveTarget(null)}
        onConfirm={async (ref) => {
          if (!profile || !approveTarget) return;
          const { db } = getFirebase();
          await approveWithdrawal(db, profile.uid, approveTarget.id, ref);
          setApproveTarget(null);
          setDoneMsg("Withdrawal marked as paid.");
          await load();
        }}
      />
      <ConfirmDialog
        open={!!rejectTarget}
        title="Reject withdrawal"
        body={
          rejectTarget && (
            <>
              Reject the <strong>{formatPkr(rejectTarget.amount)}</strong>{" "}
              request from <strong>{rejectTarget.userLabel}</strong>? The held
              coins go back to the user&apos;s available balance.
            </>
          )
        }
        confirmLabel="Reject request"
        danger
        inputLabel="Reason (the user sees this in the app)"
        inputPlaceholder="e.g. Account number looks incorrect"
        inputRequired
        onCancel={() => setRejectTarget(null)}
        onConfirm={async (reason) => {
          if (!profile || !rejectTarget) return;
          const { db } = getFirebase();
          await rejectWithdrawal(db, profile.uid, rejectTarget.id, reason);
          setRejectTarget(null);
          setDoneMsg("Withdrawal rejected; held coins released.");
          await load();
        }}
      />
    </div>
  );
}
