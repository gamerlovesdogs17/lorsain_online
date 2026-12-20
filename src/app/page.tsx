import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/auth";
import { publicPageMetadata } from "@/lib/siteMetadata";
import { isSingleplayer } from "@/lib/singleplayer";
import { getDb } from "@/lib/mongodb";
import { singleplayerStatus } from "@/lib/singleplayerServer";
import { formatLorsainCompact } from "@/lib/currency/lorsainCurrency";
import geography from "@/lib/countries/ter/data/terena_geography.json";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata({
    title: "Lorsain | Political simulation in the Republic of Terena",
    description:
      "A persistent fictional political simulation. Contest the 420-seat National Assembly, lead a party, and govern the Republic of Terena.",
    pathname: "/",
  });
}

const OFFICES = [
  {
    office: "The Presidency",
    detail: "Head of state and chief executive, elected nationally for a five-year term.",
    href: "/government",
  },
  {
    office: "National Assembly",
    detail: "420 members elected by single transferable vote across 48 constituencies.",
    href: "/assembly",
  },
  {
    office: "The Parties",
    detail: "Seven founding parties, regional organizations, and room for new movements.",
    href: "/parties",
  },
  {
    office: "The Constitution",
    detail: "A navigable supreme law with founding arrangements and operative alternatives.",
    href: "/constitution",
  },
];

