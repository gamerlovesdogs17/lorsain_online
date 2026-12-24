import type { ReactNode } from "react";
import {
  BookOpen,
  Building2,
  Globe2,
  Landmark,
  Map,
  Newspaper,
  Scale,
  Users,
  Vote,
} from "lucide-react";
import { SectionNav, type SectionNavItem } from "./SectionNav";

export type InstitutionalEmblem =
  | "assembly"
  | "code"
  | "elections"
  | "government"
  | "court"
  | "provinces"
  | "parties"
  | "economy"
  | "chronicle"
  | "default";

const EMBLEM_ICONS: Record<InstitutionalEmblem, typeof Landmark> = {
  assembly: Landmark,
  code: BookOpen,
  elections: Vote,
  government: Building2,
  court: Scale,
  provinces: Map,
  parties: Users,
  economy: Globe2,
  chronicle: Newspaper,
  default: Landmark,
};

export interface InstitutionalHeaderStat {
  label: string;
  value: ReactNode;
}

export interface InstitutionalHeaderProps {
  kicker: string;
  title: string;
  lede?: string;
  emblem?: InstitutionalEmblem;
  tabs?: SectionNavItem[];
  tabLabel?: string;
  stats?: InstitutionalHeaderStat[];
  actions?: ReactNode;
  className?: string;
}

/**
 * Institutional banner with one integrated section tab strip, shared by the
 * National Assembly, elections, executive, court, provincial and party page
 * families. Navigation lives here once; pages do not repeat the same links.
 */
export function InstitutionalHeader({
  kicker,
  title,
  lede,
  emblem = "default",
  tabs,
  tabLabel = "Sections",
  stats,
  actions,
  className = "",
}: InstitutionalHeaderProps) {
  const Icon = EMBLEM_ICONS[emblem];
  return (
    <header className={`lr-inst ${className}`.trim()}>
      <div className="lr-inst-inner">
        <div className="lr-inst-mark" aria-hidden="true">
          <Icon size={32} strokeWidth={1.6} />
        </div>
        <div className="lr-inst-copy">
          <p className="lr-inst-kicker">{kicker}</p>
          <h1 className="lr-inst-title">{title}</h1>
          {lede ? <p className="lr-inst-lede">{lede}</p> : null}
          {stats && stats.length > 0 ? (
            <dl className="lr-inst-stats">
              {stats.map((stat) => (
                <div key={stat.label}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        {actions ? <div className="lr-inst-aside">{actions}</div> : null}
      </div>
      {tabs && tabs.length > 0 ? (
        <div className="lr-inst-tabs">
          <SectionNav items={tabs} label={tabLabel} />
        </div>
      ) : null}
    </header>
  );
}
