import Link from "next/link";

/** Link from political surfaces to the public portrait attribution notice. */
export function PortraitNoticeLink({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs text-[var(--lr-muted)] ${className}`}>
      <Link href="/legal/portraits" className="lr-link font-medium">
        Portrait licences and attribution
      </Link>
    </p>
  );
}
