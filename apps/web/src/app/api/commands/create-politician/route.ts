import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { CreatePoliticianSchema } from "@lorsain/types";
import { CANON_PARTIES, getPartyById } from "@lorsain/content/parties";
import { getConstituency } from "@lorsain/content/geography";
import {
  accountOwnership,
  politicians,
  partyMemberships,
} from "@lorsain/db/schema";
import {
  acquirePopulationLock,
  onHumanCharacterCreated,
} from "@lorsain/db/services/population";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { slugifyName } from "@/lib/slug";

export async function POST(request: Request) {
  let account;
  try {
    account = await getCurrentAccount();
  } catch {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }
  if (!account) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreatePoliticianSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const partyCanon = getPartyById(input.partyId);
  if (!partyCanon) {
    return NextResponse.json({ error: "Unknown party" }, { status: 400 });
  }
  if (input.factionId && !partyCanon.factions.some((f) => f.id === input.factionId)) {
    return NextResponse.json({ error: "Faction does not belong to party" }, { status: 400 });
  }
  const constituency = getConstituency(input.homeConstituencyId);
  if (!constituency) {
    return NextResponse.json({ error: "Unknown constituency" }, { status: 400 });
  }

  try {
    const db = getDb();

    const partyRow = await db.query.parties.findFirst({
      where: (t, { eq: e }) => e(t.canonId, input.partyId),
    });
    if (!partyRow) {
      return NextResponse.json(
        { error: "Party not seeded  -  run pnpm seed" },
        { status: 503 },
      );
    }

    let slug = slugifyName(input.fullName);
    const clash = await db.select({ id: politicians.id }).from(politicians).where(eq(politicians.slug, slug)).limit(1);
    if (clash[0]) {
      slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const birthDate = `${input.birthYear}-01-01`;

    const politician = await db.transaction(async (tx) => {
      await acquirePopulationLock(tx as unknown as typeof db);

      const existing = await tx
        .select({ id: accountOwnership.id })
        .from(accountOwnership)
        .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
        .limit(1);
      if (existing[0]) {
        throw Object.assign(new Error("Account already has an active politician"), { status: 409 });
      }

      const [created] = await tx
        .insert(politicians)
        .values({
          fullName: input.fullName,
          slug,
          isNpc: false,
          activityStatus: "active",
          birthDate,
          gender: input.gender ?? null,
          bio: input.bio ?? null,
          homeConstituencyId: input.homeConstituencyId,
          backgroundArchetype: input.background,
        })
        .returning();

      if (!created) {
        throw new Error("Could not create politician");
      }

      await tx.insert(accountOwnership).values({
        accountId: account.id,
        politicianId: created.id,
      });

      await tx.insert(partyMemberships).values({
        partyId: partyRow.id,
        politicianId: created.id,
        role: "member",
      });

      await onHumanCharacterCreated(tx as unknown as typeof db, {
        accountId: account.id,
        politicianId: created.id,
      });

      return created;
    });

    // Persist explicitly selected creation stances outside the ownership txn.
    // isInitialSet: never apply ideology-change penalties during character creation.
    if (input.positions && Object.keys(input.positions).length > 0) {
      const { setPoliticianPosition } = await import(
        "@lorsain/db/services/opinion-authoritative"
      );
      for (const [issueId, position] of Object.entries(input.positions)) {
        if (typeof position !== "number" || !Number.isFinite(position)) continue;
        await setPoliticianPosition(db, politician.id, issueId, position, undefined, {
          isInitialSet: true,
        });
      }
    }

    return NextResponse.json({
      politician: {
        id: politician.id,
        fullName: politician.fullName,
        slug: politician.slug,
        partyId: partyCanon.id,
        partyShort: partyCanon.short,
        partyColor: partyCanon.color,
        homeConstituencyId: politician.homeConstituencyId,
        backgroundArchetype: politician.backgroundArchetype,
      },
      partiesAvailable: CANON_PARTIES.length,
    }, { status: 201 });
  } catch (err) {
    const status = err && typeof err === "object" && "status" in err ? Number(err.status) : 0;
    if (status === 409) {
      return NextResponse.json({ error: "Account already has an active politician" }, { status: 409 });
    }
    console.error("create-politician failed", err);
    return NextResponse.json({ error: "Command unavailable" }, { status: 503 });
  }
}
