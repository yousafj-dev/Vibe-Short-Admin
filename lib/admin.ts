import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
  writeBatch,
  serverTimestamp,
  addDoc,
  deleteDoc,
  type Firestore,
} from "firebase/firestore";
import { COLLECTIONS } from "./firebase";
import {
  balancesFromTransactions,
  type VibeTx,
} from "./wallet";

// Every action in this file mirrors the VibeShort app's own
// admin flow (lib/services/firestore_service.dart, "Admin panel
// (Phase 4)"): same status vocabulary, same fields, same audit
// log writes. Do not invent new status values or fields here —
// the app reads exactly these.

export const WithdrawalStatus = {
  pendingReview: "pending_review",
  paid: "paid",
  rejected: "rejected",
} as const;

export const ReportStatus = {
  open: "open",
  resolved: "resolved",
  dismissed: "dismissed",
} as const;

/** The app's admin rule: vibeshort_users/{uid}.role == 'admin'. */
export async function isAdminUser(
  db: Firestore,
  uid: string,
): Promise<boolean> {
  const snap = await getDoc(doc(db, COLLECTIONS.users, uid));
  if (!snap.exists()) return false;
  return (snap.data().role ?? "user") === "admin";
}

export type AdminCheck =
  | { ok: true }
  | { ok: false; reason: "missing" }
  | { ok: false; reason: "not-admin"; role: string }
  | { ok: false; reason: "error"; errorCode: string; errorMessage: string };

/** Diagnostic version of isAdminUser: the exact same rule
 * (vibeshort_users/{uid}.role == 'admin'), but reports WHY the
 * check failed — profile doc missing, wrong role, or the
 * Firestore read itself erroring — so the login screen can show
 * the real cause instead of a generic failure. */
export async function checkAdminUser(
  db: Firestore,
  uid: string,
): Promise<AdminCheck> {
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.users, uid));
    if (!snap.exists()) return { ok: false, reason: "missing" };
    const role = (snap.data().role as string) ?? "user";
    if (role !== "admin") return { ok: false, reason: "not-admin", role };
    return { ok: true };
  } catch (err) {
    const e = err as { code?: string; message?: string };
    return {
      ok: false,
      reason: "error",
      errorCode: e?.code ?? "unknown",
      errorMessage: e?.message ?? String(err),
    };
  }
}

async function writeAudit(
  db: Firestore,
  adminId: string,
  action: string,
  targetType: string,
  targetId: string,
  reason = "",
) {
  await addDoc(collection(db, COLLECTIONS.auditLogs), {
    admin_id: adminId,
    action,
    target_type: targetType,
    target_id: targetId,
    reason,
    created_at: serverTimestamp(),
  });
}

function txFromDoc(id: string, d: Record<string, unknown>): VibeTx {
  return {
    id,
    userId: (d.user_id as string) ?? "",
    type: (d.type as string) ?? "",
    amount: typeof d.amount === "number" ? d.amount : 0,
    currency: (d.currency as string) ?? "PKR",
    status: (d.status as string) ?? "",
    idempotencyKey: (d.idempotency_key as string) ?? "",
    reference: (d.reference as string) ?? "",
  };
}

/** Recomputes a user's wallet cache from the full ledger and
 * stages the refresh inside the caller's batch — the app's
 * _refreshWalletCacheInBatch. */
async function refreshWalletCacheInBatch(
  db: Firestore,
  batch: ReturnType<typeof writeBatch>,
  uid: string,
  statusOverrides: Record<string, string> = {},
  prefetchedTxs?: VibeTx[],
) {
  const txs =
    prefetchedTxs ??
    (
      await getDocs(
        query(
          collection(db, COLLECTIONS.transactions),
          where("user_id", "==", uid),
        ),
      )
    ).docs.map((d) => txFromDoc(d.id, d.data() as Record<string, unknown>));
  const b = balancesFromTransactions(txs, statusOverrides);
  batch.set(
    doc(db, COLLECTIONS.wallets, uid),
    {
      user_id: uid,
      currency: "PKR",
      cached_pending: b.pending,
      cached_available: b.available,
      cached_paid: b.paid,
      updated_at: serverTimestamp(),
    },
    { merge: true },
  );
}

