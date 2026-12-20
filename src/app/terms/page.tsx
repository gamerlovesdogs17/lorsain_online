import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";

export const metadata: Metadata = {
  title: sitePageTitle("Terms of use"),
  description:
    "Terms of use for Lorsain, a private fictional political simulation set in the Republic of Terena.",
};

export default function TermsPage() {
  return (
    <div className="lr-page">
      <div className="lr-container max-w-4xl py-8 md:py-12">
        <header className="lr-banner lr-banner-pad">
          <p className="lr-eyebrow">Private-project notice · Last updated December 2026</p>
          <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
            Terms of use
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
            Lorsain is a private, non-commercial, fictional political simulation. By creating an
            account or using the service you agree to these concise terms.
          </p>
        </header>

        <div className="mt-5 space-y-5">
          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">A fictional world</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              The Republic of Terena, its parties, politicians, laws, geography and economy are
              fictional. Nothing in the simulation is real-world political advice, a prediction or
              a statement of endorsement. All characters, parties and news posts are in-character
              game content.
            </p>
          </section>

          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">Eligibility and accounts</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              You must be old enough to use online services in your jurisdiction and meet the age
              confirmation shown at registration. Provide accurate account information, keep your
              password secure and do not share your account. You are responsible for activity under
              your account.
            </p>
          </section>

          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">Fair play</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Do not attack, overload or attempt to bypass the service, its security or other
              players&apos; accounts. Do not use automated tools to gain an unfair advantage,
              exploit bugs or manipulate the simulation. Do not post unlawful, harassing or
              hateful content, or reveal another person&apos;s private information. The
              administration may moderate content, restrict accounts or remove access to protect
              the project and its players.
            </p>
          </section>

          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title !text-[1.25rem]">Changes and availability</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              This is a private project offered as-is, without warranties, and it may change, pause
              or end at any time. Game balance, features and world state may be adjusted for
              maintenance or testing. These terms may be updated; the current version is published
              on this page.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Questions about these terms or your data can be sent through the{" "}
              <Link href="/contact" className="lr-link">contact page</Link>. See also the{" "}
              <Link href="/privacy" className="lr-link">privacy notice</Link>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
