// Full user detail — everything the panel knows about one user,
// all real Firestore data, read-only except the existing
// Suspend / Restore actions (same lib/admin.ts flow as the Users
// page). Sections: profile, wallet (ledger-computed balances),
// transactions, videos, referrals/team, withdrawal requests and
// reports involving the user.

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  collection,
  query,
  where,
  limit,
  getDocs,
  getDoc,
  doc,
} from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";
import { suspendUser, restoreUser } from "@/lib/admin";
import {
  balancesFromTransactions,
  formatCoins,
  formatPkr,
  pkrToCoins,
  type VibeTx,
} from "@/lib/wallet";
import { formatDate, formatRelative, toDate } from "@/lib/format";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import VideoThumb from "@/components/VideoThumb";
import { ArrowLeftIcon, UsersIcon } from "@/components/icons";

interface UserDetail {
  uid: string;
  displayName: string;
  username: string;
  photoUrl: string;
  bio: string;
  email: string;
  role: string;
  status: string;
  suspensionReason: string;
  referralCode: string;
  createdAt: unknown;
}

interface TxRow extends VibeTx {
  createdAt: unknown;
}

interface VideoRow {
  id: string;
  caption: string;
  views: number;
  likes: number;
  commentCount: number;
  moderationStatus: string;
  thumbnailUrl: string;
  createdAt: unknown;
}

interface ReferralRow {
  id: string;
  referredUserId: string;
  referredLabel: string;
  code: string;
  qualificationStatus: string;
  createdAt: unknown;
}

interface WithdrawalRow {
  id: string;
  amount: number;
  payoutMethod: string;
  payoutAccount: string;
  status: string;
  createdAt: unknown;
  reviewedAt: unknown;
  providerReference: string;
  reviewReason: string;
}

interface ReportRow {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: string;
  resolution: string;
  createdAt: unknown;
  direction: "filed by" | "against";
}

