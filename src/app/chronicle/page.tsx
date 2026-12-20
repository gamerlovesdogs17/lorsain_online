import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getNewsFeed } from "@/lib/news/queries/newsQueries";
import { sitePageTitle } from "@/lib/siteBrand";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("The Terena Chronicle"),
  description:
    "The Terena Chronicle: national news, political dispatches and the official wire of the Republic of Terena.",
};

function formatDate(value: string): string {
  try {
    return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return "";
  }
}

function excerpt(text: string, length: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length).trimEnd()}...` : clean;
}

export default async function ChroniclePage() {
  const db = await getDb();
  const user = await getAuthUser().catch(() => null);
  const [articleFeed, wireFeed] = await Promise.all([
    getNewsFeed(db, { limit: 24, offset: 0, authorId: null, feed: "article", userId: user?.userId ?? null }),
    getNewsFeed(db, { limit: 10, offset: 0, authorId: null, feed: "wire", userId: user?.userId ?? null }),
  ]);

  const articles = articleFeed.posts;
  const wire = wireFeed.posts;
  const lead = articles[0];
  const secondary = articles.slice(1, 5);
  const more = articles.slice(5, 20);
  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-card overflow-hidden">
          <div className="border-b-4 border-double border-[#c9a227] bg-[#0d1b2e] px-5 py-7 text-center md:px-10 md:py-9">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.28em] text-[#c9a227]">
              Terena&apos;s journal of record · Established with the Republic
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.7rem] font-bold leading-none tracking-[-0.02em] text-[#f7f4ea] md:text-[4.2rem]">
              The Terena Chronicle
            </h1>
            <div className="mx-auto mt-4 flex max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-1 border-y border-[#334a63] py-2 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-[#b9c6d8]">
              <span>{today}</span>
              <span aria-hidden="true">·</span>
              <span>Valen, Republic of Terena</span>
              <span aria-hidden="true">·</span>
              <span>National edition</span>
            </div>
          </div>
          {wire.length > 0 ? (
            <div className="flex items-start gap-3 bg-[#12243a] px-5 py-2.5 text-xs text-[#c5d0e0] md:px-8">
              <span className="shrink-0 rounded bg-[#c9a227] px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-[#0d1b2e]">
                Wire
              </span>
              <p className="line-clamp-2 leading-relaxed">
                {wire.slice(0, 3).map((post, index) => (
                  <span key={post._id}>
                    {index > 0 ? <span className="px-2 text-[#6f8ba9]">·</span> : null}
                    <Link href={`/news/${post._id}`} className="hover:text-white hover:underline">
                      {post.title ?? excerpt(post.content, 90)}
                    </Link>
                  </span>
                ))}
              </p>
            </div>
          ) : null}
        </header>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--muted)]">
            Reporting from the capital, the provinces and the floor of the National Assembly.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/news" className="lr-btn lr-btn-sm">Full news desk</Link>
            <Link href="/news?feed=wire" className="lr-btn lr-btn-sm">Official wire</Link>
            <Link href="/news?tab=article" className="lr-btn lr-btn-steel lr-btn-sm">File a dispatch</Link>
          </div>
        </div>

        {!lead ? (
          <div className="lr-empty mt-5 !p-10">
            <p className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[var(--foreground)]">
              Today&apos;s edition is being set.
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed">
              No citizen dispatches have been filed yet. As the game clock advances, national
              developments appear on the wire and players can publish articles and comment on the
              affairs of the Republic.
            </p>
            <Link href="/news?tab=article" className="lr-btn lr-btn-steel mt-4">Write the first dispatch</Link>
          </div>
        ) : (
          <div className="lr-split mt-5">
            <div className="space-y-5">
              <article className="lr-card overflow-hidden">
                {lead.imageUrl ? (
                  <div className="relative h-56 w-full overflow-hidden bg-[#0d1b2e] md:h-72">
                    <Image src={lead.imageUrl} alt="" width={1200} height={720} unoptimized className="h-full w-full object-cover" />
                  </div>
                ) : null}
                <div className="p-5 md:p-7">
                  <p className="lr-eyebrow">Lead story · {formatDate(lead.createdAt)}</p>
                  <h2 className="mt-2 font-[family-name:var(--font-fraunces)] text-[1.8rem] font-semibold leading-[1.15] text-[var(--foreground)] md:text-[2.35rem]">
                    <Link href={`/news/${lead._id}`} className="hover:underline">{lead.title ?? "Dispatch from Terena"}</Link>
                  </h2>
                  <p className="mt-3 max-w-3xl text-[0.97rem] leading-relaxed text-[var(--muted)]">
                    {excerpt(lead.content, 360)}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                    <span className="font-semibold text-[var(--foreground)]">{lead.authorName}</span>
                    {lead.authorParty ? <span>{lead.authorParty}</span> : null}
                    <span>{lead.replyCount} replies</span>
                    <span>{(lead.reactions.agree ?? 0) + (lead.reactions.disagree ?? 0)} reactions</span>
                    <Link href={`/news/${lead._id}`} className="lr-link ml-auto font-semibold">Read the full story →</Link>
                  </div>
                </div>
              </article>

              {secondary.length > 0 ? (
                <div className="lr-grid lr-grid-2">
                  {secondary.map((post) => (
                    <article key={post._id} className="lr-card lr-card-pad">
                      <p className="lr-eyebrow">{formatDate(post.createdAt)}</p>
                      <h3 className="mt-1.5 font-[family-name:var(--font-fraunces)] text-[1.25rem] font-semibold leading-snug">
                        <Link href={`/news/${post._id}`} className="hover:underline">{post.title ?? "Dispatch from Terena"}</Link>
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{excerpt(post.content, 170)}</p>
                      <p className="mt-3 text-xs text-[var(--muted)]">
                        <span className="font-semibold text-[var(--foreground)]">{post.authorName}</span>
                        <span> · {post.replyCount} replies</span>
                      </p>
                    </article>
                  ))}
                </div>
              ) : null}

              {more.length > 0 ? (
                <section className="lr-card lr-card-pad">
                  <p className="lr-eyebrow">Latest dispatches</p>
                  <h2 className="lr-section-title mt-1 !text-[1.3rem]">From across the Republic</h2>
                  <div className="mt-4 divide-y divide-[var(--card-border)]">
                    {more.map((post) => (
                      <article key={post._id} className="grid gap-1 py-3 first:pt-0 last:pb-0 md:grid-cols-[140px_minmax(0,1fr)] md:gap-4">
                        <p className="text-xs text-[var(--muted)]">{formatDate(post.createdAt)}</p>
                        <div>
                          <h3 className="text-sm font-semibold leading-snug">
                            <Link href={`/news/${post._id}`} className="hover:underline">{post.title ?? "Dispatch from Terena"}</Link>
                          </h3>
                          <p className="mt-1 line-clamp-1 text-xs text-[var(--muted)]">{excerpt(post.content, 150)}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>

            <aside className="space-y-5">
              <section className="lr-card lr-card-pad">
                <p className="lr-eyebrow">Official wire</p>
                <h2 className="lr-section-title mt-1 !text-[1.15rem]">Notices of the Republic</h2>
                {wire.length === 0 ? (
                  <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                    No official notices have been issued in this world yet. Wire notices appear as
                    the native simulation processes elections, legislation and national events.
                  </p>
                ) : (
                  <ol className="mt-3 space-y-3">
                    {wire.map((post) => (
                      <li key={post._id} className="border-l-2 border-[#c9a227] pl-3">
                        <p className="text-xs text-[var(--muted)]">{formatDate(post.createdAt)}</p>
                        <Link href={`/news/${post._id}`} className="mt-0.5 block text-sm font-semibold leading-snug hover:underline">
                          {post.title ?? excerpt(post.content, 110)}
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section className="lr-card lr-card-pad">
                <p className="lr-eyebrow">Reader &amp; citizen desk</p>
                <h2 className="lr-section-title mt-1 !text-[1.15rem]">The letters page</h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                  Citizens of Terena may publish articles, respond to dispatches and react to the
                  national conversation. Publication rules apply.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/news" className="lr-btn lr-btn-steel lr-btn-sm">Open the news desk</Link>
                  <Link href="/country/ter/parties" className="lr-btn lr-btn-sm">Party press</Link>
                </div>
              </section>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
