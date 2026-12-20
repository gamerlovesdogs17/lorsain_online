"use client";

import Link from "next/link";
import Image from "next/image";
import { CDN_LOGO_URL, CDN_HERO_LINCOLN_URL } from "@/lib/images/staticCdnAssets";
import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  OAUTH_DEVICE_KEY_COOKIE,
  OAUTH_FINGERPRINT_COOKIE,
  OAUTH_FINGERPRINT_MAX_AGE_SECONDS,
  OAUTH_REFERRAL_CODE_COOKIE,
} from "@/lib/auth/oauthFingerprint";
import {
  getFingerprintForSubmission,
  scheduleFingerprintCapture,
} from "@/lib/utils/fingerprintCapture";
import { getOrCreateDeviceKey } from "@/lib/utils/deviceKey";
import { Button } from "@/components/ui";
import { AccountSection, type SocialAvailability } from "./components/AccountSection";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { normalizeReferralCode } from "@/lib/auth/normalizeReferralCode";
import { sendIntakeBeaconOnce } from "@/lib/analytics/intakeBeacon";

const TURNSTILE_ENABLED = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

/**
 * `heroImageUrl` is resolved server-side from the world's seed year (see
 * `page.tsx`) so a 1953 world does not greet new players with a US Civil War
 * monument. Undefined only when the DB read failed, in which case the
 * era-neutral Lincoln hero is the deliberate fallback.
 */
