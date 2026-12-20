import Link from "next/link";

export function LorsainFooter() {
  return (
    <footer className="lr-foot">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-6 px-5 py-8 sm:px-8 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <p className="lr-serif text-xl font-semibold text-[var(--lr-ink)]">Lorsain</p>
          <p className="mt-1.5 text-sm leading-relaxed">
            A persistent political simulation set in the Republic of Terena. Built on the A House
            Divided simulation engine.
          </p>
          <p className="mt-2 text-xs">
            Upstream engine attribution and licensing notices are preserved in the repository.
          </p>
        </div>
        <nav
          className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm sm:grid-cols-3"
          aria-label="Footer"
        >
          <Link href="/atlas" className="hover:text-[var(--lr-ink)]">
            Atlas
          </Link>
          <Link href="/politics" className="hover:text-[var(--lr-ink)]">
            Politics
          </Link>
          <Link href="/economy" className="hover:text-[var(--lr-ink)]">
            Economy
          </Link>
          <Link href="/chronicle" className="hover:text-[var(--lr-ink)]">
            Chronicle
          </Link>
          <Link href="/about" className="hover:text-[var(--lr-ink)]">
            About
          </Link>
          <Link href="/privacy" className="hover:text-[var(--lr-ink)]">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-[var(--lr-ink)]">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}
