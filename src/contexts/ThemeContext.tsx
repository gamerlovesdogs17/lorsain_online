"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLocalStorageValue } from "@/hooks/useLocalStorageValue";
import { logError } from "@/lib/utils/errorLog";
import { useAuthMe } from "@/contexts/AuthDataContext";

const STORAGE_KEY = "ahd-theme";

export type Theme =
  | "light"
  | "default"
  | "oled"
  | "usa"
  | "pastel"
  | "dark-pastel"
  | "retro"
  | "solarized"
  | "cloakroom"
  | "broadsheet"
  | "coldwar"
  | "command-1953";

const VALID_THEMES: Theme[] = [
  "light",
  "default",
  "oled",
  "usa",
  "pastel",
  "dark-pastel",
  "retro",
  "solarized",
  "cloakroom",
  "broadsheet",
  "coldwar",
  "command-1953",
];

function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && VALID_THEMES.some((theme) => theme === value);
}

/**
 * Stage 2.3 offers two coherent interface themes: Dark (the PPUSA-inspired
 * default, stored as "default") and Light. Legacy stored values from earlier
 * releases fall back to Dark so an old profile cannot surface a half-styled
 * palette. Kept exported so preference import/export remains compatible.
 */
function normalizeTheme(value: unknown): Theme | null {
  if (value === "light") return "light";
  if (isTheme(value)) return "default";
  return null;
}

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme === "light" ? "light" : "default");
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user: authUser, loading: authLoading } = useAuthMe();
  const stored = useLocalStorageValue(STORAGE_KEY);
  const [accountTheme, setAccountTheme] = useState<Theme | null | undefined>(undefined);
  const [chosenTheme, setChosenTheme] = useState<Theme | null>(null);

  // The account preference takes over once the shared auth bootstrap resolves.
  if (stored !== undefined && !authLoading && accountTheme === undefined) {
    setAccountTheme(normalizeTheme(authUser?.theme));
    setChosenTheme(null);
  }

  const storedTheme = normalizeTheme(stored) ?? "default";
  const theme = chosenTheme ?? accountTheme ?? storedTheme;
  const initialized = stored !== undefined && accountTheme !== undefined;

  useEffect(() => {
    if (accountTheme) {
      localStorage.setItem(STORAGE_KEY, accountTheme);
      window.dispatchEvent(
        new StorageEvent("storage", { key: STORAGE_KEY, newValue: accountTheme })
      );
    }
  }, [accountTheme]);

  useEffect(() => {
    if (initialized) applyTheme(theme);
  }, [theme, initialized]);

  const setTheme = useCallback((next: Theme) => {
    const normalized = normalizeTheme(next) ?? "default";
    setChosenTheme(normalized);
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, normalized);
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue: normalized }));
      applyTheme(normalized);
      // Persist to user model when logged in
      fetch("/api/settings/theme", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: normalized }),
      }).catch((error) => {
        logError(error, {
          component: "ThemeContext",
          action: "persist theme to server",
        });
      });
    }
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      theme: "default" as Theme,
      setTheme: () => {},
    };
  }
  return ctx;
}
