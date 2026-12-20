import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { getTerenaConstitutionalReadModel } from "@/lib/countries/ter/constitutionalAmendments";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { ConstitutionClient } from "./ConstitutionClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Constitution"),
  description:
    "The Constitution of the Republic of Terena: operative clause text, founding arrangements, amendment catalogue, proposals and ratification history.",
};

type ConstitutionData = {
  system_name: string;
  effective_date: string;
  document: {
    title: string;
    preamble: string;
    articles: Array<{
      id: string;
      number: string;
      title: string;
      sections: Array<{
        id: string;
        number: string;
        title: string;
        clauses: Array<{ id: string; number: string; text: string; amendment_difficulty?: string }>;
      }>;
    }>;
  };
};

export default async function ConstitutionPage() {
  const raw = readFileSync(
    join(process.cwd(), "src/lib/countries/ter/data/terena_constitution.json"),
    "utf8"
  );
  const data = JSON.parse(raw) as ConstitutionData;
  const db = await getDb();
  const [readModel, game, auth] = await Promise.all([
    getTerenaConstitutionalReadModel(db).catch(() => null),
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        {
          projection: {
            currentTurn: 1,
            startingYear: 1,
            preIterationTurns: 1,
            preIteration: 1,
          },
        }
      )
      .catch(() => null),
    getAuthUser().catch(() => null),
  ]);

  let canVote = false;
  if (auth) {
    const character = await getCharacterByUserId(db, auth.userId).catch(() => null);
    if (character) {
      const official = await electedOfficialsCollection(db)
        .findOne(
          {
            characterId: character._id,
            countryId: "TER",
            officeType: "terAssembly",
            seatsHeld: { $gt: 0 },
          },
          { projection: { _id: 1 } }
        )
        .catch(() => null);
      canVote = Boolean(official);
    }
  }

  const calendar = game ? fictionalMonthYear(game) : null;
  const worldLabel = calendar?.label ?? null;

  if (!readModel) {
    return (
      <div className="lr-page">
        <div className="lr-container py-10">
          <header className="lr-header">
            <p className="lr-kicker">Republic of Terena</p>
            <h1 className="lr-title mt-1">{data.document.title}</h1>
          </header>
          <div className="lr-alert lr-alert-error">
            The operative constitutional state could not be read. The founding text is available,
            but current clause text, proposals and ratification history are unavailable. Reload to
            try again.
          </div>
        </div>
      </div>
    );
  }

  return (
    <ConstitutionClient
      document={data.document}
      subjects={readModel.subjects}
      order={readModel.order}
      initialState={readModel.state}
      systemName={data.system_name}
      effectiveDate={data.effective_date}
      gameTurn={game?.currentTurn ?? null}
      worldLabel={worldLabel}
      canVote={canVote}
      canResolve={auth?.isAdmin === true}
      isSignedIn={Boolean(auth)}
    />
  );
}
