"use client";

import { useCallback, useEffect, useState } from "react";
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

interface Video {
  id: string;
  caption: string;
  username: string;
  uid: string;
  videoUrl: string;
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
      <h1 className="text-2xl font-extrabold text-navy-900">Videos</h1>
      <p className="mt-1 text-sm text-slate-600">
        “Remove” is the app&apos;s moderation action (the video leaves every
        feed but the record stays). “Delete” erases the video document
        completely and cannot be undone.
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
          No videos yet.
        </div>
      )}
      <div className="mt-5 space-y-3">
        {rows?.map((v) => (
          <div
            key={v.id}
            className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-bold text-navy-900">
                    {v.caption || "(no caption)"}
                  </span>
                  {v.moderationStatus === "removed" && (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                      Removed
                    </span>
                  )}
                </div>
                <div className="text-sm text-slate-500">
                  by @{v.username} · {v.views.toLocaleString()} views ·{" "}
                  {v.likes.toLocaleString()} likes ·{" "}
                  {v.commentCount.toLocaleString()} comments
                </div>
                <div className="text-xs text-slate-400">
                  Uploaded {formatDate(v.createdAt)} · {v.id}
                </div>
                {v.videoUrl && (
                  <a
                    href={v.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-semibold text-navy-700 underline"
                  >
                    Open video file
                  </a>
                )}
              </div>
              <div className="flex gap-2">
                {v.moderationStatus !== "removed" && (
                  <button
                    onClick={() => setRemoveTarget(v)}
                    className="rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50"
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
