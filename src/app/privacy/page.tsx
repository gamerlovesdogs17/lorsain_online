import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";

export const metadata: Metadata = {
  title: sitePageTitle("Privacy notice"),
  description:
    "Privacy notice for Lorsain, a private political simulation: what account and gameplay data is collected, why, and how to request access or deletion.",
};

export default function PrivacyPage() {
  return (
    <div className="lr-page">
      <div className="lr-container max-w-4xl py-8 md:py-12">
        <header className="lr-header">
          <p className="lr-kicker">Private-project notice · Last updated December 2026</p>
          <h1 className="lr-title mt-1">Privacy notice</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
            This notice explains what data Lorsain collects, why it is needed, who can see it and
            how to ask for a copy or deletion. It replaces the inherited commercial policy that
            described services this project no longer operates.
          </p>
        </header>

        <div className="mt-5 space-y-5">
          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">What we collect</h2>
            <ul className="mt-3 list-inside list-disc space-y-2 text-sm leading-relaxed text-[var(--muted)]">
              <li>
                <strong className="text-[var(--foreground)]">Account data:</strong> email address,
                username, a securely hashed password, account creation date and session security
                records such as IP address and user agent used to protect sessions and prevent
                abuse.
              </li>
              <li>
                <strong className="text-[var(--foreground)]">Gameplay data:</strong> your character,
                party membership, offices, actions, finances, policies, commitments and in-game
                messages or news posts you create.
              </li>
              <li>
                <strong className="text-[var(--foreground)]">Operational logs:</strong> limited
                technical logs used to keep the service secure, diagnose errors and prevent abuse.
                This project uses no advertising networks or third-party analytics trackers.
              </li>
            </ul>
          </section>

          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">How it is used</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Account data is used only to authenticate you, secure your account, enforce the rules
              and operate the simulation. Public profile fields such as your character name, party
              and offices are visible to other players as part of gameplay. Your email address is
              not shown publicly.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              We do not sell personal data. We do not share it with advertisers, social networks or
              external sign-in providers. Data is processed on servers used to run this private
              project.
            </p>
          </section>

          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">Retention and security</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Account and gameplay records are kept while your account exists and as needed to
              maintain the simulation and investigate abuse. Passwords are stored only as salted
              hashes. Sessions use signed, protected cookies. Registration includes age and terms
              confirmation and may include abuse-protection challenges.
            </p>
          </section>

          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">Your choices</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              You may ask for a copy of your account data or deletion of your account and personal
              data. You may also ask for correction of inaccurate account information. Use the{" "}
              <Link href="/contact" className="lr-link">
                contact page
              </Link>{" "}
              and include your username. Privacy and account-security requests are prioritised.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              If you are below the age required to use online services in your jurisdiction, do not
              register. See the{" "}
              <Link href="/terms" className="lr-link">
                terms of use
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
