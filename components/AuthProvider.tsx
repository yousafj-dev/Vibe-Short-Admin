"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { getFirebase, COLLECTIONS } from "@/lib/firebase";

export interface AdminProfile {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  role: string;
}

interface AuthState {
  loading: boolean;
  user: User | null;
  profile: AdminProfile | null;
  isAdmin: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  loading: true,
  user: null,
  profile: null,
  isAdmin: false,
  logout: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AdminProfile | null>(null);

  useEffect(() => {
    const { auth, db } = getFirebase();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        setProfile(null);
        setLoading(false);
        return;
      }
      try {
        const snap = await getDoc(doc(db, COLLECTIONS.users, u.uid));
        if (snap.exists()) {
          const d = snap.data();
          setProfile({
            uid: u.uid,
            displayName: (d.displayName as string) ?? "",
            username: (d.username as string) ?? "",
            email: (d.email as string) ?? u.email ?? "",
            role: (d.role as string) ?? "user",
          });
        } else {
          setProfile(null);
        }
      } catch {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const logout = async () => {
    const { auth } = getFirebase();
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        loading,
        user,
        profile,
        isAdmin: profile?.role === "admin",
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
