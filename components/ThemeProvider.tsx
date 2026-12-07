// Day/night theme: Auto (follows the OS/browser
// prefers-color-scheme, live-updating) / Light / Dark. The choice
// persists in localStorage; the resolved theme is applied as the
// `dark` class on <html> (Tailwind darkMode: 'class').

"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ComponentType,
  type ReactNode,
} from "react";
import { SunIcon, MoonIcon, MonitorIcon } from "./icons";

export type ThemeMode = "auto" | "light" | "dark";
export type ThemeResolved = "light" | "dark";

const STORAGE_KEY = "vs-admin-theme";

function systemDark(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

function resolveMode(mode: ThemeMode): ThemeResolved {
  if (mode === "dark") return "dark";
  if (mode === "light") return "light";
  return systemDark() ? "dark" : "light";
}

function apply(resolved: ThemeResolved) {
  document.documentElement.classList.toggle("dark", resolved === "dark");
}

const ThemeContext = createContext<{
  mode: ThemeMode;
  resolved: ThemeResolved;
  setMode: (m: ThemeMode) => void;
}>({ mode: "auto", resolved: "light", setMode: () => {} });

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("auto");
  const [resolved, setResolved] = useState<ThemeResolved>("light");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "light" || stored === "dark" || stored === "auto") {
        setModeState(stored);
      }
    } catch {
      /* storage unavailable — stay on auto */
    }
  }, []);

  useEffect(() => {
    const r = resolveMode(mode);
    setResolved(r);
    apply(r);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  // In Auto, follow live system changes (e.g. sunset / OS toggle).
  useEffect(() => {
    if (mode !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const r = resolveMode("auto");
      setResolved(r);
      apply(r);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mode]);

  const setMode = useCallback((m: ThemeMode) => setModeState(m), []);

  return (
    <ThemeContext.Provider value={{ mode, resolved, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

/** Compact Auto / Light / Dark switch for the top bar. */
export function ThemeToggle() {
  const { mode, setMode } = useTheme();
  const options: {
    value: ThemeMode;
    label: string;
    Icon: ComponentType<{ className?: string }>;
  }[] = [
    { value: "auto", label: "Auto", Icon: MonitorIcon },
    { value: "light", label: "Light", Icon: SunIcon },
    { value: "dark", label: "Dark", Icon: MoonIcon },
  ];
  return (
    <div
      className="flex items-center rounded-full bg-lav-100 p-1 dark:bg-night-600"
      role="group"
      aria-label="Theme"
    >
      {options.map(({ value, label, Icon }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            title={`${label} theme${value === "auto" ? " (follows your device)" : ""}`}
            aria-pressed={active}
            onClick={() => setMode(value)}
            className={`flex items-center gap-1 rounded-full px-2 py-1.5 text-xs font-bold transition ${
              active
                ? "bg-white text-violet-700 shadow-sm dark:bg-night-800 dark:text-violet-300"
                : "text-slate-500 hover:text-navy-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
