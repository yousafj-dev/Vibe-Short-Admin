"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { getFirebase } from "@/lib/firebase";
import { checkAdminUser } from "@/lib/admin";
import { useAuth } from "@/components/AuthProvider";
import { PlayIcon } from "@/components/icons";

export default function LoginPage() {
  const router = useRouter();
  const { user, isAdmin, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorDetail, setErrorDetail] = useState("");

  useEffect(() => {
    if (!loading && user && isAdmin) router.replace("/");
  }, [loading, user, isAdmin, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrorDetail("");
    try {
      const { auth, db } = getFirebase();

      // Step 1: Firebase Auth sign-in. On failure, show the real
      // Firebase error code/message under the friendly line so
      // the actual cause is visible (wrong password, disabled
      // account, network, too many attempts, …).
      let cred;
      try {
        cred = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password,
        );
      } catch (err) {
        const fe = err as { code?: string; message?: string };
        setError(
          "Sign-in failed. Check the email and password and try again.",
        );
        setErrorDetail(
          `${fe?.code ?? "unknown error"} — ${fe?.message ?? String(err)}`,
        );
        return;
      }

      // Step 2: admin check — same rule as the app:
      // vibeshort_users/{uid}.role == 'admin'. Sign-in may have
      // succeeded while this check fails (doc missing, wrong
      // role, or a Firestore permission error); say so plainly
      // and include the uid / Firestore error.
      const uid = cred.user.uid;
      const check = await checkAdminUser(db, uid);
      if (!check.ok) {
        const { signOut } = await import("firebase/auth");
        await signOut(auth);
        if (check.reason === "error") {
          setError(
            "Sign-in worked, but the admin check failed while reading your profile.",
          );
          setErrorDetail(
            `uid: ${uid} · ${check.errorCode} — ${check.errorMessage}`,
          );
        } else if (check.reason === "missing") {
          setError(
            "Sign-in worked, but the admin check failed: no profile was found for this account.",
          );
          setErrorDetail(
            `uid: ${uid} · no vibeshort_users document for this uid`,
          );
        } else {
          setError(
            "Sign-in worked, but this account does not have admin access. Sign in with the VibeShort admin account.",
          );
          setErrorDetail(`uid: ${uid} · role is "${check.role}", not "admin"`);
        }
        return;
      }
      router.replace("/");
    } catch (err) {
      const fe = err as { code?: string; message?: string };
      setError("Something went wrong while signing in. Please try again.");
      setErrorDetail(
        `${fe?.code ?? "unknown error"} — ${fe?.message ?? String(err)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-lav-100 px-4 dark:bg-navy-950">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-purple-500 text-white shadow-glow">
            <PlayIcon className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold leading-tight tracking-tight text-navy-900 dark:text-white">
              VibeShort
            </div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-violet-500 dark:text-violet-400">
              Admin Panel
            </div>
          </div>
        </div>
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          Sign in with the admin account of the VibeShort app.
        </p>
        <label className="mt-5 block">
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-xl border border-violet-200 bg-lav-50 px-3 py-2.5 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-violet-900 dark:bg-navy-900 dark:text-white"
            placeholder="admin email"
          />
        </label>
        <label className="mt-4 block">
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Password</span>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-xl border border-violet-200 bg-lav-50 px-3 py-2.5 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-violet-900 dark:bg-navy-900 dark:text-white"
            placeholder="••••••••"
          />
        </label>
        {error && (
          <div className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100 dark:bg-red-900/30 dark:text-red-300 dark:ring-red-900/50">
            <p className="text-sm font-medium">{error}</p>
            {errorDetail && (
              <p className="mt-1 break-words text-xs font-normal text-red-600 dark:text-red-400">
                {errorDetail}
              </p>
            )}
          </div>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-xl bg-gradient-to-r from-violet-600 to-purple-500 py-3 font-bold text-white shadow-glow transition hover:opacity-95 disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
