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
) {
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.transactions), where("user_id", "==", uid)),
  );
  const txs = snap.docs.map((d) =>
    txFromDoc(d.id, d.data() as Record<string, unknown>),
  );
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

async function findWithdrawalHold(db: Firestore, requestId: string) {
  const q = query(
    collection(db, COLLECTIONS.transactions),
    where("type", "==", "withdrawal"),
    where("reference", "==", requestId),
    limit(1),
  );
  const snap = await getDocs(q);
  return snap.empty ? null : snap.docs[0];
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
  const reqRef = doc(db, COLLECTIONS.withdrawalRequests, requestId);
  const fresh = await getDoc(reqRef);
  if (!fresh.exists()) throw new Error("Request not found.");
  const current = fresh.data();
  if (current.status !== WithdrawalStatus.pendingReview) return;
  const hold = await findWithdrawalHold(db, requestId);
  if (!hold) throw new Error("Ledger hold entry not found for this request.");

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: WithdrawalStatus.paid,
    provider_reference: providerReference,
    reviewed_by: adminId,
    reviewed_at: serverTimestamp(),
  });
  batch.update(hold.ref, { status: "paid" });
  await refreshWalletCacheInBatch(db, batch, current.user_id as string, {
    [hold.id]: "paid",
  });
  await batch.commit();
  await writeAudit(
    db,
    adminId,
    "withdrawal_approve",
    "withdrawal",
    requestId,
    `Provider reference: ${providerReference}`,
  );
}

/** Mirrors FirestoreService.rejectWithdrawal: request flips to
 * 'rejected' with the reason, the hold flips to 'rejected'
 * (releasing the funds), wallet cache refreshed, audit written. */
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
  const reqRef = doc(db, COLLECTIONS.withdrawalRequests, requestId);
  const fresh = await getDoc(reqRef);
  if (!fresh.exists()) throw new Error("Request not found.");
  const current = fresh.data();
  if (current.status !== WithdrawalStatus.pendingReview) return;
  const hold = await findWithdrawalHold(db, requestId);
  if (!hold) throw new Error("Ledger hold entry not found for this request.");

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: WithdrawalStatus.rejected,
    review_reason: reason,
    reviewed_by: adminId,
    reviewed_at: serverTimestamp(),
  });
  batch.update(hold.ref, { status: "rejected" });
  await refreshWalletCacheInBatch(db, batch, current.user_id as string, {
    [hold.id]: "rejected",
  });
  await batch.commit();
  await writeAudit(db, adminId, "withdrawal_reject", "withdrawal", requestId, reason);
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
