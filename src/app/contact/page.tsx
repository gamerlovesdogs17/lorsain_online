import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";

export const metadata: Metadata = {
  title: sitePageTitle("Contact"),
  description: "Contact the Lorsain team for account, privacy or bug enquiries.",
};

export default function ContactPage() {
  return (
    <div className="lr-page">
      <div className="lr-container max-w-3xl py-8 md:py-12">
        <header className="lr-banner lr-banner-pad">
          <p className="lr-eyebrow">Support</p>
          <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
            Contact
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
            Lorsain is run by a small volunteer team. There is no public Discord or chat service
            attached to this project.
          </p>
        </header>

        <section className="lr-card lr-card-pad mt-5">
          <h2 className="lr-section-title !text-[1.25rem]">Email</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            For account issues, privacy requests, bug reports or general enquiries, email the team.
            Include your in-game username and, for bug reports, the page you were on and roughly
            what happened. Account-security and privacy requests are prioritised.
          </p>
          <a
            href="mailto:admin@lorsain.online"
            className="lr-btn lr-btn-steel mt-4 inline-flex"
          >
            admin@lorsain.online
          </a>
          <p className="mt-4 border-t border-[var(--card-border)] pt-4 text-xs leading-relaxed text-[var(--muted)]">
            We aim to reply within a few days. Do not send passwords or other secrets by email.
            See the <Link href="/privacy" className="lr-link">privacy notice</Link> and{" "}
            <Link href="/terms" className="lr-link">terms of use</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
