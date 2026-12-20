"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  getFingerprintForSubmission,
  scheduleFingerprintCapture,
} from "@/lib/utils/fingerprintCapture";
import { getOrCreateDeviceKey } from "@/lib/utils/deviceKey";
import { AccountSection } from "./components/AccountSection";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { normalizeReferralCode } from "@/lib/auth/normalizeReferralCode";
import { sendIntakeBeaconOnce } from "@/lib/analytics/intakeBeacon";
import { LorsainFooter } from "@/components/lorsain/LorsainFooter";

const TURNSTILE_ENABLED = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

export default function RegisterPageClient({
  heroImageUrl: _heroImageUrl,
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
  const showAdminKey = searchParams.get("admin") === "1";

  useEffect(() => {
    sendIntakeBeaconOnce("signup_viewed", "signup_viewed", { surface: "register" });
  }, []);
  const markSignupStarted = (method: "email") =>
    sendIntakeBeaconOnce("signup_started", "signup_started", { surface: "register", method });

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [error]);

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

  useEffect(() => {
    const fromQuery =
      normalizeReferralCode(searchParams.get("ref")) ??
      normalizeReferralCode(searchParams.get("referral"));
    if (!fromQuery) return;
    setFormData((prev) => (prev.referralCode ? prev : { ...prev, referralCode: fromQuery }));
  }, [searchParams]);

  useEffect(() => {
    scheduleFingerprintCapture();
    setDeviceKey(getOrCreateDeviceKey());

    const fetchSignupMethods = async () => {
      try {
        const res = await fetch("/api/auth/signup-methods");
        if (res.ok) {
          const data = await res.json();
          setTestMode(data.testMode ?? false);
        }
      } catch {
        // silent
      }
    };
    fetchSignupMethods();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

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

      window.location.assign("/create-character");
      return;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
      setIsLoading(false);
    }
  };

  return (
    <div className="lr-page lr-auth-page">
      <div className="lr-auth-wrap">
        <div className="w-full max-w-[620px]">
          <div className="mb-4 text-center">
            <Link href="/" className="lr-auth-brand">
              <Image src="/brand/lorsain-mark.svg" alt="" width={40} height={40} priority />
              <span>Lorsain</span>
            </Link>
            <h1 className="lr-auth-title">Join Lorsain</h1>
            <p className="lr-auth-sub">
              Create your local account. Next you will choose your citizen, home province and party
              in the Republic of Terena.
            </p>
          </div>

          {testMode && (
            <div role="status" className="lr-alert mb-4">
              {t("testModeNotice")}
            </div>
          )}

          {error && (
            <div ref={errorRef} role="alert" className="lr-alert lr-alert-error mb-4">
              {error}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            onFocusCapture={(e) => {
              if (e.target instanceof HTMLInputElement) markSignupStarted("email");
            }}
            className="lr-auth-form space-y-4"
          >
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
              showAdminKey={showAdminKey}
              onChange={(updates) => setFormData((prev) => ({ ...prev, ...updates }))}
            />

            <div className="lr-card lr-card-pad lr-auth-section">
              <div className="lr-auth-check space-y-3">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={formData.termsAccepted}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, termsAccepted: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--lr-accent-ink)]"
                  />
                  <span className="text-sm leading-relaxed text-[#c3c9d1]">
                    {t.rich("termsCheckbox", {
                      terms: (chunks) => (
                        <Link
                          href="/terms"
                          target="_blank"
                          className="font-bold text-[#6ea8fe] hover:underline"
                        >
                          {chunks}
                        </Link>
                      ),
                      privacy: (chunks) => (
                        <Link
                          href="/privacy"
                          target="_blank"
                          className="font-bold text-[#6ea8fe] hover:underline"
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
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--lr-accent-ink)]"
                  />
                  <span className="text-sm leading-relaxed text-[#c3c9d1]">{t("ageCheckbox")}</span>
                </label>
              </div>
              {TURNSTILE_ENABLED && (
                <div className="mt-4 flex justify-center">
                  <TurnstileWidget
                    onVerify={setTurnstileToken}
                    onExpire={() => setTurnstileToken("")}
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={isLoading || (TURNSTILE_ENABLED && !turnstileToken)}
                className="lr-btn lr-btn-primary mt-4 h-11 w-full"
              >
                {isLoading ? t("creatingAccount") : t("createAccount")}
              </button>
            </div>
          </form>

          <p className="lr-auth-foot">
            Already have an account? <Link href="/login">Sign in</Link>
          </p>
        </div>
      </div>
      <LorsainFooter />
    </div>
  );
}
