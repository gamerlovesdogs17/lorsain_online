import type { OfficePlaque } from "./components/OfficePlaques";
import type { getOnePartyExecutiveSurface } from "@/lib/constants/onePartyExecutiveSurface";

type OnePartySurface = ReturnType<typeof getOnePartyExecutiveSurface>;

interface NamedPerson {
  name: string;
  avatarUrl?: string | null;
}

interface ChairPerson extends NamedPerson {
  sequentialId?: number | null;
  _id: { toString(): string };
}

interface PartyRef {
  name?: string | null;
  color?: string | null;
}

export function buildOnePartyExecutivePlaques({
  surface,
  president,
  presidentHref,
  presidentParty,
  presidentPartyDoc,
  legislatureChair,
  advisoryChair,
  premier,
  premierHref,
  premierPartyDoc,
  fillRoleLabel,
}: {
  surface: OnePartySurface;
  president: (NamedPerson & { party?: string | null }) | null;
  presidentHref: string | null;
  presidentParty: string | null | undefined;
  presidentPartyDoc: PartyRef | null;
  legislatureChair: ChairPerson | null;
  advisoryChair: ChairPerson | null;
  premier: (NamedPerson & { party?: string | null }) | null;
  premierHref: string | null;
  premierPartyDoc: PartyRef | null;
  fillRoleLabel: (text: string) => string;
}): OfficePlaque[] {
  return [
    {
      title: surface.headOfStatePlaque.title,
      sealGlyph: surface.headOfStatePlaque.sealGlyph,
      holder: president
        ? {
            name: president.name,
            href: presidentHref ?? undefined,
            avatarUrl: president.avatarUrl ?? undefined,
            partyId: presidentParty ?? undefined,
            partyName: presidentPartyDoc?.name ?? undefined,
            partyColor: presidentPartyDoc?.color ?? undefined,
          }
        : null,
      vacancyNote: fillRoleLabel(surface.headOfStatePlaque.vacancyNote),
      tenureLine:
        president && surface.headOfStatePlaque.tenureLine
          ? fillRoleLabel(surface.headOfStatePlaque.tenureLine)
          : undefined,
    },
    ...(surface.legislatureChairPlaque
      ? [
          {
            title: surface.legislatureChairPlaque.title,
            sealGlyph: surface.legislatureChairPlaque.sealGlyph,
            holder: legislatureChair
              ? {
                  name: legislatureChair.name,
                  href: `/character/${legislatureChair.sequentialId ?? legislatureChair._id.toString()}`,
                  avatarUrl: legislatureChair.avatarUrl ?? undefined,
                }
              : null,
            vacancyNote: surface.legislatureChairPlaque.vacancyNote,
            tenureLine: legislatureChair ? surface.legislatureChairPlaque.tenureLine : undefined,
          },
        ]
      : []),
    ...(surface.advisoryChairPlaque
      ? [
          {
            title: surface.advisoryChairPlaque.title,
            sealGlyph: surface.advisoryChairPlaque.sealGlyph,
            holder: advisoryChair
              ? {
                  name: advisoryChair.name,
                  href: `/character/${advisoryChair.sequentialId ?? advisoryChair._id.toString()}`,
                  avatarUrl: advisoryChair.avatarUrl ?? undefined,
                }
              : null,
            vacancyNote: surface.advisoryChairPlaque.vacancyNote,
            tenureLine: advisoryChair ? surface.advisoryChairPlaque.tenureLine : undefined,
          },
        ]
      : []),
    {
      title: surface.premierPlaque.title,
      sealGlyph: surface.premierPlaque.sealGlyph,
      holder: premier
        ? {
            name: premier.name,
            href: premierHref ?? undefined,
            avatarUrl: premier.avatarUrl ?? undefined,
            partyId: premier.party ?? undefined,
            partyName: premierPartyDoc?.name ?? undefined,
            partyColor: premierPartyDoc?.color ?? undefined,
          }
        : null,
      vacancyNote: surface.premierPlaque.vacancyNote,
    },
  ];
}
