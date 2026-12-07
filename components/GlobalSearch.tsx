"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { SearchIcon } from "./icons";

interface SearchHit {
  kind: "user" | "video";
  href: string;
  title: string;
  sub: string;
}

const SEARCH_LIMIT = 100;

/** Global search: searches users (name / username / email) and videos
 *  (caption / username) across the real Firestore data. Reads only run
 *  while the admin is typing (debounced 300 ms). */
export default function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searched, setSearched] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const term = q.trim().toLowerCase();
    if (term.length < 2) {
      setHits([]);
      setSearched(false);
      setBusy(false);
      return;
    }
    setBusy(true);
    timerRef.current = setTimeout(async () => {
      try {
        const { db } = getFirebase();
        const [uSnap, vSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "vibeshort_users"),
              orderBy("createdAt", "desc"),
              limit(SEARCH_LIMIT),
            ),
          ),
          getDocs(
            query(
              collection(db, "vibeshort_videos"),
              orderBy("createdAt", "desc"),
              limit(SEARCH_LIMIT),
            ),
          ),
        ]);
        const found: SearchHit[] = [];
        uSnap.docs.forEach((d) => {
          const data = d.data();
          const name = `${data.displayName ?? ""} ${data.username ?? ""} ${data.email ?? ""}`.toLowerCase();
          if (name.includes(term) && found.length < 10) {
            found.push({
              kind: "user",
              href: `/users/${d.id}`,
              title: data.displayName || `@${data.username ?? "user"}`,
              sub: `@${data.username ?? "user"} · ${data.email ?? ""}`,
            });
          }
        });
        vSnap.docs.forEach((d) => {
          const data = d.data();
          const hay = `${data.caption ?? ""} ${data.username ?? ""}`.toLowerCase();
          if (hay.includes(term) && found.length < 10) {
            found.push({
              kind: "video",
              href: "/videos",
              title:
                (data.caption as string) && (data.caption as string).trim()
                  ? (data.caption as string).slice(0, 60)
                  : "(no caption)",
              sub: `@${data.username ?? "user"} · ${data.views ?? 0} views`,
            });
          }
        });
        setHits(found);
        setSearched(true);
      } catch {
        setHits([]);
        setSearched(true);
      } finally {
        setBusy(false);
      }
    }, 300);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [q]);

  return (
    <div ref={boxRef} className="relative hidden min-w-0 sm:block">
      <div className="flex h-10 w-48 items-center gap-2 rounded-full bg-lav-100 px-3 text-slate-500 ring-1 ring-transparent transition focus-within:ring-violet-300 dark:bg-night-600 dark:text-slate-300 lg:w-64">
        <SearchIcon className="h-4 w-4 shrink-0" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              setQ("");
            }
          }}
          placeholder="Search users, videos…"
          aria-label="Global search"
          className="w-full min-w-0 bg-transparent text-sm font-medium outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
        />
        {busy && (
          <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-violet-300 border-t-violet-600" />
        )}
      </div>
      {open && q.trim().length >= 2 && (
        <div className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-violet-100 dark:bg-night-700 dark:ring-night-600">
          {hits.length === 0 ? (
            <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
              {searched
                ? "No matches found."
                : "Keep typing to search…"}
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-1.5">
              {hits.map((h) => (
                <li key={`${h.kind}-${h.href}-${h.title}`}>
                  <Link
                    href={h.href}
                    onClick={() => {
                      setOpen(false);
                      setQ("");
                    }}
                    className="block px-4 py-2.5 transition hover:bg-lav-100 dark:hover:bg-night-600"
                  >
                    <span className="block truncate text-sm font-semibold text-navy-900 dark:text-white">
                      {h.title}
                    </span>
                    <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
                      {h.kind === "user" ? "User · " : "Video · "}
                      {h.sub}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