function txFromDoc(id: string, d: Record<string, unknown>): TxRow {
  return {
    id,
    userId: (d.user_id as string) ?? "",
    type: (d.type as string) ?? "",
    amount: typeof d.amount === "number" ? d.amount : 0,
    currency: (d.currency as string) ?? "PKR",
    status: (d.status as string) ?? "",
    idempotencyKey: (d.idempotency_key as string) ?? "",
    reference: (d.reference as string) ?? "",
    createdAt: d.created_at,
  };
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50">
      <h2 className="text-base font-extrabold tracking-tight text-navy-900 dark:text-white">
        {title}
      </h2>
      {note && (
        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
          {note}
        </p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function UserDetailPage() {
  const params = useParams();
  const uid = (params?.uid as string) ?? "";
  const { profile } = useAuth();
  const [user, setUser] = useState<UserDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [txs, setTxs] = useState<TxRow[] | null>(null);
  const [videos, setVideos] = useState<VideoRow[] | null>(null);
  const [referrals, setReferrals] = useState<ReferralRow[] | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[] | null>(
    null,
  );
  const [reports, setReports] = useState<ReportRow[] | null>(null);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [doneMsg, setDoneMsg] = useState("");

  const load = useCallback(async () => {
    const { db } = getFirebase();
    const userSnap = await getDoc(doc(db, COLLECTIONS.users, uid));
    if (!userSnap.exists()) {
      setNotFound(true);
      return;
    }
    const d = userSnap.data() as Record<string, unknown>;
    setUser({
      uid,
      displayName: (d.displayName as string) ?? "",
      username: (d.username as string) ?? "",
      photoUrl: (d.photoUrl as string) ?? "",
      bio: (d.bio as string) ?? "",
      email: (d.email as string) ?? "",
      role: (d.role as string) ?? "user",
      status: (d.status as string) ?? "active",
      suspensionReason: (d.suspensionReason as string) ?? "",
      referralCode: (d.referralCode as string) ?? "",
      createdAt: d.createdAt,
    });

    const [txSnap, vidSnap, refSnap, wdSnap, repBySnap, repAgainstSnap] =
      await Promise.all([
        getDocs(
          query(
            collection(db, COLLECTIONS.transactions),
            where("user_id", "==", uid),
            limit(100),
          ),
        ),
        getDocs(
          query(
            collection(db, COLLECTIONS.videos),
            where("uid", "==", uid),
            limit(100),
          ),
        ),
        getDocs(
          query(
            collection(db, "vibeshort_referrals"),
            where("referrer_id", "==", uid),
            limit(100),
          ),
        ),
        getDocs(
          query(
            collection(db, COLLECTIONS.withdrawalRequests),
            where("user_id", "==", uid),
            limit(50),
          ),
        ),
        getDocs(
          query(
            collection(db, COLLECTIONS.reports),
            where("reporter_id", "==", uid),
            limit(50),
          ),
        ),
        getDocs(
          query(
            collection(db, COLLECTIONS.reports),
            where("target_owner_id", "==", uid),
            limit(50),
          ),
        ),
      ]);

    const txList = txSnap.docs
      .map((x) => txFromDoc(x.id, x.data() as Record<string, unknown>))
      .sort(
        (a, b) =>
          (toDate(b.createdAt)?.getTime() ?? 0) -
          (toDate(a.createdAt)?.getTime() ?? 0),
      );
    setTxs(txList);

    const vidList: VideoRow[] = vidSnap.docs
      .map((x) => {
        const vd = x.data() as Record<string, unknown>;
        return {
          id: x.id,
          caption: (vd.caption as string) ?? "",
          views: (vd.views as number) ?? 0,
          likes: (vd.likes as number) ?? 0,
          commentCount: (vd.commentCount as number) ?? 0,
          moderationStatus: (vd.moderationStatus as string) ?? "active",
          thumbnailUrl: (vd.thumbnailUrl as string) ?? "",
          createdAt: vd.createdAt,
        };
      })
      .sort(
        (a, b) =>
          (toDate(b.createdAt)?.getTime() ?? 0) -
          (toDate(a.createdAt)?.getTime() ?? 0),
      );
    setVideos(vidList);

    const refList: ReferralRow[] = await Promise.all(
      refSnap.docs.map(async (x) => {
        const rd = x.data() as Record<string, unknown>;
        const referredId = (rd.referred_user_id as string) ?? "";
        let label = referredId;
        try {
          const u = await getDoc(doc(db, COLLECTIONS.users, referredId));
          if (u.exists()) {
            const ud = u.data() as Record<string, unknown>;
            label =
              (ud.displayName as string) ||
              ((ud.username as string) ? `@${ud.username}` : "") ||
              (ud.email as string) ||
              referredId;
          }
        } catch {
          /* keep the uid as the label */
        }
        return {
          id: x.id,
          referredUserId: referredId,
          referredLabel: label,
          code: (rd.code as string) ?? "",
          qualificationStatus:
            (rd.qualification_status as string) ?? "pending",
          createdAt: rd.created_at,
        };
      }),
    );
    refList.sort(
      (a, b) =>
        (toDate(b.createdAt)?.getTime() ?? 0) -
        (toDate(a.createdAt)?.getTime() ?? 0),
    );
    setReferrals(refList);

    const wdList: WithdrawalRow[] = wdSnap.docs
      .map((x) => {
        const wd = x.data() as Record<string, unknown>;
        return {
          id: x.id,
          amount: (wd.amount as number) ?? 0,
          payoutMethod: (wd.payout_method as string) ?? "",
          payoutAccount: (wd.payout_account as string) ?? "",
          status: (wd.status as string) ?? "pending_review",
          createdAt: wd.created_at,
          reviewedAt: wd.reviewed_at,
          providerReference: (wd.provider_reference as string) ?? "",
          reviewReason: (wd.review_reason as string) ?? "",
        };
      })
      .sort(
        (a, b) =>
          (toDate(b.createdAt)?.getTime() ?? 0) -
          (toDate(a.createdAt)?.getTime() ?? 0),
      );
    setWithdrawals(wdList);

    const seen = new Set<string>();
    const repList: ReportRow[] = [];
    const pushReport = (x: { id: string; data: () => Record<string, unknown> }, direction: "filed by" | "against") => {
      if (seen.has(x.id)) return;
      seen.add(x.id);
      const rd = x.data();
      repList.push({
        id: x.id,
        reporterId: (rd.reporter_id as string) ?? "",
        targetType: (rd.target_type as string) ?? "",
        targetId: (rd.target_id as string) ?? "",
        reason: (rd.reason as string) ?? "",
        status: (rd.status as string) ?? "open",
        resolution: (rd.resolution as string) ?? "",
        createdAt: rd.created_at,
        direction,
      });
    };
    repBySnap.forEach((x) =>
      pushReport({ id: x.id, data: () => x.data() as Record<string, unknown> }, "filed by"),
    );
    repAgainstSnap.forEach((x) =>
      pushReport({ id: x.id, data: () => x.data() as Record<string, unknown> }, "against"),
    );
    repList.sort(
      (a, b) =>
        (toDate(b.createdAt)?.getTime() ?? 0) -
        (toDate(a.createdAt)?.getTime() ?? 0),
    );
    setReports(repList);
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Could not load this user."),
    );
  }, [uid, load]);

  // Wallet balances computed from the transaction ledger — the
  // ledger is the source of truth; the wallet doc is only a cache.
  const balances = txs ? balancesFromTransactions(txs) : null;

  const displayName =
    user?.displayName ||
    (user?.username ? `@${user.username}` : "User");

  return (
    <div>
      <Link
        href="/users"
        className="inline-flex items-center gap-1.5 text-sm font-bold text-violet-600 hover:text-violet-500 dark:text-violet-400"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        All users
      </Link>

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
      {notFound && (
        <div className="mt-6 rounded-3xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:text-slate-400 dark:ring-violet-900/50">
          No user found with this id.
        </div>
      )}

      {!user && !notFound && !error && (
        <p className="mt-6 text-slate-500 dark:text-slate-400">Loading…</p>
      )}

      {user && (
        <div className="mt-4 space-y-4">
          {/* Profile */}
          <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                {user.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.photoUrl}
                    alt=""
                    className="h-16 w-16 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-purple-500 text-2xl font-extrabold text-white">
                    {(displayName.replace("@", "").charAt(0) || "U").toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                      {displayName}
                    </span>
                    {user.role === "admin" && (
                      <span className="rounded-full bg-navy-800 px-2.5 py-0.5 text-xs font-bold text-white dark:bg-violet-600">
                        ADMIN
                      </span>
                    )}
                    {user.status === "suspended" ? (
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 dark:bg-red-900/50 dark:text-red-300">
                        Suspended
                      </span>
                    ) : (
                      <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800 dark:bg-green-900/50 dark:text-green-300">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {user.username ? `@${user.username} · ` : ""}
                    {user.email || "no email stored"}
                  </div>
                  {user.bio && (
                    <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {user.bio}
                    </div>
                  )}
                  <div className="mt-2 space-y-0.5 text-xs text-slate-400 dark:text-slate-500">
                    <div>Joined {formatDate(user.createdAt)}</div>
                    <div className="break-all">UID: {user.uid}</div>
                    {user.referralCode && (
                      <div>Referral code: {user.referralCode}</div>
                    )}
                  </div>
                  {user.status === "suspended" && user.suspensionReason && (
                    <div className="mt-2 text-sm font-medium text-red-600 dark:text-red-400">
                      Suspension reason: {user.suspensionReason}
                    </div>
                  )}
                </div>
              </div>
              {user.role !== "admin" &&
                (user.status === "suspended" ? (
                  <button
                    onClick={() => setRestoreOpen(true)}
                    className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-500"
                  >
                    Restore
                  </button>
                ) : (
                  <button
                    onClick={() => setSuspendOpen(true)}
                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
                  >
                    Suspend
                  </button>
                ))}
            </div>
          </section>

          {/* Wallet */}
          <Section
            title="Wallet"
            note="Balances computed from the transaction ledger (the source of truth). 1,000 coins = Rs 100."
          >
            {balances ? (
              <div className="grid grid-cols-3 gap-3 text-center">
                {[
                  { label: "Available", pkr: balances.available },
                  { label: "Pending", pkr: balances.pending },
                  { label: "Paid out", pkr: balances.paid },
                ].map((b) => (
                  <div
                    key={b.label}
                    className="rounded-2xl bg-lav-50 px-3 py-3 ring-1 ring-violet-100 dark:bg-navy-900 dark:ring-violet-900/50"
                  >
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {b.label}
                    </div>
                    <div className="mt-1 text-lg font-extrabold text-navy-900 dark:text-white">
                      {formatCoins(pkrToCoins(b.pkr))} coins
                    </div>
                    <div className="text-xs font-semibold text-violet-600 dark:text-violet-400">
                      {formatPkr(b.pkr)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                Loading…
              </p>
            )}
          </Section>

          {/* Transactions */}
          <Section
            title={`Transactions (${txs ? txs.length : "…"})`}
            note="Latest 20 from the ledger, newest first."
          >
            {!txs ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                Loading…
              </p>
            ) : txs.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                No transactions yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3 text-right">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Reference</th>
                      <th className="py-2">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {txs.slice(0, 20).map((t) => (
                      <tr
                        key={t.id}
                        className="border-t border-violet-50 dark:border-violet-900/40"
                      >
                        <td className="py-2 pr-3 font-semibold text-navy-900 dark:text-white">
                          {t.type || "—"}
                        </td>
                        <td className="py-2 pr-3 text-right font-bold text-navy-900 dark:text-white">
                          {t.amount > 0 ? "+" : ""}
                          {formatCoins(t.amount)} coins
                        </td>
                        <td className="py-2 pr-3">
                          <span className="rounded-full bg-lav-100 px-2.5 py-0.5 text-xs font-bold text-violet-700 dark:bg-navy-700 dark:text-violet-300">
                            {t.status || "—"}
                          </span>
                        </td>
                        <td className="max-w-[140px] truncate py-2 pr-3 text-slate-500 dark:text-slate-400">
                          {t.reference || "—"}
                        </td>
                        <td className="whitespace-nowrap py-2 text-slate-400 dark:text-slate-500">
                          {formatRelative(t.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {/* Videos */}
          <Section
            title={`Videos (${videos ? videos.length : "…"})`}
            note="Everything this user uploaded, newest first."
          >
            {!videos ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                Loading…
              </p>
            ) : videos.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                No videos yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {videos.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-start gap-3 rounded-2xl bg-lav-50 p-3 ring-1 ring-violet-100 dark:bg-navy-900 dark:ring-violet-900/50"
                  >
                    <VideoThumb
                      src={v.thumbnailUrl}
                      className="h-14 w-20"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-navy-900 dark:text-white">
                          {v.caption || "(no caption)"}
                        </span>
                        {v.moderationStatus === "removed" && (
                          <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-900/50 dark:text-red-300">
                            Removed
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {v.views.toLocaleString()} views ·{" "}
                        {v.likes.toLocaleString()} likes ·{" "}
                        {v.commentCount.toLocaleString()} comments
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500">
                        {formatDate(v.createdAt)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Referrals / team */}
          <Section
            title={`Referrals — team (${referrals ? referrals.length : "…"})`}
            note="People who signed up with this user's referral code."
          >
            {!referrals ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                Loading…
              </p>
            ) : referrals.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                No referrals yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {referrals.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-lav-50 px-4 py-3 ring-1 ring-violet-100 dark:bg-navy-900 dark:ring-violet-900/50"
                  >
                    <Link
                      href={`/users/${r.referredUserId}`}
                      className="font-bold text-navy-900 hover:text-violet-600 dark:text-white dark:hover:text-violet-400"
                    >
                      {r.referredLabel}
                    </Link>
                    <span className="flex items-center gap-2 text-xs">
                      <span className="text-slate-400 dark:text-slate-500">
                        Code {r.code || "—"}
                      </span>
                      <span className="rounded-full bg-lav-100 px-2.5 py-0.5 font-bold text-violet-700 dark:bg-navy-700 dark:text-violet-300">
                        {r.qualificationStatus}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500">
                        {formatRelative(r.createdAt)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* Withdrawals */}
          <Section
            title={`Withdrawal requests (${withdrawals ? withdrawals.length : "…"})`}
            note="Newest first. Approve / reject from the Withdrawals page."
          >
            {!withdrawals ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                Loading…
              </p>
            ) : withdrawals.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                No withdrawal requests.
              </p>
            ) : (
              <ul className="space-y-2">
                {withdrawals.map((w) => (
                  <li
                    key={w.id}
                    className="rounded-2xl bg-lav-50 px-4 py-3 ring-1 ring-violet-100 dark:bg-navy-900 dark:ring-violet-900/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-navy-900 dark:text-white">
                        {formatPkr(w.amount)} ({formatCoins(pkrToCoins(w.amount))}{" "}
                        coins) · {w.payoutMethod || "—"}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          w.status === "paid"
                            ? "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300"
                            : w.status === "rejected"
                              ? "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                        }`}
                      >
                        {w.status}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Account: {w.payoutAccount || "—"} · Requested{" "}
                      {formatDate(w.createdAt)}
                      {w.reviewedAt
                        ? ` · Reviewed ${formatDate(w.reviewedAt)}`
                        : ""}
                    </div>
                    {w.providerReference && (
                      <div className="text-xs text-slate-400 dark:text-slate-500">
                        Provider reference: {w.providerReference}
                      </div>
                    )}
                    {w.reviewReason && (
                      <div className="text-xs text-red-500 dark:text-red-400">
                        Reject reason: {w.reviewReason}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* Reports */}
          <Section
            title={`Reports (${reports ? reports.length : "…"})`}
            note="Reports filed by this user and reports against this user."
          >
            {!reports ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                Loading…
              </p>
            ) : reports.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">
                No reports involving this user.
              </p>
            ) : (
              <ul className="space-y-2">
                {reports.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-2xl bg-lav-50 px-4 py-3 ring-1 ring-violet-100 dark:bg-navy-900 dark:ring-violet-900/50"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-navy-50 px-2 py-0.5 text-xs font-bold uppercase text-navy-800 dark:bg-navy-700 dark:text-slate-200">
                        {r.direction}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          r.status === "open"
                            ? "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                            : r.status === "resolved"
                              ? "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300"
                              : "bg-slate-200 text-slate-600 dark:bg-navy-700 dark:text-slate-300"
                        }`}
                      >
                        {r.status}
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        {formatRelative(r.createdAt)}
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm font-semibold text-navy-900 dark:text-white">
                      {r.reason || "No reason given"}
                    </div>
                    <div className="text-xs text-slate-400 dark:text-slate-500">
                      Target: {r.targetType || "item"} · {r.targetId}
                    </div>
                    {r.resolution && (
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Decision: {r.resolution}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}

      <ConfirmDialog
        open={suspendOpen}
        title="Suspend this user"
        body={
          user && (
            <>
              Suspend <strong>{displayName}</strong>? They will see the
              suspended screen in the app and will not be able to post until
              restored.
            </>
          )
        }
        confirmLabel="Suspend user"
        danger
        inputLabel="Reason (recorded on the account)"
        inputPlaceholder="e.g. Repeated spam uploads"
        inputRequired
        onCancel={() => setSuspendOpen(false)}
        onConfirm={async (reason) => {
          if (!profile || !user) return;
          const { db } = getFirebase();
          await suspendUser(db, profile.uid, user.uid, reason);
          setSuspendOpen(false);
          setDoneMsg("User suspended.");
          setUser({ ...user, status: "suspended", suspensionReason: reason });
        }}
      />
      <ConfirmDialog
        open={restoreOpen}
        title="Restore this user"
        body={
          user && (
            <>
              Restore <strong>{displayName}</strong>? Their account becomes
              active again.
            </>
          )
        }
        confirmLabel="Restore user"
        onCancel={() => setRestoreOpen(false)}
        onConfirm={async () => {
          if (!profile || !user) return;
          const { db } = getFirebase();
          await restoreUser(db, profile.uid, user.uid);
          setRestoreOpen(false);
          setDoneMsg("User restored.");
          setUser({ ...user, status: "active", suspensionReason: "" });
        }}
      />
    </div>
  );
}