export default function RegisterPageClient({
  heroImageUrl,
  initialDiscordLinkRequired = null,
}: {
  heroImageUrl?: string;
  initialDiscordLinkRequired?: boolean | null;
}) {
  const t = useTranslations("auth.register");
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);
  const [deviceKey, setDeviceKey] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");

  const [testMode, setTestMode] = useState(false);
  // Which signup routes this deployment can actually complete. Null until the
  // server answers, so the buttons are never disabled on a slow network.
  const [discordLinkRequired, setDiscordLinkRequired] = useState(initialDiscordLinkRequired);
  const [linkDiscordAfterSignup, setLinkDiscordAfterSignup] = useState(false);
  const [discordSignup, setDiscordSignup] = useState<SocialAvailability | null>(null);
  const [googleSignup, setGoogleSignup] = useState<SocialAvailability | null>(null);
  const [appleSignup, setAppleSignup] = useState<SocialAvailability | null>(null);
  const showAdminKey = searchParams.get("admin") === "1";

  // Anonymous intake counts: how many reach the page, and how many begin.
  useEffect(() => {
    sendIntakeBeaconOnce("signup_viewed", "signup_viewed", { surface: "register" });
  }, []);
  const markSignupStarted = (method: "email" | "google" | "discord" | "apple") =>
    sendIntakeBeaconOnce("signup_started", "signup_started", { surface: "register", method });

  // Scroll to error when it appears
  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [error]);

  // Form data (account fields only)
  const [formData, setFormData] = useState({
    email: "",
    username: "",
    password: "",
    confirmPassword: "",
    adminKey: "",
    referralCode: "",
    testSecret: "",
    termsAccepted: false,
    ageConfirmed: false,
  });

  // Prefill referral from share links (?ref= / ?referral=)
  useEffect(() => {
    const fromQuery =
      normalizeReferralCode(searchParams.get("ref")) ??
      normalizeReferralCode(searchParams.get("referral"));
    if (!fromQuery) return;
    setFormData((prev) => (prev.referralCode ? prev : { ...prev, referralCode: fromQuery }));
  }, [searchParams]);

  // Check test mode on mount; fingerprint capture is deferred to idle because
  // its canvas/WebGL/audio probes otherwise run during hydration of the form.
  useEffect(() => {
    scheduleFingerprintCapture();
    setDeviceKey(getOrCreateDeviceKey());

    const fetchSignupMethods = async () => {
      try {
        const res = await fetch("/api/auth/signup-methods");
        if (res.ok) {
          const data = await res.json();
          setTestMode(data.testMode ?? false);
          setDiscordSignup(data.discord ?? null);
          if (typeof data.discordLinkRequired === "boolean")
            setDiscordLinkRequired(data.discordLinkRequired);
          setGoogleSignup(data.google ?? null);
          setAppleSignup(data.apple ?? null);
        }
      } catch {
        // silent
      }
    };
    fetchSignupMethods();
  }, []);

  const beginSocialRegistration = async (
    provider: "discord" | "google" | "apple",
    referralCode: string | null
  ) => {
    markSignupStarted(provider);
    const captured = await getFingerprintForSubmission();
    const cookieSuffix = `; max-age=${OAUTH_FINGERPRINT_MAX_AGE_SECONDS}; path=/; samesite=lax${
      window.location.protocol === "https:" ? "; secure" : ""
    }`;
    if (captured.hash) {
      document.cookie = `${OAUTH_FINGERPRINT_COOKIE}=${encodeURIComponent(captured.hash)}${cookieSuffix}`;
    }
    if (deviceKey) {
      document.cookie = `${OAUTH_DEVICE_KEY_COOKIE}=${encodeURIComponent(deviceKey)}${cookieSuffix}`;
    }
    const code = normalizeReferralCode(referralCode);
    if (code) {
      document.cookie = `${OAUTH_REFERRAL_CODE_COOKIE}=${encodeURIComponent(code)}${cookieSuffix}`;
      setFormData((prev) => ({ ...prev, referralCode: code }));
    }
    window.location.href = `/api/auth/${provider}/login`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    // Account validation
    if (!formData.email || !formData.username || !formData.password) {
      setError(t("errors.fillRequired"));
      setIsLoading(false);
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError(t("errors.passwordsMismatch"));
      setIsLoading(false);
      return;
    }

    if (formData.password.length < 8) {
      setError(t("errors.passwordMin"));
      setIsLoading(false);
      return;
    }

    if (!formData.termsAccepted) {
      setError(t("errors.acceptTerms"));
      setIsLoading(false);
      return;
    }

    if (!formData.ageConfirmed) {
      setError(t("errors.confirmAge"));
      setIsLoading(false);
      return;
    }

    if (TURNSTILE_ENABLED && !turnstileToken) {
      setError(t("errors.completeChallenge"));
      setIsLoading(false);
      return;
    }

    try {
      // Step 1: Create account
      const captured = await getFingerprintForSubmission();
      const registerRes = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.email,
          username: formData.username,
          password: formData.password,
          adminKey: formData.adminKey || undefined,
          referralCode: normalizeReferralCode(formData.referralCode) || undefined,
          testSecret: formData.testSecret || undefined,
          ageConfirmed: formData.ageConfirmed,
          termsAccepted: formData.termsAccepted,
          fingerprint: captured.hash,
          fingerprintComponents: captured.hash ? captured.components : undefined,
          deviceKey: deviceKey || undefined,
          turnstileToken: turnstileToken || undefined,
        }),
      });

      const registerData = await registerRes.json();

      if (!registerRes.ok) {
        throw new Error(registerData.error || t("errors.registrationFailed"));
      }

      await import("@/lib/analytics/capture")
        .then(({ rememberAccountCreated }) => rememberAccountCreated(registerData.userId))
        .catch(() => {});

      // Step 2: Auto-login
      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.email,
          password: formData.password,
          fingerprint: captured.hash,
          fingerprintComponents: captured.hash ? captured.components : undefined,
          deviceKey: deviceKey || undefined,
        }),
      });

      if (!loginRes.ok) {
        throw new Error(t("errors.accountCreatedLoginFailed"));
      }

      // Launch character creation immediately after account setup. Use a full
      // navigation so the AuthDataProvider remounts with the freshly set
      // session cookie — soft navigation leaves it stuck in the logged-out
      // state captured on the register page mount.
      window.location.assign("/create-character");
      return;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
      setIsLoading(false);
    }
  };

  return (
    <div className="lr-page">
      <header className="border-b border-[#24364c] bg-[#0b111c]/95">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <Image src="/brand/lorsain-mark.svg" alt="Lorsain" width={36} height={36} className="rounded-lg" priority />
            <span className="font-[family-name:var(--font-fraunces)] text-xl font-semibold tracking-wide text-[#f1e4bd]">
              Lorsain
            </span>
          </Link>
          <Link href="/login" className="text-sm text-[#aab7c9] hover:text-white">
            Already have an account? <span className="font-semibold text-[#f1e4bd]">Sign in</span>
          </Link>
        </div>
      </header>

      <section className="border-b border-[#24364c] bg-[#0f1c2e]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-14">
          <p className="lr-eyebrow">Registration</p>
          <h1 className="mt-2 max-w-3xl font-[family-name:var(--font-fraunces)] text-[2.35rem] font-semibold leading-[1.08] text-[#f4f7fb] sm:text-[3rem]">
            Take your place in the Republic of Terena.
          </h1>
          <p className="mt-4 max-w-2xl text-[0.98rem] leading-relaxed text-[#c5d0e0]">
            Create a local account, then a short conversation will set up your politician,
            home region and party. You can explore the Atlas and Chronicle before you register.
          </p>
        </div>
      </section>

      <main className="relative mx-auto max-w-[860px] px-5 py-8 sm:px-8 sm:py-12">
        {testMode && (
          <div
            role="status"
            className="relative mb-5 flex items-center gap-3 rounded-lg border border-secondary/30 bg-secondary/10 px-4 py-3 text-body text-secondary shadow-card"
          >
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5"
              />
            </svg>
            {t("testModeNotice")}
          </div>
        )}

        {error && (
          <div
            ref={errorRef}
            role="alert"
            className="relative mb-5 flex items-center gap-3 rounded-lg border border-error/30 bg-error/10 px-4 py-3 text-body text-error shadow-card"
          >
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z"
              />
            </svg>
            {error}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          onFocusCapture={(e) => {
            if (e.target instanceof HTMLInputElement) markSignupStarted("email");
          }}
          className="relative space-y-5"
        >
          {/* Account Information */}
          <AccountSection
            formData={{
              email: formData.email,
              username: formData.username,
              password: formData.password,
              confirmPassword: formData.confirmPassword,
              adminKey: formData.adminKey,
              referralCode: formData.referralCode,
              testSecret: formData.testSecret,
            }}
            testMode={testMode}
            discord={discordSignup}
            discordLinkRequired={discordLinkRequired}
            linkDiscordAfterSignup={linkDiscordAfterSignup}
            onLinkDiscordChange={setLinkDiscordAfterSignup}
            google={googleSignup}
            apple={appleSignup}
            showAdminKey={showAdminKey}
            onSocialRegister={beginSocialRegistration}
            onChange={(updates) => setFormData((prev) => ({ ...prev, ...updates }))}
          />

          {/* Submit area */}
          <div className="relative overflow-hidden rounded-xl border border-card-border bg-card p-5 shadow-panel sm:p-7">
            <div className="mb-6 space-y-3 rounded-lg border border-card-border bg-card-muted p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={formData.termsAccepted}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, termsAccepted: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-card-border accent-primary"
                />
                <span className="text-body-sm leading-relaxed text-muted">
                  {t.rich("termsCheckbox", {
                    terms: (chunks) => (
                      <Link href="/terms" target="_blank" className="text-primary hover:underline">
                        {chunks}
                      </Link>
                    ),
                    privacy: (chunks) => (
                      <Link
                        href="/privacy"
                        target="_blank"
                        className="text-primary hover:underline"
                      >
                        {chunks}
                      </Link>
                    ),
                  })}
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={formData.ageConfirmed}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, ageConfirmed: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-card-border accent-primary"
                />
                <span className="text-body-sm leading-relaxed text-muted">{t("ageCheckbox")}</span>
              </label>
            </div>
            {TURNSTILE_ENABLED && (
              <div className="flex justify-center sm:justify-start">
                <TurnstileWidget
                  onVerify={setTurnstileToken}
                  onExpire={() => setTurnstileToken("")}
                />
              </div>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                isLoading={isLoading}
                disabled={TURNSTILE_ENABLED && !turnstileToken}
                size="lg"
                className="w-full sm:w-auto sm:min-w-60"
              >
                {isLoading ? t("creatingAccount") : t("createAccount")}
              </Button>
            </div>
          </div>
        </form>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#24364c] bg-[#0d1726]">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-3 px-5 py-5 text-xs text-[#8d9cb0] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>Lorsain is a private, non-commercial political simulation.</p>
          <div className="flex gap-4">
            <Link href="/about" className="hover:text-white">About</Link>
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
            <Link href="/terms" className="hover:text-white">Terms</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
