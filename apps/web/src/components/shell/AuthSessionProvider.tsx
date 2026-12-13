"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { normalizeShellPlayer, type ShellPlayer } from "./shell-types";

/**
 * Auth resolution states for navigation chrome.
 * Never treat "loading" or "temporarily unavailable" as confirmed logout.
 */
export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "unavailable";

type AuthSessionValue = {
  status: AuthStatus;
  player: ShellPlayer | null;
  /** Account is administrator (server-confirmed). Presentation only — APIs still authorize. */
  isAdmin: boolean;
  /** Apply a server-rendered player hint without demoting a known session. */
  hydrateFromServer: (player: ShellPlayer | null | undefined) => void;
  /** Re-fetch /api/auth/me (e.g. after politician create). */
  refresh: () => Promise<void>;
  /** Explicit sign-out / revoked session. */
  clearSession: () => void;
};

const AuthSessionContext = createContext<AuthSessionValue | null>(null);

function accountFallbackPlayer(username?: string | null): ShellPlayer {
  const name = String(username ?? "Player");
  return {
    fullName: name,
    initials: name.slice(0, 2).toUpperCase(),
    partyShort: null,
    partyColor: "#5a7d8c",
    constituencyLabel: null,
    slug: null,
    politicianId: null,
    portraitUrl: null,
    hasPolitician: false,
    partyId: null,
    partyCanonId: null,
    homeConstituencyId: null,
  };
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [player, setPlayer] = useState<ShellPlayer | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const knownAuthRef = useRef(false);
  const fetchGen = useRef(0);

  const applyShellPlayer = useCallback((next: ShellPlayer | null) => {
    setPlayer(next ? normalizeShellPlayer(next) : null);
  }, []);

  const refresh = useCallback(async () => {
    const gen = ++fetchGen.current;
    try {
      const res = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
      if (gen !== fetchGen.current) return;

      if (res.status === 401) {
        knownAuthRef.current = false;
        applyShellPlayer(null);
        setIsAdmin(false);
        setStatus("unauthenticated");
        return;
      }

      if (!res.ok) {
        // 503 / 5xx / other: keep prior identity; never flash Sign in.
        setStatus("unavailable");
        return;
      }

      const data = (await res.json()) as {
        account?: { id?: string; username?: string; role?: string } | null;
        shellPlayer?: ShellPlayer | null;
      };

      if (!data.account) {
        knownAuthRef.current = false;
        applyShellPlayer(null);
        setIsAdmin(false);
        setStatus("unauthenticated");
        return;
      }

      knownAuthRef.current = true;
      setIsAdmin(data.account.role === "admin" || data.account.role === "owner");
      applyShellPlayer(data.shellPlayer ?? accountFallbackPlayer(data.account.username));
      setStatus("authenticated");
    } catch {
      if (gen !== fetchGen.current) return;
      setStatus("unavailable");
    }
  }, [applyShellPlayer]);

  const hydrateFromServer = useCallback(
    (hint: ShellPlayer | null | undefined) => {
      // Omitted/undefined: page did not resolve player — do not clear.
      if (hint === undefined) return;
      if (hint) {
        knownAuthRef.current = true;
        applyShellPlayer(hint);
        setStatus("authenticated");
      }
      // Explicit null from SSR is ignored: client session is authoritative until 401.
    },
    [applyShellPlayer],
  );

  const clearSession = useCallback(() => {
    knownAuthRef.current = false;
    applyShellPlayer(null);
    setIsAdmin(false);
    setStatus("unauthenticated");
    fetchGen.current += 1;
  }, [applyShellPlayer]);

  useEffect(() => {
    void refresh();
    // Mount-only session bootstrap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<AuthSessionValue>(
    () => ({
      status,
      player,
      isAdmin,
      hydrateFromServer,
      refresh,
      clearSession,
    }),
    [status, player, isAdmin, hydrateFromServer, refresh, clearSession],
  );

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSessionValue {
  const ctx = useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error("useAuthSession must be used within AuthSessionProvider");
  }
  return ctx;
}

/** Safe hook when provider might be absent (tests / isolated stories). */
export function useAuthSessionOptional(): AuthSessionValue | null {
  return useContext(AuthSessionContext);
}
