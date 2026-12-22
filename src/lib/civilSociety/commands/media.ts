import { ObjectId, type Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { billsCollection } from "@/lib/db/repositories/bills";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { newsPostsCollection } from "@/lib/db/repositories/newsPosts";
import { createSystemNewsPost } from "@/lib/news";
import { loadCivilSocietyConstitution } from "../constitution";
import {
  chargeCharacterAction,
  cleanTitle,
  fail,
  hasBlockedWords,
  isLeader,
  MAX_EDITORIAL_LENGTH,
  resolveOrganizationBySlug,
  runCharacterPayment,
  type CivilSocietyCommandResult,
} from "./common";

export async function publishOrganizationEditorial(
  db: Db,
  character: Character,
  slug: string,
  input: { title: string; body: string; billId?: string }
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.category !== "media" || !org.mediaProfile) {
    return fail(400, "Only media organizations publish editorials.");
  }
  if (org.status !== "active") return fail(403, "This outlet is currently suspended.");
  if (!isLeader(org, character._id))
    return fail(403, "Only the outlet's editor can publish an editorial.");
  const title = cleanTitle(input.title, 140);
  const body = cleanTitle(input.body, MAX_EDITORIAL_LENGTH);
  if (title.length < 5 || body.length < 40) {
    return fail(400, "An editorial needs a title and at least 40 characters of argument.");
  }
  if (hasBlockedWords(`${title} ${body}`))
    return fail(400, "Editorial text contains prohibited language.");
  const constitution = await loadCivilSocietyConstitution(db);
  if (
    constitution.pressRule.licenseRequiredForEditorials &&
    org.mediaProfile.licenseStatus === "restricted"
  ) {
    return fail(
      403,
      "A communications licence restriction blocks this outlet from publishing editorials."
    );
  }
  if (org.mediaProfile.editorialCapacity < 25) {
    return fail(400, "The newsroom does not have enough editorial capacity for this turn.");
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const outletPostsThisTurn = await newsPostsCollection(db).countDocuments({
    organizationId: org._id,
    newsKind: "editorial",
    civilSocietyTurn: turn,
  });
  if (
    outletPostsThisTurn >=
    Math.min(org.mediaProfile.editorialsPerTurn, constitution.pressRule.editorialCapPerTurn)
  ) {
    return fail(429, "This outlet already published its editorial for this turn.");
  }
  if (!(await chargeCharacterAction(character, 2)))
    return fail(400, "Publishing an editorial requires 2 actions.");
  const now = new Date();
  let factualReference = "";
  let eventRef: string | undefined;
  if (input.billId && ObjectId.isValid(input.billId)) {
    const bill = await billsCollection(db).findOne({
      _id: new ObjectId(input.billId),
      countryId: "TER",
    });
    if (bill) {
      factualReference = ` The editorial responds to the recorded bill "${bill.title ?? "Legislation"}", whose National Assembly record shows status ${String(bill.status ?? "active")}.`;
      eventRef = `bill:${input.billId}`;
    }
  }
  const postId = new ObjectId();
  const content = `This is an editorial expressing the view of ${org.name}, not a factual news report.${factualReference} ${body}`;
  const spent = await runCharacterPayment(db, character, 0, 2, async (tx) => {
    const orgUpdate = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(
      tx
    ).updateOne(
      { _id: org._id, "mediaProfile.editorialCapacity": { $gte: 25 } },
      {
        $inc: { "mediaProfile.editorialCapacity": -25 },
        $set: { "mediaProfile.lastPublishedTurn": turn, lastActionTurn: turn, updatedAt: now },
      }
    );
    if (orgUpdate.modifiedCount === 0) throw new Error("ORG_RESOURCE_CHANGED");
    await createSystemNewsPost(content, "general", {
      db: tx,
      id: postId,
      title: title.startsWith("Editorial:") ? title : `Editorial: ${title}`,
      authorName: org.name,
      newsKind: "editorial",
      organizationId: org._id,
      organizationSlug: org.slug,
      sourceName: org.name,
      sourceOwnership: org.mediaProfile?.ownership,
      editorialStance: org.mediaProfile?.editorialStance,
      credibility: org.mediaProfile?.credibility,
      eventRefs: eventRef ? [eventRef] : [`org:${org.canonicalId}`],
      regionIds:
        (org.mediaProfile?.reachRegionIds ?? []).length > 0
          ? org.mediaProfile!.reachRegionIds
          : org.regionIds,
      civilSocietyTurn: turn,
    });
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: new ObjectId(),
      orgId: org._id,
      countryId: "TER",
      kind: "media_contribution",
      targetKind: "government",
      targetName: org.name,
      issueId: org.issueIds[0],
      turn,
      active: true,
      expiresTurn: turn + 4,
      note: `Editorial published: ${title}`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      evidenceRefs: eventRef
        ? [eventRef, `post:${postId.toHexString()}`]
        : [`post:${postId.toHexString()}`],
      createdAt: now,
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "ORG_RESOURCE_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "The newsroom capacity changed. Reload and try again.",
      };
    }
    throw error;
  });
  if (!spent.ok) return fail(spent.status, spent.error);
  return { ok: true, status: 201, postId: postId.toHexString(), title: `Editorial: ${title}` };
}