export default async function LandingPage() {
  if (isSingleplayer()) {
    const status = await singleplayerStatus(await getDb());
    if (!status.hasWorld) redirect("/singleplayer");
    if (status.mode === "worldsim") redirect("/singleplayer/worldsim");
    if (!status.hasCharacter) redirect("/create-character");
    redirect("/profile");
  }

  const user = await getAuthUser();
  if (user) redirect("/dashboard");

  return (
    <div className="lr-page">
      <section className="relative overflow-hidden border-b border-[#24364c]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "radial-gradient(760px 420px at 82% 12%, rgba(201,162,39,0.16), transparent 65%), radial-gradient(700px 460px at 12% 8%, rgba(61,111,168,0.22), transparent 65%)",
          }}
        />
        <div className="lr-container relative grid gap-12 py-16 md:py-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:items-center">
          <div>
            <p className="lr-eyebrow">
              <Image src="/brand/lorsain-mark.svg" alt="" width={22} height={22} className="rounded" />
              Republic of Terena · Persistent political simulation
            </p>
            <h1 className="lr-display mt-5 max-w-[14ch]">
              The Republic is in session.
            </h1>
            <p className="lr-lede mt-6 text-[1.06rem]">
              Take a seat in the National Assembly, build a party from the constituency up, and
              govern a living republic of 72 million people. Every mandate, ministry and headline
              belongs to the players.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className="lr-btn lr-btn-primary min-h-12 px-6 text-[0.95rem]">
                Join the republic
              </Link>
              <Link href="/login" className="lr-btn lr-btn-steel min-h-12 px-6 text-[0.95rem]">
                Sign in
              </Link>
              <Link href="/atlas" className="lr-btn lr-btn-ghost min-h-12 px-5">
                Explore the national atlas
              </Link>
            </div>
            <dl className="mt-11 grid max-w-2xl grid-cols-2 gap-5 border-t border-[#2d4158] pt-6 sm:grid-cols-4">
              {[
                ["72,000,000", "Citizens"],
                ["420", "Assembly seats"],
                ["48", "Constituencies"],
                ["21", "Regions"],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="sr-only">{label}</dt>
                  <dd className="lr-stat-value !text-[1.5rem]">{value}</dd>
                  <p className="lr-meta mt-1">{label}</p>
                </div>
              ))}
            </dl>
          </div>

          <div className="lr-banner lr-banner-pad">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="lr-eyebrow">National brief</p>
                <h2 className="mt-2 font-[family-name:var(--font-fraunces)] text-3xl font-semibold text-[#f4f7fb]">
                  A dual-mandate republic
                </h2>
              </div>
              <Image src="/brand/lorsain-mark-512.png" alt="" width={58} height={58} className="rounded-xl" />
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[#c5d0e0]">
              Terena is an independent fictional republic. Its President leads the executive, its
              unicameral Assembly writes the law, and its national currency is the{" "}
              <span className="font-semibold text-[#f1e4bd]">Ŧ</span>.
            </p>
            <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[#334a63] pt-5 text-sm">
              <div>
                <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Capital</dt>
                <dd className="mt-1 font-semibold text-white">Valen</dd>
              </div>
              <div>
                <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Currency</dt>
                <dd className="mt-1 font-semibold text-white">Terena Ŧ</dd>
              </div>
              <div>
                <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Assembly</dt>
                <dd className="mt-1 font-semibold text-white">National Assembly</dd>
              </div>
              <div>
                <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Opening economy</dt>
                <dd className="mt-1 font-semibold text-white">Ŧ{formatLorsainCompact(1_560_000_000_000).replace("Ŧ", "")}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="lr-container py-16 md:py-20">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="lr-eyebrow">Institutions</p>
            <h2 className="lr-title mt-2">A republic you can enter today</h2>
          </div>
          <p className="lr-lede !text-[0.92rem] md:max-w-md">
            Every screen in Lorsain is connected to the native simulation: real seats, real
            legislation, real money, and real consequences.
          </p>
        </div>
        <div className="lr-grid lr-grid-4 mt-8">
          {OFFICES.map((item) => (
            <Link key={item.office} href={item.href} className="lr-card lr-card-pad lr-card-rule group block transition-colors hover:border-[#6f9bc9]">
              <h3 className="lr-section-title !text-[1.12rem]">{item.office}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{item.detail}</p>
              <span className="mt-4 inline-flex text-xs font-semibold uppercase tracking-[0.12em] text-[#c9a227]">
                Enter →
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="border-y border-[#24364c] bg-[#0d1726]">
        <div className="lr-container grid gap-10 py-16 md:grid-cols-3">
          <div>
            <p className="lr-eyebrow">The Chronicle</p>
            <h2 className="lr-title mt-2 !text-[1.8rem]">The national newspaper</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#aab7c9]">
              Elections, floor votes, party leadership and fiscal trouble are reported in the
              distinctive fictional broadsheet of Terena.
            </p>
            <Link href="/chronicle" className="lr-btn lr-btn-sm mt-5">
              Read the Chronicle
            </Link>
          </div>
          <div>
            <p className="lr-eyebrow">The Atlas</p>
            <h2 className="lr-title mt-2 !text-[1.8rem]">From Valen to Shuma</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#aab7c9]">
              Explore the canonical Lorsain map: 21 regions and 48 constituencies with population,
              representation and economic overlays.
            </p>
            <Link href="/atlas" className="lr-btn lr-btn-sm mt-5">
              Open the atlas
            </Link>
          </div>
          <div>
            <p className="lr-eyebrow">The Constitution</p>
            <h2 className="lr-title mt-2 !text-[1.8rem]">Supreme law, made legible</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#aab7c9]">
              Browse the founding settlement, operative articles and the amendment catalogue with
              clear status labels.
            </p>
            <Link href="/constitution" className="lr-btn lr-btn-sm mt-5">
              Read the Constitution
            </Link>
          </div>
        </div>
      </section>

      <section className="lr-container py-16">
        <div className="lr-banner lr-banner-pad flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <p className="lr-eyebrow">The floor is open</p>
            <h2 className="mt-2 font-[family-name:var(--font-fraunces)] text-3xl font-semibold text-[#f4f7fb]">
              Write your first chapter in Terena.
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#c5d0e0]">
              Registration takes a username, an email and a password. Character creation is a
              short conversation about who you are and where you stand.
            </p>
          </div>
          <Link href="/register" className="lr-btn lr-btn-primary min-h-12 shrink-0 px-6">
            Create your account
          </Link>
        </div>
        <p className="mt-5 text-center text-xs text-[#8d9cb0]">
          Regions are drawn from the canonical Lorsain geography ({geography.provinces.length} regions and{" "}
          {geography.constituencies.length} constituencies). No replacement boundaries are generated.
        </p>
      </section>
    </div>
  );
}
