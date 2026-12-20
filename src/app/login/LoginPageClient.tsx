"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getFingerprintForSubmission,
  scheduleFingerprintCapture,
} from "@/lib/utils/fingerprintCapture";
import { getOrCreateDeviceKey } from "@/lib/utils/deviceKey";
import { loginDestination } from "@/lib/auth/loginDestination";

interface LoginPageClientProps {
  marginOfVictory?: boolean;
  initialMaintenanceMode?: boolean;
  wireframeColor?: string;
  eraLabel?: string;
  eraTagline?: string;
  loginImageUrl?: string;
  registrationOpen?: boolean;
}

/**
 * Lorsain local-credential sign in. External sign-in providers are not offered;
 * the native username/email and password endpoint remains unchanged.
 */
export default function LoginPageClient({
  initialMaintenanceMode = false,
  registrationOpen = true,
}: LoginPageClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [deviceKey, setDeviceKey] = useState("");
  const [formData, setFormData] = useState({ email: "", password: "" });

  useEffect(() => {
    scheduleFingerprintCapture();
    setDeviceKey(getOrCreateDeviceKey());
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");
    try {
      const captured = await getFingerprintForSubmission();
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          fingerprint: captured.hash,
          fingerprintComponents: captured.hash ? captured.components : undefined,
          deviceKey: deviceKey || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "banned") {
          const reason = encodeURIComponent(data.reason || "Account unavailable");
          router.push(`/banned?reason=${reason}`);
          return;
        }
        throw new Error(typeof data.error === "string" ? data.error : "Sign in failed");
      }
      window.location.assign(loginDestination(null, data.user));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="lr-page flex min-h-screen text-foreground">
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden border-r border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] p-12 lg:flex xl:w-[50%] xl:px-16">
        <Link href="/" className="relative z-10 flex items-center gap-3">
          <Image
            src="/brand/lorsain-mark.svg"
            alt=""
            width={42}
            height={42}
            className="rounded-lg"
            priority
          />
          <span>
            <span className="block text-2xl font-semibold tracking-tight text-foreground">
              Lorsain
            </span>
            <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">Republic of Terena</span>
          </span>
        </Link>
        <div className="relative z-10 max-w-lg">
          <p className="lr-kicker">The floor is open</p>
          <h2 className="mt-3 lr-title">Return to the chamber.</h2>
          <p className="mt-4 max-w-md text-[0.98rem] leading-relaxed text-[var(--lr-muted)]">
            Your seat, your party and the national record are waiting. Sign in with the username or
            email address you registered with Lorsain.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            <span className="lr-pill">420 Assembly seats</span>
            <span className="lr-pill">48 constituencies</span>
            <span className="lr-pill">Terena Ŧ</span>
          </div>
        </div>
        <p className="relative z-10 text-xs text-[var(--lr-muted)]">
          A private, non-commercial political simulation. Upstream attribution is preserved.
        </p>
      </aside>

      <main className="flex min-h-screen w-full flex-col lg:w-[54%] xl:w-[50%]">
        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
          <div className="w-full max-w-[400px]">
            <Link href="/" className="mb-8 flex items-center gap-2.5 lg:hidden">
              <Image
                src="/brand/lorsain-mark.svg"
                alt=""
                width={36}
                height={36}
                className="rounded-lg"
                priority
              />
              <span className="text-xl font-semibold text-foreground">Lorsain</span>
            </Link>

            <p className="lr-kicker">Local account</p>
            <h1 className="mt-2 lr-title">Sign in</h1>
            <p className="mt-2 text-sm text-[var(--lr-muted)]">
              Enter your Lorsain credentials. New here?{" "}
              <Link href="/register" className="lr-link font-semibold">
                Create an account
              </Link>
              .
            </p>

            {initialMaintenanceMode ? (
              <div className="lr-alert lr-alert-warning mt-6">
                Maintenance is in progress. Sign in may be limited to administrators.
              </div>
            ) : null}

            {error ? (
              <div role="alert" className="lr-alert lr-alert-error mt-6">
                {error}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label htmlFor="login-email" className="lr-label block">
                  Email or username
                </label>
                <input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="you@example.com or username"
                  className="lr-input mt-2 h-11 w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="login-password" className="lr-label block">
                    Password
                  </label>
                  <Link href="/forgot-password" className="lr-link text-xs font-semibold">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative mt-2">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder="Your password"
                    className="lr-input h-11 w-full pr-20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-[var(--lr-muted)] hover:text-foreground"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="lr-btn lr-btn-primary h-11 w-full"
              >
                {isLoading ? "Signing in..." : "Sign in"}
              </button>
            </form>

            <p className="mt-5 text-xs leading-relaxed text-[var(--lr-muted)]">
              By signing in you agree to the{" "}
              <Link href="/terms" className="underline hover:text-foreground">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline hover:text-foreground">
                Privacy Notice
              </Link>
              . Forgot your password? Use the recovery link above.
            </p>

            {!registrationOpen ? (
              <p className="mt-4 rounded-md border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] px-3 py-2 text-xs text-[var(--lr-muted)]">
                New registrations are paused right now. Existing accounts can still sign in.
              </p>
            ) : null}
          </div>
        </div>
        <footer className="border-t border-[var(--lr-divider)] px-5 py-4 text-center text-xs text-[var(--lr-muted)] sm:px-10">
          Lorsain · Republic of Terena ·{" "}
          <Link href="/about" className="hover:text-foreground">
            About
          </Link>{" "}
          ·{" "}
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>{" "}
          ·{" "}
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
        </footer>
      </main>
    </div>
  );
}
