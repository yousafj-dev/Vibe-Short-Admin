"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { getFirebase } from "@/lib/firebase";
import { isAdminUser } from "@/lib/admin";
import { useAuth } from "@/components/AuthProvider";

export default function LoginPage() {
  const router = useRouter();
  const { user, isAdmin, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && user && isAdmin) router.replace("/");
  }, [loading, user, isAdmin, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { auth, db } = getFirebase();
      const cred = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      // Same rule as the app: vibeshort_users/{uid}.role == 'admin'.
      const ok = await isAdminUser(db, cred.user.uid);
      if (!ok) {
        const { signOut } = await import("firebase/auth");
        await signOut(auth);
        setError(
          "This account does not have admin access. Sign in with the VibeShort admin account.",
        );
        return;
      }
      router.replace("/");
    } catch {
      setError("Sign-in failed. Check the email and password and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl"
      >
        <div className="text-2xl font-extrabold tracking-tight text-navy-900">
          VibeShort
        </div>
        <div className="text-xs font-bold uppercase tracking-wider text-brand-600">
          Admin Panel
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Sign in with the admin account of the VibeShort app.
        </p>
        <label className="mt-5 block">
          <span className="text-sm font-semibold text-slate-700">Email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-navy-600"
            placeholder="admin email"
          />
        </label>
        <label className="mt-4 block">
          <span className="text-sm font-semibold text-slate-700">Password</span>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-navy-600"
            placeholder="••••••••"
          />
        </label>
        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-lg bg-navy-800 py-3 font-bold text-white hover:bg-navy-700 disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
