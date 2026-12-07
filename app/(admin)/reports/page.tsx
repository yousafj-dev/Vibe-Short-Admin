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
import { resolveReport, removeVideo } from "@/lib/admin";
import { formatDate, toDate } from "@/lib/format";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";

interface Report {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  targetOwnerId: string;
  reason: string;
  status: string;
  resolution: string;
  createdAt: unknown;
  targetLabel: string;
}

const STATUS_STYLES: Record<string, string> = {
  open: "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
  resolved:
    "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300",
  dismissed:
    "bg-slate-200 text-slate-600 dark:bg-night-600 dark:text-slate-300",
};

export default function ReportsPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Report[] | null>(null);
  const [error, setError] = useState("");
  const [resolveTarget, setResolveTarget] = useState<{
    report: Report;
    dismiss: boolean;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Report | null>(null);
  const [doneMsg, setDoneMsg] = useState("");

  const load = useCallback(async () => {
    const { db } = getFirebase();
    const snap = await getDocs(
      query(collection(db, COLLECTIONS.reports), limit(300)),
    );
    const list: Report[] = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        const targetType = (data.target_type as string) ?? "";
        const targetId = (data.target_id as string) ?? "";
        let targetLabel = targetId;
        try {
          if (targetType === "video") {
            const v = await getDoc(doc(db, COLLECTIONS.videos, targetId));
            if (v.exists()) {
              targetLabel =
                (v.data().caption as string) || "(video with no caption)";
            }
          } else if (targetType === "user") {
            const u = await getDoc(doc(db, COLLECTIONS.users, targetId));
            if (u.exists()) {
              const ud = u.data();
              targetLabel =
                (ud.displayName as string) ||
                (ud.username ? `@${ud.username}` : "") ||
                targetId;
            }
          }
        } catch {
          /* keep the id as the label */
        }
        return {
          id: d.id,
          reporterId: (data.reporter_id as string) ?? "",
          targetType,
          targetId,
          targetOwnerId: (data.target_owner_id as string) ?? "",
          reason: (data.reason as string) ?? "",
          status: (data.status as string) ?? "open",
          resolution: (data.resolution as string) ?? "",
          createdAt: data.created_at,
          targetLabel,
        };
      }),
    );
    // Open first, then newest — same as the app.
    list.sort((a, b) => {
      const ao = a.status === "open";
      const bo = b.status === "open";
      if (ao !== bo) return ao ? -1 : 1;
      return (toDate(b.createdAt)?.getTime() ?? 0) - (toDate(a.createdAt)?.getTime() ?? 0);
    });
    setRows(list);
  }, []);

  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Could not load reports."),
    );
  }, [load]);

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
        Reports sent from inside the app. Resolving or dismissing records your
        decision; removing a video takes it out of every feed and resolves
        its open reports.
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
          No reports yet.
        </div>
      )}
      {rows && rows.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {(
            [
              ["all", "All"],
              ["open", "Open"],
              ["resolved", "Resolved"],
              ["dismissed", "Dismissed"],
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
            {filtered.length} of {rows.length} reports
          </span>
        </div>
      )}
      {rows && filtered.length === 0 && (
        <div className="mt-6 rounded-2xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
          No reports with this status.
        </div>
      )}
      <div className="mt-5 space-y-3">
        {paged.map((r) => (
          <div
            key={r.id}
            className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-navy-50 px-2 py-0.5 text-xs font-bold uppercase text-navy-800 dark:bg-night-600 dark:text-slate-200">
                    {r.targetType || "item"}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[r.status] ?? "bg-slate-100 text-slate-600 dark:bg-night-600 dark:text-slate-300"}`}
                  >
                    {r.status}
                  </span>
                </div>
                <div className="mt-2 truncate font-bold text-navy-900 dark:text-white">
                  {r.targetLabel}
                </div>
                <div className="text-xs text-slate-400 dark:text-slate-500">
                  Target id: {r.targetId} · Owner:{" "}
                  {r.targetOwnerId ? (
                    <Link
                      href={`/users/${r.targetOwnerId}`}
                      className="font-semibold text-violet-600 hover:text-violet-500 dark:text-violet-400"
                    >
                      {r.targetOwnerId}
                    </Link>
                  ) : (
                    "—"
                  )}{" "}
                  · Reporter:{" "}
                  {r.reporterId ? (
                    <Link
                      href={`/users/${r.reporterId}`}
                      className="font-semibold text-violet-600 hover:text-violet-500 dark:text-violet-400"
                    >
                      {r.reporterId}
                    </Link>
                  ) : (
                    "—"
                  )}
                </div>
                <div className="mt-2 text-sm text-slate-700 dark:text-slate-200">
                  Reason: <span className="font-medium">{r.reason || "—"}</span>
                </div>
                {r.resolution && (
                  <div className="text-sm text-slate-500 dark:text-slate-400">
                    Decision: {r.resolution}
                  </div>
                )}
                <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                  Reported {formatDate(r.createdAt)}
                </div>
              </div>
              {r.status === "open" && (
                <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
                  {r.targetType === "video" && (
                    <button
                      onClick={() => setRemoveTarget(r)}
                      className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
                    >
                      Remove video
                    </button>
                  )}
                  <button
                    onClick={() => setResolveTarget({ report: r, dismiss: false })}
                    className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-500"
                  >
                    Resolve
                  </button>
                  <button
                    onClick={() => setResolveTarget({ report: r, dismiss: true })}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-night-600"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {pageCount > 1 && (
        <div className="mt-5 flex items-center justify-between rounded-2xl bg-white px-5 py-3 text-sm shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
          <span className="font-medium text-slate-500 dark:text-slate-400">
            Page {safePage} of {pageCount} · {filtered.length} reports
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
        open={!!resolveTarget}
        title={resolveTarget?.dismiss ? "Dismiss report" : "Resolve report"}
        body={
          resolveTarget && (
            <>
              {resolveTarget.dismiss
                ? "Dismiss this report as not a problem? The reported content stays as it is."
                : "Mark this report resolved? Use this when you have reviewed the content and taken any needed action."}
            </>
          )
        }
        confirmLabel={resolveTarget?.dismiss ? "Dismiss" : "Resolve"}
        danger={resolveTarget?.dismiss}
        inputLabel="Decision note"
        inputPlaceholder="Short note for the audit trail"
        onCancel={() => setResolveTarget(null)}
        onConfirm={async (reason) => {
          if (!profile || !resolveTarget) return;
          const { db } = getFirebase();
          await resolveReport(
            db,
            profile.uid,
            resolveTarget.report.id,
            resolveTarget.dismiss,
            reason,
          );
          setResolveTarget(null);
          setDoneMsg("Report updated.");
          await load();
        }}
      />
      <ConfirmDialog
        open={!!removeTarget}
        title="Remove this video"
        body={
          removeTarget && (
            <>
              Remove <strong>{removeTarget.targetLabel}</strong> from the
              app? It disappears from every feed, and all open reports about
              it are resolved. This is the app&apos;s own moderation action.
            </>
          )
        }
        confirmLabel="Remove video"
        danger
        inputLabel="Reason"
        inputPlaceholder="Why is this video being removed?"
        inputRequired
        onCancel={() => setRemoveTarget(null)}
        onConfirm={async (reason) => {
          if (!profile || !removeTarget) return;
          const { db } = getFirebase();
          await removeVideo(db, profile.uid, removeTarget.targetId, reason);
          setRemoveTarget(null);
          setDoneMsg("Video removed and its reports resolved.");
          await load();
        }}
      />
    </div>
  );
}