/** ALL ledger holds naming this request (capped read: more than
 * one is itself a forgery signal, so callers must see duplicates
 * instead of silently taking the first match). */
async function findWithdrawalHolds(db: Firestore, requestId: string) {
  const q = query(
    collection(db, COLLECTIONS.transactions),
    where("type", "==", "withdrawal"),
    where("reference", "==", requestId),
    limit(5),
  );
  const snap = await getDocs(q);
  return snap.docs;
}

// ---- Withdrawal verification (security audit, 26 Dec 2026) ----
// Approval used to flip request + first matching hold to 'paid'
// with NO check that the hold belonged to the requesting user,
// matched the requested amount, or that the ledger balance ever
// covered the payout — a forged request fronted by a tiny hold
// (or minted coin credits) looked exactly like a real one.
// Everything below runs BEFORE any write; a failed check throws
// with the reason and nothing is marked paid.

const EPS = 0.01;
const MIN_WITHDRAWAL_PKR = 500;
const MAX_WITHDRAWAL_PKR = 100000;

interface VerifiedWithdrawal {
  userId: string;
  amount: number;
  idempotencyKey: string;
}

function verifyRequestShape(
  current: Record<string, unknown>,
  strict: boolean,
): VerifiedWithdrawal {
  const userId = current.user_id;
  if (typeof userId !== "string" || userId === "") {
    throw new Error("Withdrawal request has no valid user_id. Not approved.");
  }
  const amount = current.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new Error("Withdrawal request amount is invalid. Not approved.");
  }
  if (strict && (amount < MIN_WITHDRAWAL_PKR || amount > MAX_WITHDRAWAL_PKR)) {
    throw new Error(
      `Withdrawal amount Rs ${amount} is outside the allowed ` +
        `Rs ${MIN_WITHDRAWAL_PKR}–${MAX_WITHDRAWAL_PKR} range. Not approved.`,
    );
  }
  const idempotencyKey = current.idempotency_key;
  if (strict && (typeof idempotencyKey !== "string" || idempotencyKey === "")) {
    throw new Error(
      "Withdrawal request has no idempotency key. Not approved.",
    );
  }
  return {
    userId,
    amount,
    idempotencyKey: typeof idempotencyKey === "string" ? idempotencyKey : "",
  };
}

/** The single hold for a request, verified against its owner.
 * With strictAmount (approval) the hold must also carry the exact
 * opposite amount and the same idempotency key as the request.
 * Rejection allows an amount mismatch so a forged request can
 * still be disposed of — but never flips another user's hold. */
async function verifiedHold(
  db: Firestore,
  requestId: string,
  req: VerifiedWithdrawal,
  strictAmount: boolean,
) {
  const holds = await findWithdrawalHolds(db, requestId);
  if (holds.length === 0) {
    if (strictAmount) {
      throw new Error("Ledger hold entry not found for this request.");
    }
    return null;
  }
  if (holds.length > 1) {
    throw new Error(
      `Found ${holds.length} ledger holds for this request — ` +
        "expected exactly one. Investigate manually; nothing changed.",
    );
  }
  const hold = holds[0];
  const h = hold.data() as Record<string, unknown>;
  if (h.user_id !== req.userId) {
    throw new Error(
      "Ledger hold belongs to a different user than the request. " +
        "Not approved; investigate manually.",
    );
  }
  if (h.status !== "pending") {
    throw new Error(
      `Ledger hold status is '${String(h.status)}', not 'pending'. ` +
        "Nothing changed.",
    );
  }
  if (strictAmount) {
    const holdAmount = h.amount;
    if (
      typeof holdAmount !== "number" ||
      !Number.isFinite(holdAmount) ||
      Math.abs(holdAmount + req.amount) > EPS
    ) {
      throw new Error(
        `Ledger hold amount (${String(holdAmount)}) does not match ` +
          `the requested Rs ${req.amount}. Not approved.`,
      );
    }
    if (h.idempotency_key !== req.idempotencyKey) {
      throw new Error(
        "Ledger hold idempotency key does not match the request. " +
          "Not approved.",
      );
    }
  }
  return hold;
}

