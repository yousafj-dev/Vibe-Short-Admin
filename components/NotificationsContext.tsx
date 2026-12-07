// In-panel notification center (reads only — no writes to the
// live database). Surfaces the newest activity across the four
// things the admin needs to act on: new users, new videos, new
// withdrawal requests and new reports. "Unread" means created
// after the admin's last-seen timestamp, stored per admin uid in
// localStorage. Viewing the notifications page (or tapping the
// bell) updates lastSeen automatically; "Mark all read" does the
// same on demand. Data is polled on mount, every 60 s and
// whenever the tab regains focus. Queries are bounded (latest 20
// per kind) and use no composite indexes: status filters have no
// orderBy (sorted client-side).

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  getDoc,
  doc,
  type Firestore,
} from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";
import { toDate } from "@/lib/format";
import { formatPkr } from "@/lib/wallet";

export type NotifKind = "user" | "video" | "withdrawal" | "report";

export interface NotifItem {
  key: string;
  kind: NotifKind;
  title: string;
  subtitle: string;
  href: string;
  createdMs: number;
}

interface NotifContextValue {
  items: NotifItem[];
  unreadCount: number;
  loading: boolean;
  isUnread: (item: NotifItem) => boolean;
  markAllRead: () => void;
  refresh: () => void;
}

const NotifContext = createContext<NotifContextValue>({
  items: [],
  unreadCount: 0,
  loading: true,
  isUnread: () => false,
  markAllRead: () => {},
  refresh: () => {},
});

export function useNotifications() {
  return useContext(NotifContext);
}

function seenKey(uid: string) {
  return `vs-admin-notif-seen-${uid}`;
}

function userLabel(
  d: Record<string, unknown>,
  fallback: string,
): string {
  return (
    (d.displayName as string) ||
    ((d.username as string) ? `@${d.username}` : "") ||
    (d.email as string) ||
    fallback
  );
}

async function fetchItems(db: Firestore): Promise<NotifItem[]> {
  const items: NotifItem[] = [];
  const [userSnap, videoSnap, wdSnap, repSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, COLLECTIONS.users),
        orderBy("createdAt", "desc"),
        limit(20),
      ),
    ),
    getDocs(
      query(
        collection(db, COLLECTIONS.videos),
        orderBy("createdAt", "desc"),
        limit(20),
      ),
    ),
    getDocs(
      query(
        collection(db, COLLECTIONS.withdrawalRequests),
        where("status", "==", "pending_review"),
        limit(20),
      ),
    ),
    getDocs(
      query(
        collection(db, COLLECTIONS.reports),
        where("status", "==", "open"),
        limit(20),
      ),
    ),
  ]);

  userSnap.forEach((d) => {
    const data = d.data() as Record<string, unknown>;
    const ms = toDate(data.createdAt)?.getTime() ?? 0;
    items.push({
      key: `user-${d.id}`,
      kind: "user",
      title: `New user: ${userLabel(data, "User")}`,
      subtitle: (data.email as string) || d.id,
      href: `/users/${d.id}`,
      createdMs: ms,
    });
  });

  videoSnap.forEach((d) => {
    const data = d.data() as Record<string, unknown>;
    const ms = toDate(data.createdAt)?.getTime() ?? 0;
    items.push({
      key: `video-${d.id}`,
      kind: "video",
      title: `New video: ${(data.caption as string) || "(no caption)"}`,
      subtitle: `by @${(data.username as string) || "user"} · ${(data.views as number) ?? 0} views`,
      href: "/videos",
      createdMs: ms,
    });
  });

  // Resolve the requester's name for withdrawal notifications.
  const wdUserIds = Array.from(
    new Set(
      wdSnap.docs.map(
        (d) => (d.data().user_id as string) ?? "",
      ).filter(Boolean),
    ),
  );
  const wdNames = new Map<string, string>();
  await Promise.all(
    wdUserIds.map(async (uid) => {
      try {
        const u = await getDoc(doc(db, COLLECTIONS.users, uid));
        if (u.exists()) wdNames.set(uid, userLabel(u.data(), uid));
      } catch {
        /* keep the uid as the label */
      }
    }),
  );
  wdSnap.forEach((d) => {
    const data = d.data() as Record<string, unknown>;
    const ms = toDate(data.created_at)?.getTime() ?? 0;
    const uid = (data.user_id as string) ?? "";
    items.push({
      key: `withdrawal-${d.id}`,
      kind: "withdrawal",
      title: `Withdrawal request: ${formatPkr((data.amount as number) ?? 0)}`,
      subtitle: `from ${wdNames.get(uid) ?? uid} · ${(data.payout_method as string) || ""}`,
      href: "/withdrawals",
      createdMs: ms,
    });
  });

  // Resolve the reported item's label for report notifications.
  const repLabels = new Map<string, string>();
  await Promise.all(
    repSnap.docs.map(async (d) => {
      const data = d.data() as Record<string, unknown>;
      const targetType = (data.target_type as string) ?? "";
      const targetId = (data.target_id as string) ?? "";
      try {
        if (targetType === "video") {
          const v = await getDoc(doc(db, COLLECTIONS.videos, targetId));
          if (v.exists()) {
            repLabels.set(
              d.id,
              (v.data().caption as string) || "(video with no caption)",
            );
          }
        } else if (targetType === "user") {
          const u = await getDoc(doc(db, COLLECTIONS.users, targetId));
          if (u.exists()) repLabels.set(d.id, userLabel(u.data(), targetId));
        }
      } catch {
        /* keep the id as the label */
      }
    }),
  );
  repSnap.forEach((d) => {
    const data = d.data() as Record<string, unknown>;
    const ms = toDate(data.created_at)?.getTime() ?? 0;
    const targetType = (data.target_type as string) ?? "item";
    items.push({
      key: `report-${d.id}`,
      kind: "report",
      title: `New report: ${(data.reason as string) || "No reason given"}`,
      subtitle: `on ${targetType}: ${repLabels.get(d.id) ?? ((data.target_id as string) || "")}`,
      href: "/reports",
      createdMs: ms,
    });
  });

  items.sort((a, b) => b.createdMs - a.createdMs);
  return items.slice(0, 50);
}

export function NotificationsProvider({
  uid,
  children,
}: {
  uid: string;
  children: ReactNode;
}) {
  const [items, setItems] = useState<NotifItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [seenMs, setSeenMs] = useState<number | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(seenKey(uid));
      if (raw) setSeenMs(Number(raw) || null);
    } catch {
      /* storage unavailable */
    }
  }, [uid]);

  const load = useCallback(async () => {
    try {
      const { db } = getFirebase();
      const list = await fetchItems(db);
      if (!cancelled.current) {
        setItems(list);
        setLoading(false);
      }
    } catch {
      if (!cancelled.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    cancelled.current = false;
    load();
    const timer = window.setInterval(load, 60_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled.current = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const markAllRead = useCallback(() => {
    const now = Date.now();
    setSeenMs(now);
    try {
      window.localStorage.setItem(seenKey(uid), String(now));
    } catch {
      /* ignore */
    }
  }, [uid]);

  const unreadCount = items.filter((i) =>
    seenMs === null ? true : i.createdMs > seenMs,
  ).length;

  const isUnread = useCallback(
    (item: NotifItem) =>
      seenMs === null ? true : item.createdMs > seenMs,
    [seenMs],
  );

  return (
    <NotifContext.Provider
      value={{
        items,
        unreadCount,
        loading,
        isUnread,
        markAllRead,
        refresh: load,
      }}
    >
      {children}
    </NotifContext.Provider>
  );
}
