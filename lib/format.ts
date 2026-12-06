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
