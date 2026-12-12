import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";

export const dynamic = "force-dynamic";

const PHOTOS = [
  {
    file: "atmosphere-civic-river.jpg",
    use: "Homepage hero (atmospheric background)",
    title: "2016-10-14 Hungary, Budapest DSC 0047 DxO.jpg",
    author: "Laurens R. Krol",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:2016-10-14_Hungary,_Budapest_DSC_0047_DxO.jpg",
  },
  {
    file: "atmosphere-parliament-day.jpg",
    use: "Assembly institutional banner",
    title: "Wien - Parlamentsgebäude.JPG",
    author: "C.Stadler/Bwag",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Wien_-_Parlamentsgeb%C3%A4ude.JPG",
  },
  {
    file: "atmosphere-legislature.jpg",
    use: "Executive institutional banner",
    title: "Palace of Westminster, London - Feb 2007.jpg",
    author: "Diliff",
    license: "CC BY-SA 2.5",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/2.5",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Palace_of_Westminster,_London_-_Feb_2007.jpg",
  },
  {
    file: "atmosphere-parliament-night.jpg",
    use: "Auth panels and elections banner",
    title: "Parlamento de Budapest de noche.JPG",
    author: "Gabrielinfante92",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Parlamento_de_Budapest_de_noche.JPG",
  },
] as const;

export default async function ImageryCreditsPage() {
  const gameDateLabel = await getLiveGameDateLabel().catch(() => null);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Credits</p>
        <h1>Imagery and attribution</h1>
        <p className="lo-page-sub">
          Developer-supplied website imagery must be licensed photography, manually designed
          vectors, canonical Terena maps, institutional insignia, party branding, player portraits,
          or data visualizations. AI-generated photographs, portraits, illustrations, flags, and
          architectural scenes are not used.
        </p>
      </div>

      <section className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1.1rem", marginTop: 0 }}>Policy</h2>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", lineHeight: 1.55 }}>
          <li>
            Real-world architectural photography may establish atmosphere only. It is never
            identified as a place in Terena.
          </li>
          <li>
            Canonical maps come from Terena geojson / SVG path data under{" "}
            <code>packages/content</code>.
          </li>
          <li>
            Party logos and banners, and politician portraits, are player- or admin-supplied uploads
            (not stock AI art).
          </li>
          <li>
            Full audit register: <code>docs/IMAGERY_ATTRIBUTION.md</code> in the repository.
          </li>
        </ul>
      </section>

      <section className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1.1rem", marginTop: 0 }}>Institutional seal</h2>
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/imagery/terena-seal.svg" alt="Republic of Terena seal" width={80} height={80} />
          <p style={{ margin: 0, maxWidth: "48ch" }}>
            <strong>terena-seal.svg</strong> — manually designed vector insignia for Concept E
            (navy / steel / gold). Original work for Lorsain Online; not AI-generated.
          </p>
        </div>
      </section>

      <section className="lo-card">
        <h2 style={{ fontSize: "1.1rem", marginTop: 0 }}>Licensed photography</h2>
        <div style={{ display: "grid", gap: 14 }}>
          {PHOTOS.map((p) => (
            <article
              key={p.file}
              style={{
                borderTop: "1px solid var(--color-border)",
                paddingTop: 12,
              }}
            >
              <p className="lo-label" style={{ margin: 0 }}>
                {p.use}
              </p>
              <h3 style={{ fontSize: "1rem", margin: "4px 0 6px" }}>{p.file}</h3>
              <p style={{ margin: "0 0 6px", fontSize: "0.92rem" }}>
                Source file: {p.title}
                <br />
                Author: {p.author}
                <br />
                License:{" "}
                <a href={p.licenseUrl} rel="noopener noreferrer" target="_blank">
                  {p.license}
                </a>
                {" · "}
                <a href={p.sourceUrl} rel="noopener noreferrer" target="_blank">
                  Wikimedia Commons
                </a>
              </p>
            </article>
          ))}
        </div>
      </section>

      <p style={{ marginTop: 18 }}>
        <Link href="/help">Help</Link>
        {" · "}
        <Link href="/">Home</Link>
      </p>
    </GameShell>
  );
}
