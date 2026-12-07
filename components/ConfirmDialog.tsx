"use client";

import { useState, type ReactNode } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Optional text input (e.g. provider reference, reject reason). */
  inputLabel?: string;
  inputPlaceholder?: string;
  inputRequired?: boolean;
  onCancel: () => void;
  onConfirm: (inputValue: string) => Promise<void>;
}

export default function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger,
  inputLabel,
  inputPlaceholder,
  inputRequired,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleConfirm = async () => {
    if (inputLabel && inputRequired && !value.trim()) {
      setError("This field is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onConfirm(value.trim());
      setValue("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 px-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-card ring-1 ring-violet-100 dark:bg-navy-800 dark:ring-violet-900/50">
        <h2 className="text-lg font-bold text-navy-900 dark:text-white">{title}</h2>
        <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">{body}</div>
        {inputLabel && (
          <label className="mt-4 block">
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {inputLabel}
            </span>
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={inputPlaceholder}
              className="mt-1 w-full rounded-xl border border-violet-200 bg-lav-50 px-3 py-2 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-violet-900 dark:bg-navy-900 dark:text-white"
            />
          </label>
        )}
        {error && <p className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-violet-200 px-4 py-2 font-semibold text-slate-700 hover:bg-lav-100 disabled:opacity-50 dark:border-violet-900 dark:text-slate-200 dark:hover:bg-navy-700"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={busy}
            className={`rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-50 ${
              danger
                ? "bg-red-600 hover:bg-red-500"
                : "bg-gradient-to-r from-violet-600 to-purple-500 shadow-glow hover:opacity-95"
            }`}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
