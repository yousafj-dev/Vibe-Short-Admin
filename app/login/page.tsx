"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { getFirebase } from "@/lib/firebase";
import { checkAdminUser } from "@/lib/admin";
import { useAuth } from "@/components/AuthProvider";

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
          <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-red-700">
            <p className="text-sm font-medium">{error}</p>
            {errorDetail && (
              <p className="mt-1 break-words text-xs font-normal text-red-600">
                {errorDetail}
              </p>
            )}
          </div>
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
