"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  type DocumentData,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { deleteComment } from "@/lib/admin";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import VideoThumb from "@/components/VideoThumb";
import { formatRelative } from "@/lib/format";

interface CommentRow {
  id: string;
  videoId: string;
  videoCaption: string;
  videoThumb: string | null;
  uid: string;
  username: string;
  text: string;
  createdAt: Date;
}

const PAGE_SIZE = 100;

/** Comments moderation — every comment in the app lives as a
 *  subcollection under its video (`vibeshort_videos/{id}/comments`),
 *  so this reads them with a collectionGroup query. Delete is the
 *  admin moderation action (audit-logged); there is no hide/restore
 *  state in the app to mirror. */
export default function CommentsPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<CommentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CommentRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { db } = getFirebase();
      const snap = await getDocs(
        // NOTE: no orderBy here — a collectionGroup query with
        // orderBy needs a composite collection-group index that
        // does not exist in this project. Fetch unordered and
        // sort client-side below instead.
        query(collectionGroup(db, "comments"), limit(PAGE_SIZE)),
      );
      // Resolve each comment's parent video for its caption/thumbnail.
      const videoIds = [...new Set(snap.docs.map((d) => d.ref.parent.parent?.id).filter(Boolean) as string[])];
      const captions = new Map<string, { caption: string; thumbnailUrl: string | null }>();
      await Promise.all(
        videoIds.map(async (vid) => {
          const v = await getDoc(doc(db, "vibeshort_videos", vid));
          const data = v.data();
          captions.set(vid, {
            caption: (data?.caption as string) ?? "",
            thumbnailUrl: (data?.thumbnailUrl as string) ?? null,
          });
        }),
      );
      setRows(
        snap.docs
          .map((d) => {
            const data: DocumentData = d.data();
            const videoId = d.ref.parent.parent?.id ?? "";
            const video = captions.get(videoId);
            const raw = data.createdAt;
            const createdAt =
              raw && typeof raw.toDate === "function"
                ? raw.toDate()
                : raw instanceof Date
                  ? raw
                  : typeof raw === "number"
                    ? new Date(raw)
                    : new Date(0);
            return {
              id: d.id,
              videoId,
              videoCaption: video?.caption ?? "",
              videoThumb: video?.thumbnailUrl ?? null,
              uid: (data.uid as string) ?? "",
              username: (data.username as string) ?? "user",
              text: (data.text as string) ?? "",
              createdAt,
            };
          })
          // Client-side newest-first sort (see the query note above).
          // Comments without a date fall back to epoch, so they land last.
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load comments.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const confirmDelete = async () => {
    if (!deleting || !profile?.uid) return;
    setBusy(true);
    try {
      const { db } = getFirebase();
      await deleteComment(
        db,
        profile.uid,
        deleting.videoId,
        deleting.id,
        "Removed by admin from Comments",
      );
      setRows((rs) => rs.filter((r) => r.id !== deleting.id));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:text-slate-400 dark:ring-night-600">
        Loading comments…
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

  return (
    <div className="rounded-2xl bg-white shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
      <div className="border-b border-violet-100 px-5 py-4 dark:border-night-600">
        <h2 className="text-base font-bold text-navy-900 dark:text-white">
          All comments
        </h2>
        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
          Latest {rows.length} comments across all videos. Deleting a comment
          removes it for everyone and is recorded in the audit log.
        </p>
      </div>
      {rows.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No comments yet.
        </div>
      ) : (
        <ul className="divide-y divide-violet-100 dark:divide-night-600">
          {rows.map((row) => (
            <li key={`${row.videoId}-${row.id}`} className="flex gap-3 px-5 py-3.5">
              <VideoThumb
                src={row.videoThumb ?? ""}
                className="h-14 w-10 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  {row.uid ? (
                    <Link
                      href={`/users/${row.uid}`}
                      className="text-sm font-bold text-navy-900 hover:text-violet-700 dark:text-white dark:hover:text-violet-300"
                    >
                      @{row.username}
                    </Link>
                  ) : (
                    <span className="text-sm font-bold text-navy-900 dark:text-white">
                      @{row.username}
                    </span>
                  )}
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    on “{row.videoCaption ? row.videoCaption.slice(0, 50) : "(no caption)"}”
                    {row.videoCaption.length > 50 ? "…" : ""}
                  </span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    {formatRelative(row.createdAt)}
                  </span>
                </div>
                <p className="mt-1 break-words text-sm text-slate-700 dark:text-slate-200">
                  {row.text}
                </p>
              </div>
              <button
                onClick={() => setDeleting(row)}
                className="min-h-[48px] shrink-0 self-start rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-100 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this comment?"
        body={
          deleting
            ? `“${deleting.text.slice(0, 120)}${deleting.text.length > 120 ? "…" : ""}” by @${deleting.username} will be removed for everyone. This cannot be undone.`
            : ""
        }
        confirmLabel={busy ? "Deleting…" : "Delete comment"}
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
