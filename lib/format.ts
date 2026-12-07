import type { Timestamp } from "firebase/firestore";

/** Firestore timestamps in the app are stored either as
 * serverTimestamp (Timestamp) — this handles Timestamp, Date,
 * and millis numbers defensively. */
export function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === "number") return new Date(v);
  if (typeof v === "object" && "toDate" in (v as Record<string, unknown>)) {
    return (v as Timestamp).toDate();
  }
  return null;
}

export function formatDate(v: unknown): string {
  const d = toDate(v);
  if (!d) return "—";
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Short relative time ("5 min ago") for notification lists. */
export function formatRelative(v: unknown): string {
  const d = toDate(v);
  if (!d) return "—";
  const s = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(v);
}
