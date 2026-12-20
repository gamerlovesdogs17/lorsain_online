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
    <div className="flex min-h-screen bg-[#0b111c] text-[#eef2f8]">
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden border-r border-[#24364c] p-12 lg:flex xl:w-[50%] xl:px-16">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(700px 460px at 78% 10%, rgba(201,162,39,0.22), transparent 68%), radial-gradient(700px 520px at 8% 20%, rgba(61,111,168,0.28), transparent 68%), linear-gradient(155deg, #0a1422, #12253c 58%, #0c1727)",
          }}
        />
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
            <span className="block font-[family-name:var(--font-fraunces)] text-2xl font-semibold tracking-wide text-[#f1e4bd]">
              Lorsain
            </span>
            <span className="mt-0.5 block text-[0.6rem] font-semibold uppercase tracking-[0.24em] text-[#9fb0c5]">
              Republic of Terena
            </span>
          </span>
        </Link>
        <div className="relative z-10 max-w-lg">
          <p className="lr-eyebrow">The floor is open</p>
          <h2 className="mt-4 font-[family-name:var(--font-fraunces)] text-[2.7rem] font-semibold leading-[1.08] text-[#f4f7fb]">
            Return to the chamber.
          </h2>
          <p className="mt-4 text-[0.98rem] leading-relaxed text-[#c5d0e0]">
            Your seat, your party and the national record are waiting. Sign in with the username or
            email address you registered with Lorsain.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            <span className="lr-pill">420 Assembly seats</span>
            <span className="lr-pill">48 constituencies</span>
            <span className="lr-pill">Terena Ŧ</span>
          </div>
        </div>
        <p className="relative z-10 text-xs text-[#7f91a8]">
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
              <span className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#f1e4bd]">
                Lorsain
              </span>
            </Link>

            <p className="lr-eyebrow">Local account</p>
            <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.15rem] font-semibold leading-tight text-[#f4f7fb]">
              Sign in
            </h1>
            <p className="mt-2 text-sm text-[#aab7c9]">
              Enter your Lorsain credentials. New here?{" "}
              <Link href="/register" className="font-semibold text-[#f1e4bd] hover:underline">
                Create an account
              </Link>
              .
            </p>

            {initialMaintenanceMode ? (
              <div className="mt-6 rounded-lg border border-[#6b5523] bg-[#2a2314] px-4 py-3 text-sm text-[#e8d5a3]">
                Maintenance is in progress. Sign in may be limited to administrators.
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="mt-6 rounded-lg border border-[#7b3a3a] bg-[#2c1818] px-4 py-3 text-sm text-[#f0b4b4]"
              >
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
                  className="mt-2 h-11 w-full rounded-md border border-[#2d4158] bg-[#101c2d] px-3.5 text-[0.94rem] text-[#eef2f8] outline-none placeholder:text-[#6c7e94] focus:border-[#6f9bc9] focus:ring-2 focus:ring-[#3d6fa8]/35"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="login-password" className="lr-label block">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-[#96b9e3] hover:underline"
                  >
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
                    className="h-11 w-full rounded-md border border-[#2d4158] bg-[#101c2d] px-3.5 pr-20 text-[0.94rem] text-[#eef2f8] outline-none placeholder:text-[#6c7e94] focus:border-[#6f9bc9] focus:ring-2 focus:ring-[#3d6fa8]/35"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-[#aab7c9] hover:text-white"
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

            <p className="mt-5 text-xs leading-relaxed text-[#8d9cb0]">
              By signing in you agree to the{" "}
              <Link href="/terms" className="underline hover:text-white">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline hover:text-white">
                Privacy Notice
              </Link>
              . Forgot your password? Use the recovery link above.
            </p>

            {!registrationOpen ? (
              <p className="mt-4 rounded-md border border-[#2d4158] bg-[#101c2d] px-3 py-2 text-xs text-[#aab7c9]">
                New registrations are paused right now. Existing accounts can still sign in.
              </p>
            ) : null}
          </div>
        </div>
        <footer className="border-t border-[#24364c] px-5 py-4 text-center text-xs text-[#7f91a8] sm:px-10">
          Lorsain · Republic of Terena ·{" "}
          <Link href="/about" className="hover:text-white">
            About
          </Link>{" "}
          ·{" "}
          <Link href="/privacy" className="hover:text-white">
            Privacy
          </Link>{" "}
          ·{" "}
          <Link href="/terms" className="hover:text-white">
            Terms
          </Link>
        </footer>
      </main>
    </div>
  );
}