/** Coin credits must look like credits the real app writes:
 * deterministic doc id, per-type amount cap, idempotency key ==
 * doc id, and daily totals inside the earning caps (check-in
 * Rs 1/day, watch Rs 5/day). Anything else counting towards the
 * balance is treated as minted and blocks approval until a human
 * has looked at the ledger. Legacy watch ids
 * (watch_{uid}_{day}_{videoId}, pre-slot build) are accepted but
 * still bounded by the Rs 5/day aggregate. */
function assertNoMintedCredits(txs: VibeTx[], userId: string) {
  const caps: Record<string, number> = {
    daily_checkin: 1,
    watch_reward: 0.2,
    referral_welcome: 5,
    referral_inviter: 10,
  };
  const checkinByDay = new Map<string, number>();
  const watchByDay = new Map<string, number>();
  const suspicious: string[] = [];
  for (const t of txs) {
    if (t.status !== "available" && t.status !== "pending") continue;
    if (t.type === "withdrawal") {
      if (!(t.amount < 0)) suspicious.push(t.id);
      continue;
    }
    const cap = caps[t.type];
    if (
      cap === undefined ||
      !(t.amount > 0) ||
      t.amount > cap + EPS ||
      t.currency !== "PKR" ||
      t.idempotencyKey !== t.id
    ) {
      suspicious.push(t.id);
      continue;
    }
    if (t.type === "daily_checkin") {
      const m = t.id.match(/^checkin_(.+)_(\d{8})$/);
      if (!m || m[1] !== userId) {
        suspicious.push(t.id);
        continue;
      }
      checkinByDay.set(m[2], (checkinByDay.get(m[2]) ?? 0) + t.amount);
    } else if (t.type === "watch_reward") {
      const m =
        t.id.match(/^watch_(.+)_(\d{8})_([1-9]|1\d|2[0-5])$/) ??
        t.id.match(/^watch_(.+)_(\d{8})_(.+)$/);
      if (!m || m[1] !== userId) {
        suspicious.push(t.id);
        continue;
      }
      watchByDay.set(m[2], (watchByDay.get(m[2]) ?? 0) + t.amount);
    } else {
      // referral_welcome / referral_inviter
      const prefix = t.type === "referral_welcome" ? "refwel_" : "refinv_";
      if (t.reference === "" || t.id !== prefix + t.reference) {
        suspicious.push(t.id);
      }
    }
  }
  for (const total of checkinByDay.values()) {
    if (total > 1 + EPS) suspicious.push("checkin daily total over Rs 1");
  }
  for (const total of watchByDay.values()) {
    if (total > 5 + EPS) suspicious.push("watch daily total over Rs 5");
  }
  if (suspicious.length > 0) {
    throw new Error(
      `Ledger contains ${suspicious.length} credit(s) that do not ` +
        `match real app earning (first: ${suspicious[0]}). ` +
        "Possible minted coins — not approved; review the ledger first.",
    );
  }
}

/** Mirrors FirestoreService.approveWithdrawal: request flips to
 * 'paid', its ledger hold flips to 'paid', wallet cache is
 * refreshed in the same batch, audit entry written. Idempotent:
 * an already-reviewed request is left untouched. */
