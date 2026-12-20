import Link from "next/link";

export function LorsainFooter() {
  return (
    <footer className="lr-foot">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-6 px-5 py-8 sm:px-8 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <p className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#f1e4bd]">Lorsain</p>
          <p className="mt-1 text-sm leading-relaxed text-[#aab7c9]">
            A persistent political simulation set in the Republic of Terena. A private, non-commercial
            project built on the A House Divided simulation engine.
          </p>
          <p className="mt-3 text-xs text-[#7f91a8]">
            Upstream engine attribution and licensing notices are preserved in the repository.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm sm:grid-cols-3">
          <Link href="/atlas" className="text-[#c5d0e0] hover:text-white">National atlas</Link>
          <Link href="/assembly" className="text-[#c5d0e0] hover:text-white">Assembly</Link>
          <Link href="/government" className="text-[#c5d0e0] hover:text-white">Government</Link>
          <Link href="/parties" className="text-[#c5d0e0] hover:text-white">Parties</Link>
          <Link href="/constitution" className="text-[#c5d0e0] hover:text-white">Constitution</Link>
          <Link href="/chronicle" className="text-[#c5d0e0] hover:text-white">Chronicle</Link>
          <Link href="/about" className="text-[#c5d0e0] hover:text-white">About</Link>
          <Link href="/privacy" className="text-[#c5d0e0] hover:text-white">Privacy</Link>
          <Link href="/terms" className="text-[#c5d0e0] hover:text-white">Terms</Link>
        </div>
      </div>
    </footer>
  );
}
