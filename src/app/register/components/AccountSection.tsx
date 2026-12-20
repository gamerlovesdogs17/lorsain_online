"use client";

import { Input, Label } from "@/components/ui";
import { useState } from "react";

/** Kept for compatibility with the parent registration page. External sign-in is not offered. */
export interface SocialAvailability {
  available: boolean;
  reason: "not_configured" | "test_mode" | null;
}

type SocialProvider = "discord" | "google" | "apple";

interface AccountSectionProps {
  discordLinkRequired?: boolean | null;
  linkDiscordAfterSignup?: boolean;
  onLinkDiscordChange?: (value: boolean) => void;
  formData: {
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
    adminKey: string;
    referralCode: string;
    testSecret: string;
  };
  testMode?: boolean;
  discord?: SocialAvailability | null;
  google?: SocialAvailability | null;
  apple?: SocialAvailability | null;
  showAdminKey?: boolean;
  onSocialRegister?: (provider: SocialProvider, referralCode: string | null) => void;
  onChange: (updates: Partial<AccountSectionProps["formData"]>) => void;
}

/** Local Lorsain account fields. No Google, Discord, Apple or referral gate. */
export function AccountSection({
  formData,
  testMode,
  showAdminKey,
  onChange,
}: AccountSectionProps) {
  const [showPassword, setShowPassword] = useState(false);
  const passwordTooShort = formData.password.length > 0 && formData.password.length < 8;
  const passwordMismatch =
    formData.confirmPassword.length > 0 && formData.password !== formData.confirmPassword;

  return (
    <section className="lr-card lr-card-pad lr-auth-section">
      <div className="border-b border-[var(--lr-divider)] pb-4">
        <p className="lr-eyebrow">Private account</p>
        <h2 className="mt-1.5 text-[1.35rem] font-semibold text-[var(--lr-ink)]">
          Create your Lorsain account
        </h2>
        <p className="mt-1 text-sm text-[var(--lr-muted)]">
          A local username, email address and password. Nothing else is required.
        </p>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={formData.email}
            onChange={(e) => onChange({ email: e.target.value })}
            placeholder="you@example.com"
            className="mt-1.5 bg-[var(--lr-surface-subtle)]"
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            type="text"
            autoComplete="username"
            required
            value={formData.username}
            onChange={(e) => onChange({ username: e.target.value })}
            placeholder="Your public handle"
            className="mt-1.5 bg-[var(--lr-surface-subtle)]"
          />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <div className="relative mt-1.5">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={formData.password}
              onChange={(e) => onChange({ password: e.target.value })}
              placeholder="At least 8 characters"
              className="bg-[var(--lr-surface-subtle)] pr-16"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-[var(--lr-muted)] hover:text-[var(--lr-ink)]"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          {passwordTooShort ? (
            <p className="mt-1 text-xs text-[var(--lr-warning)]">Use at least 8 characters.</p>
          ) : null}
        </div>
        <div>
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <Input
            id="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            value={formData.confirmPassword}
            onChange={(e) => onChange({ confirmPassword: e.target.value })}
            placeholder="Repeat your password"
            className="mt-1.5 bg-[var(--lr-surface-subtle)]"
          />
          {passwordMismatch ? (
            <p className="mt-1 text-xs text-[var(--lr-negative)]">Passwords do not match.</p>
          ) : null}
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="referralCode">
            Invitation code <span className="font-normal text-[var(--lr-muted)]">(optional)</span>
          </Label>
          <Input
            id="referralCode"
            type="text"
            value={formData.referralCode}
            onChange={(e) => onChange({ referralCode: e.target.value })}
            className="mt-1.5 bg-[var(--lr-surface-subtle)] font-mono text-xs"
            maxLength={36}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        {testMode ? (
          <div className="sm:col-span-2">
            <Label htmlFor="testSecret">Test secret</Label>
            <Input
              id="testSecret"
              type="password"
              value={formData.testSecret}
              onChange={(e) => onChange({ testSecret: e.target.value })}
              className="mt-1.5 bg-[var(--lr-surface-subtle)]"
              placeholder="Required in test mode"
            />
          </div>
        ) : null}
        {showAdminKey ? (
          <div className="sm:col-span-2">
            <Label htmlFor="adminKey">Administrator key (optional)</Label>
            <Input
              id="adminKey"
              type="password"
              value={formData.adminKey}
              onChange={(e) => onChange({ adminKey: e.target.value })}
              className="mt-1.5 bg-[var(--lr-surface-subtle)]"
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
