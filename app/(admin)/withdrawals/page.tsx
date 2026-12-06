"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  pending_review: "bg-amber-100 text-amber-800",
  paid: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-700",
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

  return (
    <div>
      <h1 className="text-2xl font-extrabold text-navy-900">Withdrawals</h1>
      <p className="mt-1 text-sm text-slate-600">
        {rows
          ? `${pendingCount} request(s) waiting for review. Approving marks the request paid and settles its ledger hold; rejecting releases the held coins back to the user — the same flow as the in-app admin panel.`
          : "Loading…"}
      </p>
      {doneMsg && (
        <p className="mt-4 rounded-lg bg-green-50 px-4 py-3 font-medium text-green-800">
          {doneMsg}
        </p>
      )}
      {error && (
        <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 font-medium text-red-700">
          {error}
        </p>
      )}
      {rows && rows.length === 0 && (
        <div className="mt-6 rounded-2xl bg-white p-8 text-center text-slate-500 shadow-sm ring-1 ring-slate-200">
          No withdrawal requests yet.
        </div>
      )}
      <div className="mt-5 space-y-3">
        {rows?.map((r) => (
          <div
            key={r.id}
            className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-bold text-navy-900">{r.userLabel}</div>
                <div className="text-xs text-slate-400">{r.userId}</div>
                <div className="mt-2 text-sm text-slate-600">
                  <span className="font-semibold text-navy-900">
                    {formatPkr(r.amount)}
                  </span>{" "}
                  ({formatCoins(pkrToCoins(r.amount))} coins) ·{" "}
                  {r.payoutMethod}
                </div>
                <div className="text-sm text-slate-600">
                  Account title:{" "}
                  <span className="font-medium">{r.payoutAccountTitle || "—"}</span>
                </div>
                <div className="text-sm text-slate-600">
                  Account: <span className="font-medium">{r.payoutAccount}</span>
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  Requested {formatDate(r.createdAt)}
                  {r.reviewedAt ? ` · Reviewed ${formatDate(r.reviewedAt)}` : ""}
                </div>
                {r.providerReference && (
                  <div className="text-xs text-slate-400">
                    Provider reference: {r.providerReference}
                  </div>
                )}
                {r.reviewReason && (
                  <div className="text-xs text-red-500">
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
                      className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-500"
                    >
                      Approve (paid)
                    </button>
                    <button
                      onClick={() => setRejectTarget(r)}
                      className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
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
