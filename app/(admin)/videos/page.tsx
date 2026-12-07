"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  collection,
  query,
  limit,
  getDocs,
} from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";
import { deleteVideoDoc, removeVideo } from "@/lib/admin";
import { formatDate, toDate } from "@/lib/format";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import VideoThumb from "@/components/VideoThumb";

interface Video {
  id: string;
  caption: string;
  username: string;
  uid: string;
  videoUrl: string;
  thumbnailUrl: string;
  likes: number;
  views: number;
  commentCount: number;
  moderationStatus: string;
  createdAt: unknown;
}

export default function VideosPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Video[] | null>(null);
  const [error, setError] = useState("");
  const [removeTarget, setRemoveTarget] = useState<Video | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Video | null>(null);
  const [doneMsg, setDoneMsg] = useState("");

  const load = useCallback(async () => {
    const { db } = getFirebase();
    const snap = await getDocs(
      query(collection(db, COLLECTIONS.videos), limit(300)),
    );
    const list: Video[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        caption: (data.caption as string) ?? "",
        username: (data.username as string) ?? "user",
        uid: (data.uid as string) ?? "",
        videoUrl: (data.videoUrl as string) ?? "",
        thumbnailUrl: (data.thumbnailUrl as string) ?? "",
        likes: (data.likes as number) ?? 0,
        views: (data.views as number) ?? 0,
        commentCount: (data.commentCount as number) ?? 0,
        moderationStatus: (data.moderationStatus as string) ?? "active",
        createdAt: data.createdAt,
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
      setError(e instanceof Error ? e.message : "Could not load videos."),
    );
  }, [load]);

  return (
    <div>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        “Remove” is the app&apos;s moderation action (the video leaves every
        feed but the record stays). “Delete” erases the video document
        completely and cannot be undone.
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
        <div className="mt-6 rounded-3xl bg-white p-8 text-center text-slate-500 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:text-slate-400 dark:ring-violet-900/50">
          No videos yet.
        </div>
      )}
      <div className="mt-5 space-y-3">
        {rows?.map((v) => (
          <div
            key={v.id}
            className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <VideoThumb src={v.thumbnailUrl} className="h-14 w-20" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-bold text-navy-900 dark:text-white">
                    {v.caption || "(no caption)"}
                  </span>
                  {v.moderationStatus === "removed" && (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 dark:bg-red-900/50 dark:text-red-300">
                      Removed
                    </span>
                  )}
                </div>
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  by{" "}
                  {v.uid ? (
                    <Link
                      href={`/users/${v.uid}`}
                      className="font-semibold text-violet-600 hover:text-violet-500 dark:text-violet-400"
                    >
                      @{v.username}
                    </Link>
                  ) : (
                    `@${v.username}`
                  )}{" "}
                  · {v.views.toLocaleString()} views ·{" "}
                  {v.likes.toLocaleString()} likes ·{" "}
                  {v.commentCount.toLocaleString()} comments
                </div>
                <div className="text-xs text-slate-400 dark:text-slate-500">
                  Uploaded {formatDate(v.createdAt)} · {v.id}
                </div>
                {v.videoUrl && (
                  <a
                    href={v.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-semibold text-navy-700 underline dark:text-violet-300"
                  >
                    Open video file
                  </a>
                )}
              </div>
              <div className="flex gap-2">
                {v.moderationStatus !== "removed" && (
                  <button
                    onClick={() => setRemoveTarget(v)}
                    className="rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/30"
                  >
                    Remove
                  </button>
                )}
                <button
                  onClick={() => setDeleteTarget(v)}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={!!removeTarget}
        title="Remove this video"
        body={
          removeTarget && (
            <>
              Remove <strong>{removeTarget.caption || "(no caption)"}</strong>{" "}
              from every feed? Its open reports are resolved too. The record
              stays in the database.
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
          await removeVideo(db, profile.uid, removeTarget.id, reason);
          setRemoveTarget(null);
          setDoneMsg("Video removed.");
          await load();
        }}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this video permanently"
        body={
          deleteTarget && (
            <>
              Delete <strong>{deleteTarget.caption || "(no caption)"}</strong>{" "}
              completely? The video document is erased from the database and
              this cannot be undone. (The video file itself lives on
              Cloudinary and is not touched.)
            </>
          )
        }
        confirmLabel="Delete permanently"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const { db } = getFirebase();
          await deleteVideoDoc(db, deleteTarget.id);
          setDeleteTarget(null);
          setDoneMsg("Video deleted.");
          await load();
        }}
      />
    </div>
  );
}
