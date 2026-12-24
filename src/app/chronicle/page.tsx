import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getNewsFeed } from "@/lib/news/queries/newsQueries";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { sitePageTitle } from "@/lib/siteBrand";
import { loadRecentOutletMedia } from "@/lib/civilSociety/views";
import { recordReadWireVisit } from "@/lib/onboarding/trackVisit";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("The Terena Chronicle"),
  description:
    "The Terena Chronicle: national news, political dispatches and the official wire of the Republic of Terena.",
};

function formatPublished(value: string): string {
  try {
    return new Date(value).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function excerpt(text: string, length: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length).trimEnd()}...` : clean;
}

export default async function ChroniclePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; author?: string }>;
}) {
  const { q: qParam, author: authorParam } = await searchParams;
  const query = (qParam ?? "").trim().slice(0, 80);
  const authorId = authorParam && /^[a-f0-9]{24}$/i.test(authorParam) ? authorParam : null;
  const filtered = Boolean(query || authorId);
  const db = await getDb();
  const user = await getAuthUser().catch(() => null);
  if (user) await recordReadWireVisit(db, user.userId).catch(() => false);
  const [articleFeed, wireFeed, world, outletMedia] = await Promise.all([
    getNewsFeed(db, {
      limit: 24,
      offset: 0,
      authorId,
      feed: "article",
      userId: user?.userId ?? null,
      search: query || null,
    }).catch(() => null),
    getNewsFeed(db, {
      limit: 10,
      offset: 0,
      authorId: null,
      feed: "wire",
      userId: user?.userId ?? null,
    }).catch(() => null),
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, startingYear: 1, preIterationTurns: 1, preIteration: 1 } }
      )
      .catch(() => null),
    loadRecentOutletMedia(db, 12).catch(() => []),
  ]);

  const articles = articleFeed?.posts ?? [];
  const wire = wireFeed?.posts ?? [];
  const feedFailed = !articleFeed && !wireFeed;
  const lead = articles[0];
  const secondary = articles.slice(1, 4);
  const more = articles.slice(4, 20);
  const filteredAuthorName = authorId ? (articles[0]?.authorName ?? null) : null;
  const calendar = world ? fictionalMonthYear(world) : null;
  const editionDate = calendar ? calendar.label : "Undated edition";

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Valen, Republic of Terena · National edition"
          title="The Terena Chronicle"
          lede="Terena's journal of record, established with the Republic. Citizen dispatches and the official wire report the affairs of the nation."
          emblem="chronicle"
          stats={[
            { label: "Edition", value: editionDate },
            ...(world ? [{ label: "Turn", value: world.currentTurn }] : []),
            { label: "Dispatches", value: articles.length },
          ]}
          actions={
            <Link
              href={user ? "/news?tab=article&compose=article" : "/login"}
              className="lr-btn lr-btn-sm"
            >
              {user ? "File a dispatch" : "Sign in to write"}
            </Link>
          }
        />
        <div className="lr-edition-line mt-2">
          <span>Edition of {editionDate}</span>
          {world ? <span aria-hidden="true">·</span> : null}
          {world ? <span>Turn {world.currentTurn}</span> : null}
          <span aria-hidden="true">·</span>
          <span>
            Edition dates follow the Terena calendar. Publication times are account timestamps.
          </span>
        </div>

        <form
          action="/chronicle"
          method="get"
          role="search"
          className="mt-4 flex flex-wrap items-center gap-2"
        >
          {authorId ? <input type="hidden" name="author" value={authorId} /> : null}
          <label htmlFor="chronicle-search" className="sr-only">
            Search the Chronicle
          </label>
          <input
            id="chronicle-search"
            name="q"
            defaultValue={query}
            maxLength={80}
            placeholder="Search dispatches"
            className="w-full max-w-xs rounded border border-[var(--lr-card-border)] px-3 py-1.5 text-sm"
          />
          <button type="submit" className="lr-btn lr-btn-sm">
            Search
          </button>
          {filtered ? (
            <Link href="/chronicle" className="lr-link text-sm font-semibold">
              Clear filters
            </Link>
          ) : null}
        </form>

        {wire.length > 0 ? (
          <div className="mt-4 flex flex-col gap-1 border-b border-[var(--lr-divider)] pb-4 sm:flex-row sm:items-start sm:gap-3">
            <span className="lr-status lr-status-accent shrink-0">Official wire</span>
            <p className="text-sm leading-relaxed text-[var(--lr-muted)]">
              {wire.slice(0, 3).map((post, index) => (
                <span key={post._id}>
                  {index > 0 ? <span className="px-2">·</span> : null}
                  <Link
                    href={`/news/post/${post._id}`}
                    className="text-[var(--lr-ink)] hover:text-[var(--lr-accent-ink)] hover:underline"
                  >
                    {post.title ?? excerpt(post.content, 90)}
                  </Link>
                </span>
              ))}
            </p>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--lr-ink)] py-3">
          <p className="text-sm text-[var(--lr-muted)]">
            Reporting from the capital, the provinces and the floor of the National Assembly.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/news?tab=article" className="lr-btn lr-btn-sm">
              News desk
            </Link>
            <Link href="/civil-society/media" className="lr-btn lr-btn-sm">
              Media desks
            </Link>
            <a href="#wire" className="lr-btn lr-btn-sm">
              Official wire
            </a>
          </div>
        </div>

        {filtered ? (
          <div className="lr-alert mt-4 flex flex-wrap items-center justify-between gap-2">
            <span>
              {query ? `Search results for "${query}"` : "Dispatches by one author"}
              {authorId && filteredAuthorName ? ` by ${filteredAuthorName}` : ""}
            </span>
            <Link href="/chronicle" className="lr-link font-semibold">
              Show the full edition
            </Link>
          </div>
        ) : null}

        {feedFailed ? (
          <div className="lr-alert lr-alert-error mt-5">
            The Chronicle could not be loaded right now. Try reloading the page.
          </div>
        ) : !lead ? (
          filtered ? (
            <div className="lr-empty mt-5">
              <p className="lr-empty-strong lr-serif !text-xl">No dispatches match this search.</p>
              <p className="mx-auto mt-2 max-w-md">
                Try a different word, or show the full edition to read every dispatch.
              </p>
              <Link href="/chronicle" className="lr-btn lr-btn-primary mt-4">
                Show the full edition
              </Link>
            </div>
          ) : (
            <div className="lr-empty mt-5">
              <p className="lr-empty-strong lr-serif !text-xl">
                Today&apos;s edition is being set.
              </p>
              <p className="mx-auto mt-2 max-w-md">
                No citizen dispatches have been filed yet. As the world clock advances, national
                developments appear on the wire and players can publish articles and comment on the
                affairs of the Republic.
              </p>
              <Link href="/news?tab=article&compose=article" className="lr-btn lr-btn-primary mt-4">
                Write the first dispatch
              </Link>
            </div>
          )
        ) : (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
            <div>
              <article className="border-b border-[var(--lr-divider)] pb-6">
                {lead.imageUrl ? (
                  <div className="relative mb-4 h-56 w-full overflow-hidden rounded bg-[var(--lr-surface-muted)] md:h-80">
                    <Image
                      src={lead.imageUrl}
                      alt=""
                      width={1200}
                      height={720}
                      unoptimized
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : null}
                <p className="lr-kicker">
                  Lead story · Published {formatPublished(lead.createdAt)}
                </p>
                <h2 className="lr-article-title mt-2 text-[1.9rem] font-bold leading-[1.12] md:text-[2.5rem]">
                  <Link
                    href={`/news/post/${lead._id}`}
                    className="hover:text-[var(--lr-accent-ink)]"
                  >
                    {lead.title ?? "Dispatch from Terena"}
                  </Link>
                </h2>
                <p className="mt-3 max-w-3xl text-[1rem] leading-relaxed text-[var(--lr-muted)]">
                  {excerpt(lead.content, 420)}
                </p>
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--lr-muted)]">
                  <Link
                    href={`/news?tab=article&author=${lead.authorId}`}
                    className="font-semibold text-[var(--lr-ink)] hover:text-[var(--lr-accent-ink)] hover:underline"
                  >
                    {lead.authorName}
                  </Link>
                  {lead.authorParty ? <span>{lead.authorParty}</span> : null}
                  <span>{lead.replyCount} replies</span>
                  <span>
                    {(lead.reactions.agree ?? 0) + (lead.reactions.disagree ?? 0)} reactions
                  </span>
                  <Link href={`/news/post/${lead._id}`} className="lr-link ml-auto font-semibold">
                    Read the full story
                  </Link>
                </p>
              </article>

              {secondary.length > 0 ? (
                <div className="mt-6 grid gap-6 border-b border-[var(--lr-divider)] pb-6 md:grid-cols-3">
                  {secondary.map((post) => (
                    <article key={post._id}>
                      <p className="text-xs text-[var(--lr-muted)]">
                        Published {formatPublished(post.createdAt)}
                      </p>
                      <h3 className="lr-article-title mt-1.5 text-[1.2rem] font-bold leading-snug">
                        <Link
                          href={`/news/post/${post._id}`}
                          className="hover:text-[var(--lr-accent-ink)]"
                        >
                          {post.title ?? "Dispatch from Terena"}
                        </Link>
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                        {excerpt(post.content, 180)}
                      </p>
                      <p className="mt-2 text-xs text-[var(--lr-muted)]">
                        <Link
                          href={`/news?tab=article&author=${post.authorId}`}
                          className="font-semibold text-[var(--lr-ink)] hover:text-[var(--lr-accent-ink)] hover:underline"
                        >
                          {post.authorName}
                        </Link>
                        <span> · {post.replyCount} replies</span>
                      </p>
                    </article>
                  ))}
                </div>
              ) : null}

              {more.length > 0 ? (
                <section className="mt-6">
                  <h2 className="lr-section-title">Latest dispatches</h2>
                  <div className="mt-2 divide-y divide-[var(--lr-divider)]">
                    {more.map((post) => (
                      <article
                        key={post._id}
                        className="grid gap-1 py-3.5 md:grid-cols-[160px_minmax(0,1fr)] md:gap-4"
                      >
                        <p className="text-xs text-[var(--lr-muted)]">
                          Published {formatPublished(post.createdAt)}
                        </p>
                        <div>
                          <h3 className="lr-article-title text-[1.02rem] font-semibold leading-snug">
                            <Link
                              href={`/news/post/${post._id}`}
                              className="hover:text-[var(--lr-accent-ink)]"
                            >
                              {post.title ?? "Dispatch from Terena"}
                            </Link>
                          </h3>
                          <p className="mt-1 line-clamp-1 text-xs text-[var(--lr-muted)]">
                            {excerpt(post.content, 180)}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                  {articles.length >= 20 ? (
                    <Link
                      href={authorId ? `/news?tab=article&author=${authorId}` : "/news?tab=article"}
                      className="lr-link mt-3 inline-block font-semibold"
                    >
                      More dispatches
                    </Link>
                  ) : null}
                </section>
              ) : null}
            </div>

            <aside>
              <section id="wire" className="scroll-mt-6 border-t-2 border-[var(--lr-ink)] pt-3">
                <h2 className="lr-section-title">Notices of the Republic</h2>
                {wire.length === 0 ? (
                  <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                    No official notices have been issued in this world yet. Wire notices appear as
                    elections, legislation and national events are processed.
                  </p>
                ) : (
                  <ol className="mt-2 divide-y divide-[var(--lr-divider)]">
                    {wire.map((post) => (
                      <li key={post._id} className="py-2.5">
                        <p className="text-xs text-[var(--lr-muted)]">
                          Filed {formatPublished(post.createdAt)}
                        </p>
                        <Link
                          href={`/news/post/${post._id}`}
                          className="lr-article-title mt-0.5 block text-[0.95rem] font-semibold leading-snug hover:text-[var(--lr-accent-ink)]"
                        >
                          {post.title ?? excerpt(post.content, 110)}
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section className="mt-6 border-t border-[var(--lr-divider)] pt-3">
                <h2 className="lr-section-title">The letters page</h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                  Citizens of Terena may publish articles, respond to dispatches and react to the
                  national conversation. Publication rules apply.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/news?tab=article" className="lr-btn lr-btn-sm">
                    News desk
                  </Link>
                  <Link href="/politics" className="lr-btn lr-btn-sm">
                    Politics
                  </Link>
                </div>
              </section>
            </aside>
          </div>
        )}

        {outletMedia.length > 0 ? (
          <section className="mt-8 border-t-2 border-[var(--lr-ink)] pt-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="lr-title !text-[1.5rem]">Civil society media desks</h2>
                <p className="mt-1 text-sm text-[var(--lr-muted)]">
                  Reports and labeled editorials from Terena media organizations. Reports cite
                  persisted bills, agreements, campaigns, court records and civic events. Editorials
                  are the stated view of the outlet that published them.
                </p>
              </div>
              <Link href="/civil-society/media" className="lr-btn lr-btn-sm">
                All media desks
              </Link>
            </div>
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              {outletMedia.map((post) => (
                <article key={post.id} className="border-b border-[var(--lr-divider)] pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`lr-status ${post.newsKind === "editorial" ? "lr-status-warning" : "lr-status-accent"}`}
                    >
                      {post.newsKind === "editorial" ? "Editorial" : "Report"}
                    </span>
                    {post.organizationSlug ? (
                      <Link
                        href={`/civil-society/${post.organizationSlug}`}
                        className="text-xs font-semibold text-[var(--lr-ink)] hover:text-[var(--lr-accent-ink)] hover:underline"
                      >
                        {post.organizationName ?? post.authorName}
                      </Link>
                    ) : (
                      <span className="text-xs font-semibold">
                        {post.organizationName ?? post.authorName}
                      </span>
                    )}
                    {post.ownership ? (
                      <span className="text-xs text-[var(--lr-muted)]">{post.ownership}</span>
                    ) : null}
                    {post.turn ? (
                      <span className="text-xs text-[var(--lr-muted)]">Turn {post.turn}</span>
                    ) : null}
                  </div>
                  <h3 className="lr-article-title mt-2 text-[1.1rem] font-bold leading-snug">
                    <Link
                      href={`/news/post/${post.id}`}
                      className="hover:text-[var(--lr-accent-ink)]"
                    >
                      {post.title}
                    </Link>
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                    {excerpt(post.content, 260)}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