export async function approveWithdrawal(
  db: Firestore,
  adminId: string,
  requestId: string,
  providerReference: string,
) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026): the
  // caller's vibeshort_users/{uid}.role is re-read here, so a
  // stale or tampered login-time check cannot approve a payout.
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  if (providerReference.trim() === "") {
    throw new Error(
      "Provider reference is required — only approve after the " +
        "money has actually been sent.",
    );
  }
  const reqRef = doc(db, COLLECTIONS.withdrawalRequests, requestId);
  const fresh = await getDoc(reqRef);
  if (!fresh.exists()) throw new Error("Request not found.");
  const current = fresh.data() as Record<string, unknown>;
  if (current.status !== WithdrawalStatus.pendingReview) return;
  // Owner / amount / hold verification (26 Dec 2026): exactly one
  // pending hold, same user, exact opposite amount, same key.
  const req = verifyRequestShape(current, true);
  const hold = await verifiedHold(db, requestId, req, true);
  if (!hold) throw new Error("Ledger hold entry not found for this request.");
  // Balance verification from the full ledger (never the wallet
  // cache): with this hold already deducted, available must not
  // be negative — i.e. real credits cover this payout and every
  // other pending hold. Minted-looking credits block approval.
  const txSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.transactions),
      where("user_id", "==", req.userId),
    ),
  );
  const txs = txSnap.docs.map((d) =>
    txFromDoc(d.id, d.data() as Record<string, unknown>),
  );
  assertNoMintedCredits(txs, req.userId);
  const balances = balancesFromTransactions(txs);
  if (balances.available < -EPS) {
    throw new Error(
      `Insufficient ledger balance: available is Rs ` +
        `${balances.available.toFixed(2)} after pending holds, ` +
        `so Rs ${req.amount} is not covered. Not approved.`,
    );
  }

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: WithdrawalStatus.paid,
    provider_reference: providerReference.trim(),
    reviewed_by: adminId,
    reviewed_at: serverTimestamp(),
  });
  batch.update(hold.ref, { status: "paid" });
  await refreshWalletCacheInBatch(
    db,
    batch,
    req.userId,
    { [hold.id]: "paid" },
    txs,
  );
  await batch.commit();
  await writeAudit(
    db,
    adminId,
    "withdrawal_approve",
    "withdrawal",
    requestId,
    `Provider reference: ${providerReference.trim()}`,
  );
}

/** Mirrors FirestoreService.rejectWithdrawal: request flips to
 * 'rejected' with the reason, the hold flips to 'rejected'
 * (releasing the funds), wallet cache refreshed, audit written.
 * Owner verification (26 Dec 2026): the hold must belong to the
 * requesting user — rejection must never release another user's
 * held funds. An amount mismatch or a missing hold does NOT block
 * rejection, so a forged request can always be disposed of. */
export async function rejectWithdrawal(
  db: Firestore,
  adminId: string,
  requestId: string,
  reason: string,
) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026): see
  // approveWithdrawal — the caller's role is re-read here.
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  if (reason.trim() === "") {
    throw new Error("A rejection reason is required (the user sees it).");
  }
  const reqRef = doc(db, COLLECTIONS.withdrawalRequests, requestId);
  const fresh = await getDoc(reqRef);
  if (!fresh.exists()) throw new Error("Request not found.");
  const current = fresh.data() as Record<string, unknown>;
  if (current.status !== WithdrawalStatus.pendingReview) return;
  const req = verifyRequestShape(current, false);
  const hold = await verifiedHold(db, requestId, req, false);

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: WithdrawalStatus.rejected,
    review_reason: reason.trim(),
    reviewed_by: adminId,
    reviewed_at: serverTimestamp(),
  });
  if (hold) batch.update(hold.ref, { status: "rejected" });
  await refreshWalletCacheInBatch(
    db,
    batch,
    req.userId,
    hold ? { [hold.id]: "rejected" } : {},
  );
  await batch.commit();
  await writeAudit(
    db,
    adminId,
    "withdrawal_reject",
    "withdrawal",
    requestId,
    reason.trim(),
  );
}

