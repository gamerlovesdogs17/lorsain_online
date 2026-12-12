import { redirect } from "next/navigation";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { CreatePoliticianForm } from "@/components/character/CreatePoliticianForm";
import { TerenaGuide } from "@/components/onboarding/TerenaGuide";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { accountOwnership } from "@lorsain/db/schema";
import { CANON_PARTIES } from "@lorsain/content/parties";
import { CANON_CONSTITUENCIES } from "@lorsain/content/geography";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function CreatePoliticianPage() {
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }
  if (!account) redirect("/login");

  try {
    const db = getDb();
    const owned = await db
      .select({ id: accountOwnership.id })
      .from(accountOwnership)
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    if (owned[0]) redirect("/agenda");
  } catch {
    // DB down — still show form; submit will 503 with clear error
  }

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={{
        fullName: account.username,
        initials: account.username.slice(0, 2).toUpperCase(),
        partyShort: null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
      }}
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Character</p>
        <h1>Create your politician</h1>
        <p className="lo-page-sub">
          Choose a name, party, and home constituency among Terena’s 48 STV districts.
          {!account.emailVerified ? " Email verification is required before creation completes." : ""}
        </p>
      </div>
      <TerenaGuide variant="create" />
      <div className="lo-card" style={{ maxWidth: 560 }}>
        <CreatePoliticianForm
          parties={CANON_PARTIES.map((p) => ({
            id: p.id,
            name: p.name,
            short: p.short,
            color: p.color,
            factions: p.factions,
          }))}
          constituencies={CANON_CONSTITUENCIES.map((c) => ({
            id: c.id,
            district_number: c.district_number,
            plurality_province_name: c.plurality_province_name,
            seats: c.seats,
          }))}
        />
      </div>
    </GameShell>
  );
}
