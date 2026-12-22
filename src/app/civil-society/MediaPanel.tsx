import Link from "next/link";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { modeLabel, type DirectoryResponse } from "./types";

export function MediaPanel({ data }: { data: DirectoryResponse }) {
  const outlets = data.organizations.filter((org) => org.category === "media");
  return (
    <section aria-label="Media desks" className="space-y-5">
      <div className="lr-grid lr-grid-2">
        {outlets.map((outlet) => (
          <article key={outlet.id} className="lr-card lr-card-pad">
            <p className="lr-label">Media organization</p>
            <h2 className="mt-1 text-xl font-semibold">
              <Link
                href={`/civil-society/${outlet.slug}`}
                className="hover:text-[var(--lr-accent-ink)]"
              >
                {outlet.name}
              </Link>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
              {outlet.description}
            </p>
            <dl className="mt-3 text-sm">
              <div className="lr-kv">
                <dt>Ownership</dt>
                <dd className="max-w-[60%] text-right">{outlet.mediaProfile?.ownership}</dd>
              </div>
              <div className="lr-kv">
                <dt>Audience</dt>
                <dd>{formatLorsainNumber(outlet.mediaProfile?.audienceSize ?? 0)}</dd>
              </div>
              <div className="lr-kv">
                <dt>Credibility</dt>
                <dd>{formatLorsainNumber(outlet.mediaProfile?.credibility ?? 0)} / 100</dd>
              </div>
              <div className="lr-kv">
                <dt>Reach</dt>
                <dd className="max-w-[60%] text-right">
                  {outlet.mediaProfile?.reach.slice(0, 4).join(", ")}
                  {(outlet.mediaProfile?.reach.length ?? 0) > 4 ? " and more" : ""}
                </dd>
              </div>
              <div className="lr-kv">
                <dt>Licence</dt>
                <dd>{modeLabel(outlet.mediaProfile?.licenseStatus ?? "")}</dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={`/civil-society/${outlet.slug}`}
                className="lr-btn lr-btn-primary lr-btn-sm"
              >
                Newsroom profile
              </Link>
              {outlet.restriction ? (
                <span className="lr-status lr-status-warning">Under restriction</span>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      <div className="lr-card lr-card-pad">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="lr-section-title">Reports and editorials</h2>
            <p className="lr-meta mt-1">
              Factual reports cite persisted records. Editorials are labeled as the view of the
              outlet that published them.
            </p>
          </div>
          <Link href="/chronicle" className="lr-btn lr-btn-sm">
            Open The Chronicle
          </Link>
        </div>
        {data.media.length === 0 ? (
          <div className="lr-empty mt-4">
            Outlets have not filed any reports or editorials yet. The news desk runs when the world
            clock advances.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[var(--lr-divider)]">
            {data.media.map((post) => (
              <article key={post.id} className="py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`lr-status ${post.newsKind === "editorial" ? "lr-status-warning" : "lr-status-accent"}`}
                  >
                    {post.newsKind === "editorial" ? "Editorial" : "Report"}
                  </span>
                  <span className="text-xs font-semibold">
                    {post.organizationSlug ? (
                      <Link
                        href={`/civil-society/${post.organizationSlug}`}
                        className="lr-link"
                      >
                        {post.organizationName ?? post.authorName}
                      </Link>
                    ) : (
                      (post.organizationName ?? post.authorName)
                    )}
                  </span>
                  {post.ownership ? (
                    <span className="text-xs text-[var(--lr-muted)]">{post.ownership}</span>
                  ) : null}
                  {post.turn ? (
                    <span className="text-xs text-[var(--lr-muted)]">Turn {post.turn}</span>
                  ) : null}
                </div>
                <h3 className="mt-2 text-lg font-semibold leading-snug">
                  <Link href={`/news/${post.id}`} className="hover:text-[var(--lr-accent-ink)]">
                    {post.title}
                  </Link>
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                  {post.content}
                </p>
                {post.regions.length > 0 ? (
                  <p className="mt-2 text-xs text-[var(--lr-muted)]">
                    Reported for: {post.regions.join(", ")}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
