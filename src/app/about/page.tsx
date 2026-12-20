import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";

export const metadata: Metadata = {
  title: sitePageTitle("About"),
  description:
    "Lorsain is a private, browser-based political simulation set in the fictional Republic of Terena. Create a politician, join an Assembly party, contest elections and shape the Republic.",
};

export default function AboutPage() {
  return (
    <div className="lr-page">
      <div className="lr-container max-w-4xl py-8 md:py-12">
        <header className="lr-header">
          <p className="lr-kicker">About the project</p>
          <h1 className="lr-title mt-1">The Republic of Terena awaits</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
            Lorsain is an independent, private-project political simulation. Its world, geography,
            institutions and currency are fictional. It is not affiliated with any real government,
            political party or organisation.
          </p>
        </header>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <section className="lr-card lr-card-pad">
            <p className="lr-kicker">The simulation</p>
            <h2 className="lr-section-title mt-1 !text-[1.35rem]">A living republic</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Terena is the only active country in Lorsain. It has 21 provinces and 48 Assembly
              constituencies. One real hour advances the game clock by one week. Players create a
              citizen, join one of the political parties, campaign, propose and vote on bills and
              negotiate with non-player politicians.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              The National Assembly has 420 seats elected by single transferable vote. The President
              is head of state and head of government under a dual-mandate constitution. The
              economy, public finances and public administration run continuously, online or
              offline.
            </p>
          </section>

          <section className="lr-card lr-card-pad">
            <p className="lr-kicker">What to do first</p>
            <h2 className="lr-section-title mt-1 !text-[1.35rem]">Your first steps</h2>
            <ol className="mt-3 list-inside list-decimal space-y-2 text-sm leading-relaxed text-[var(--muted)]">
              <li>Create a local account with an email address and password.</li>
              <li>Create your character and choose a home province and policy positions.</li>
              <li>Open your citizen dashboard to see actions, influence and commitments.</li>
              <li>Join a party and meet its leadership at party headquarters.</li>
              <li>Explore the Assembly, the Constitution and the national atlas.</li>
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/register" className="lr-btn lr-btn-primary lr-btn-sm">
                Create an account
              </Link>
              <Link href="/login" className="lr-btn lr-btn-sm">
                Sign in
              </Link>
              <Link href="/constitution" className="lr-btn lr-btn-sm">
                Read the Constitution
              </Link>
            </div>
          </section>

          <section className="lr-card lr-card-pad">
            <p className="lr-kicker">How it is run</p>
            <h2 className="lr-section-title mt-1 !text-[1.35rem]">A private project</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Lorsain is maintained by a small volunteer team as a private, non-commercial project.
              There are no subscriptions, donations, advertising networks or external sign-in
              providers. See the{" "}
              <Link href="/privacy" className="lr-link">
                privacy notice
              </Link>{" "}
              for what data is kept and how it is used.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              The simulation engine builds on the open A House Divided codebase. Upstream
              attribution and licence notices are preserved in the repository.
            </p>
          </section>

          <section className="lr-card lr-card-pad">
            <p className="lr-kicker">Support</p>
            <h2 className="lr-section-title mt-1 !text-[1.35rem]">Help and contact</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              For account, privacy or bug enquiries, use the{" "}
              <Link href="/contact" className="lr-link">
                contact page
              </Link>
              . Account and privacy requests are prioritised. There is no public Discord or chat
              service attached to this project.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              The terms of use are set out in the{" "}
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