/** Mirrors FirestoreService.resolveReport. */
export async function resolveReport(
  db: Firestore,
  adminId: string,
  reportId: string,
  dismiss: boolean,
  reason: string,
) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026): see
  // approveWithdrawal — the caller's role is re-read here.
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  const status = dismiss ? ReportStatus.dismissed : ReportStatus.resolved;
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.reports, reportId), {
    status,
    resolution: reason,
    resolved_by: adminId,
    resolved_at: serverTimestamp(),
  });
  await batch.commit();
  await writeAudit(
    db,
    adminId,
    dismiss ? "report_dismiss" : "report_resolve",
    "report",
    reportId,
    reason,
  );
}

/** Mirrors FirestoreService.removeVideo: the video's
 * moderationStatus becomes 'removed' (it drops out of every
 * feed) and its open reports are resolved as actioned. */
export async function removeVideo(
  db: Firestore,
  adminId: string,
  videoId: string,
  reason: string,
) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026): see
  // approveWithdrawal — the caller's role is re-read here.
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.videos, videoId), {
    moderationStatus: "removed",
  });
  const openSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.reports),
      where("target_type", "==", "video"),
      where("target_id", "==", videoId),
      where("status", "==", ReportStatus.open),
    ),
  );
  for (const d of openSnap.docs) {
    batch.update(d.ref, {
      status: ReportStatus.resolved,
      resolution: `Video removed. ${reason}`.trim(),
      resolved_by: adminId,
      resolved_at: serverTimestamp(),
    });
  }
  await batch.commit();
  await writeAudit(db, adminId, "video_remove", "video", videoId, reason);
}

/** Hard-deletes a video document (Videos page action). */
export async function deleteVideoDoc(db: Firestore, adminId: string, videoId: string) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026).
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  await deleteDoc(doc(db, COLLECTIONS.videos, videoId));
}

/** Delete one comment (subcollection `vibeshort_videos/{videoId}/comments`).
 *  The app has no comment-delete of its own — this is the admin-side
 *  moderation action, with an audit entry, mirroring video removal. */
export async function deleteComment(
  db: Firestore,
  adminId: string,
  videoId: string,
  commentId: string,
  reason: string,
) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026).
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  await deleteDoc(
    doc(db, COLLECTIONS.videos, videoId, "comments", commentId),
  );
  await writeAudit(db, adminId, "comment_delete", "comment", commentId, reason);
}

/** Mirrors FirestoreService.suspendUser — the app's block
 * mechanism: status 'suspended' + recorded reason. A suspended
 * user sees the suspended screen in the app and cannot post. */
export async function suspendUser(
  db: Firestore,
  adminId: string,
  targetUid: string,
  reason: string,
) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026): see
  // approveWithdrawal — the caller's role is re-read here.
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  if (targetUid === adminId) {
    throw new Error("You cannot suspend your own admin account.");
  }
  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.users, targetUid),
    {
      status: "suspended",
      suspensionReason: reason,
      suspendedBy: adminId,
      suspendedAt: serverTimestamp(),
    },
    { merge: true },
  );
  await batch.commit();
  await writeAudit(db, adminId, "user_suspend", "user", targetUid, reason);
}

/** Mirrors FirestoreService.restoreUser. */
export async function restoreUser(
  db: Firestore,
  adminId: string,
  targetUid: string,
) {
  // Role re-check INSIDE the action (audit, 10 Dec 2026): see
  // approveWithdrawal — the caller's role is re-read here.
  if (!(await isAdminUser(db, adminId))) {
    throw new Error("Admin access required.");
  }
  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.users, targetUid),
    {
      status: "active",
      suspensionReason: "",
      restoredBy: adminId,
      restoredAt: serverTimestamp(),
    },
    { merge: true },
  );
  await batch.commit();
  await writeAudit(db, adminId, "user_restore", "user", targetUid);
}
