import type { TerenaPhotographicPortraitCatalogue } from "@/lib/countries/ter/portraits/catalogue";
import { approvedTerenaPhotographicPortraits } from "@/lib/countries/ter/portraits/catalogue";

function licenceSummary(entries: TerenaPhotographicPortraitCatalogue["entries"]): string[] {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.licence, (counts.get(entry.licence) ?? 0) + 1);
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([licence, count]) => `${licence}: ${count}`);
}

export function PortraitAttributionContent({
  catalogue,
}: {
  catalogue: TerenaPhotographicPortraitCatalogue;
}) {
  const entries = approvedTerenaPhotographicPortraits(catalogue);
  return (
    <div className="lr-container space-y-6 py-8">
      <header className="lr-card lr-card-pad">
        <p className="lr-eyebrow">Lorsain · Image notices</p>
        <h1 className="lr-title mt-1">Terena portrait attribution</h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--lr-muted)]">
          {catalogue.illustrativeLikenessNotice ??
            "The photographs show real politicians and public officials as illustrative likenesses for fictional Terena characters. The people pictured do not hold Terena office, do not endorse any Terena policy or candidate and are not associated with the game."}
        </p>
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt className="lr-label">Approved photographs</dt>
            <dd className="font-semibold tabular-nums">{entries.length}</dd>
          </div>
          <div>
            <dt className="lr-label">Licences</dt>
            <dd>{licenceSummary(entries).join(" · ") || "None recorded"}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm">
          <a
            href="/portraits/terena-photo/NOTICE.txt"
            className="lr-link font-medium"
            target="_blank"
            rel="noreferrer"
          >
            Download the plain-text attribution notice
          </a>
        </p>
      </header>

      <section className="lr-card lr-card-pad" aria-labelledby="portrait-attribution-list">
        <h2 id="portrait-attribution-list" className="lr-section-title">
          Photograph credits
        </h2>
        <p className="lr-meta mt-1">
          Each photograph was verified through Wikimedia Commons and is delivered locally as a
          resized WebP. Photographs are cropped to fit the portrait frame.
        </p>
        <div className="lr-table-wrap mt-4">
          <table className="lr-table">
            <thead>
              <tr>
                <th scope="col">Portrait</th>
                <th scope="col">Subject</th>
                <th scope="col">Attribution</th>
                <th scope="col">Licence</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <th scope="row" className="whitespace-nowrap font-medium">
                    {entry.id}
                  </th>
                  <td>{entry.subjectName ?? "Not recorded"}</td>
                  <td className="max-w-xs text-xs text-[var(--lr-muted)]">
                    {entry.attribution ?? entry.creator}
                  </td>
                  <td>
                    {entry.licenceUrl ? (
                      <a
                        href={entry.licenceUrl}
                        className="lr-link"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {entry.licence}
                      </a>
                    ) : (
                      entry.licence
                    )}
                  </td>
                  <td>
                    {entry.sourceUrl ? (
                      <a
                        href={entry.sourceUrl}
                        className="lr-link"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Wikimedia Commons
                      </a>
                    ) : (
                      "Not recorded"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
