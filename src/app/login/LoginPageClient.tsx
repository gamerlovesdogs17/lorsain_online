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
import { LorsainFooter } from "@/components/lorsain/LorsainFooter";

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
    <div className="lr-page lr-auth-page">
      <div className="lr-auth-wrap">
        <div className="lr-auth-card">
          <Link href="/" className="lr-auth-brand">
            <Image src="/brand/lorsain-mark.svg" alt="" width={40} height={40} priority />
            <span>Lorsain</span>
          </Link>
          <h1 className="lr-auth-title">Sign in</h1>
          <p className="lr-auth-sub">
            Return to the Republic of Terena. Use the username or email address you registered with
            Lorsain.
          </p>

          {initialMaintenanceMode ? (
            <div className="lr-alert lr-alert-warning mt-5">
              Maintenance is in progress. Sign in may be limited to administrators.
            </div>
          ) : null}

          {error ? (
            <div role="alert" className="lr-alert lr-alert-error mt-5">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
                className="lr-input mt-1.5 h-11 w-full"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="login-password" className="lr-label block">
                  Password
                </label>
                <Link href="/forgot-password" className="lr-link text-xs font-bold">
                  Forgot password?
                </Link>
              </div>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder="Your password"
                  className="lr-input h-11 w-full pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute inset-y-0 right-0 px-3 text-xs font-bold text-[var(--lr-muted)] hover:text-white"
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

          <div className="lr-auth-divider" aria-hidden="true" />

          <p className="lr-auth-foot">
            Don&apos;t have an account? <Link href="/register">Register here</Link>
          </p>

          {!registrationOpen ? (
            <p className="mt-4 text-center text-xs text-[#b0b5bd]">
              New registrations are paused right now. Existing accounts can still sign in.
            </p>
          ) : null}

          <p className="mt-4 text-center text-xs leading-relaxed text-[#b0b5bd]">
            By signing in you agree to the{" "}
            <Link href="/terms" className="lr-link">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="lr-link">
              Privacy Notice
            </Link>
            .
          </p>
        </div>
      </div>
      <LorsainFooter />
    </div>
  );
}
