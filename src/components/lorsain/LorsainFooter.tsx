import Image from "next/image";
import Link from "next/link";

const FOOTER_COLUMNS: Array<{ title: string; links: Array<[string, string]> }> = [
  {
    title: "Politics",
    links: [
      ["/assembly", "National Assembly"],
      ["/government", "Government"],
      ["/parties", "Political parties"],
      ["/elections", "Elections"],
      ["/constitution", "Constitution"],
    ],
  },
  {
    title: "Economy",
    links: [
      ["/country/ter/economy", "National accounts"],
      ["/country/ter/budget", "Government finances"],
      ["/corporations", "Businesses"],
      ["/country/ter/stockmarket", "Markets"],
      ["/country/ter/central-bank", "Banking"],
    ],
  },
  {
    title: "The Republic",
    links: [
      ["/atlas", "Atlas"],
      ["/chronicle", "The Chronicle"],
      ["/country/ter/politicians", "Political directory"],
      ["/about", "About Lorsain"],
      ["/privacy", "Privacy"],
      ["/terms", "Terms"],
    ],
  },
];

export function LorsainFooter() {
  return (
    <footer className="lr-foot">
      <div className="lr-container py-10">
        <div className="grid gap-8 md:grid-cols-[minmax(0,1.15fr)_repeat(3,minmax(0,0.75fr))]">
          <div className="max-w-sm">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image
                src="/brand/lorsain-mark.svg"
                alt=""
                width={34}
                height={34}
                className="rounded"
              />
              <span className="lr-nav-brand-copy">
                <span className="lr-nav-brand-word">Lorsain</span>
                <span className="lr-nav-brand-sub">Republic of Terena</span>
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed">
              A persistent political simulation set in the Republic of Terena. Contest the 420-seat
              National Assembly, build parties and govern through its institutions.
            </p>
            <p className="mt-3 text-xs opacity-75">
              Built on the A House Divided simulation engine. Upstream attribution and licensing
              notices are preserved in the repository.
            </p>
          </div>

          {FOOTER_COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <p className="text-[0.72rem] font-extrabold uppercase tracking-[0.12em] text-white">
                {column.title}
              </p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {column.links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href} className="transition-colors hover:text-white">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-[var(--lr-nav-border)] pt-4 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>Lorsain is a private, non-commercial political simulation.</p>
          <p className="opacity-75">Republic of Terena · Terenan mark (Ŧ)</p>
        </div>
      </div>
    </footer>
  );
}
