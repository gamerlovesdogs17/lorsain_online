import Link from "next/link";
import { Avatar } from "@/components/Avatar";

export interface GovernorIdentityHolder {
  name: string;
  avatarUrl: string | null;
  href: string | null;
  partyName: string;
  partyColor: string;
}

export function GovernorIdentity({ holder }: { holder: GovernorIdentityHolder }) {
  return (
    <span className="flex items-center gap-2.5">
      <Avatar
        url={holder.avatarUrl}
        alt={`Portrait of ${holder.name}`}
        name={holder.name}
        size="h-9 w-9"
      />
      <span className="min-w-0">
        <span className="block">
          {holder.href ? (
            <Link href={holder.href} className="lr-link font-medium">
              {holder.name}
            </Link>
          ) : (
            holder.name
          )}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--lr-muted)]">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: holder.partyColor }}
          />
          {holder.partyName}
        </span>
      </span>
    </span>
  );
}
