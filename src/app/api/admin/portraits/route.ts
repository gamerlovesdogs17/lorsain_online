import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { parseJsonBody } from "@/lib/api/validate";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { getDb } from "@/lib/mongodb";
import { createAdminLog } from "@/lib/adminLog";
import { resolveStaffRole } from "@/lib/staff/rules";
import { nppsCollection } from "@/lib/db/repositories/npps";
import {
  approvedTerenaPhotographicPortraits,
  isTerenaPhotographicPortraitPath,
} from "@/lib/countries/ter/portraits/catalogue";
import {
  bundledTerenaPhotographicCatalogue,
  diagnoseTerenaPortraitCoverage,
  reconcileTerenaLeadershipPortraits,
  repairTerenaPortraits,
  replaceTerenaPortrait,
} from "@/lib/countries/ter/portraits/service";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const portraitSchema = z.object({
  action: z.enum([
    "preview-leadership",
    "reconcile-leadership",
    "preview-repair",
    "repair",
    "replace",
  ]),
  replaceIllustrated: z.boolean().optional(),
  includeOrdinary: z.boolean().optional(),
  nppId: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .optional(),
  portraitId: z
    .string()
    .regex(/^TER-P-\d{4}$/)
    .optional(),
});

function catalogueSummary() {
  const catalogue = bundledTerenaPhotographicCatalogue();
  const approved = approvedTerenaPhotographicPortraits(catalogue);
  const licenceCounts: Record<string, number> = {};
  for (const entry of approved) {
    licenceCounts[entry.licence] = (licenceCounts[entry.licence] ?? 0) + 1;
  }
  return {
    catalogue: {
      version: catalogue.version,
      status: catalogue.status,
      approvedPool: approved.length,
      licensingPolicy: catalogue.licensingPolicy,
      illustrativeLikenessNotice: catalogue.illustrativeLikenessNotice ?? null,
      licenceCounts,
    },
  };
}

// GET /api/admin/portraits — Terena NPC portrait coverage, provenance and repair preview.
// Auth: requireAdmin
export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    const db = await getDb();
    const url = new URL(request.url);
    const nppId = url.searchParams.get("nppId");
    const portraitId = url.searchParams.get("portraitId");
    const catalogue = bundledTerenaPhotographicCatalogue();
    const approved = approvedTerenaPhotographicPortraits(catalogue);
    if (portraitId) {
      const entry = approved.find((candidate) => candidate.id === portraitId);
      if (!entry) return errorResponse(404, "Portrait not found in the approved catalogue.");
      return NextResponse.json({
        entry,
        illustrativeLikenessNotice: catalogue.illustrativeLikenessNotice ?? null,
      });
    }
    if (nppId) {
      if (!ObjectId.isValid(nppId)) return errorResponse(400, "Invalid NPP id.");
      const npp = await nppsCollection(db).findOne(
        { _id: new ObjectId(nppId), countryId: "TER" },
        { projection: { name: 1, avatarUrl: 1, gender: 1, retiredAt: 1 } }
      );
      if (!npp) return errorResponse(404, "Terena NPP not found.");
      const entry = approved.find((candidate) => candidate.path === npp.avatarUrl) ?? null;
      return NextResponse.json({
        npp: {
          id: String(npp._id),
          name: npp.name ?? "",
          avatarUrl: typeof npp.avatarUrl === "string" ? npp.avatarUrl : null,
          gender: npp.gender ?? "unknown",
          retiredAt: npp.retiredAt ?? null,
        },
        photographic: isTerenaPhotographicPortraitPath(npp.avatarUrl),
        provenance: entry,
        illustrativeLikenessNotice: catalogue.illustrativeLikenessNotice ?? null,
      });
    }
    const [coverage, leadershipPreview] = await Promise.all([
      diagnoseTerenaPortraitCoverage(db),
      reconcileTerenaLeadershipPortraits(db, { dryRun: true, catalogue }),
    ]);
    return NextResponse.json({ coverage, leadershipPreview, ...catalogueSummary() });
  } catch (error) {
    return handleRouteError(error);
  }
}

// POST /api/admin/portraits — preview or apply portrait reconciliation, repair and replacement.
// Auth: requireAdmin, administrators only.
async function handlePOST(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    if (resolveStaffRole(auth.admin) !== "admin") return errorResponse(403, "Forbidden");
    const parsed = await parseJsonBody(request, portraitSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const catalogue = bundledTerenaPhotographicCatalogue();
    const data = parsed.data;
    if (data.action === "replace") {
      if (!data.nppId || !data.portraitId) {
        return errorResponse(400, "Replacing a portrait needs nppId and portraitId.");
      }
      const result = await replaceTerenaPortrait(db, {
        nppId: new ObjectId(data.nppId),
        portraitId: data.portraitId,
        catalogue,
      });
      if (!result.ok) return errorResponse(400, result.error);
      await createAdminLog(
        {
          category: "system",
          action: "terena_portrait_manage",
          username: auth.admin.username,
          adminUsername: auth.admin.username,
          details: JSON.stringify({
            action: "replace",
            nppId: data.nppId,
            portraitId: data.portraitId,
          }),
        },
        db
      );
      return NextResponse.json(result);
    }
    if (data.action === "preview-leadership") {
      return NextResponse.json({
        leadership: await reconcileTerenaLeadershipPortraits(db, { dryRun: true, catalogue }),
      });
    }
    if (data.action === "reconcile-leadership") {
      const leadership = await reconcileTerenaLeadershipPortraits(db, { catalogue });
      await createAdminLog(
        {
          category: "system",
          action: "terena_portrait_manage",
          username: auth.admin.username,
          adminUsername: auth.admin.username,
          details: JSON.stringify({ action: "reconcile-leadership", ...leadership }),
        },
        db
      );
      return NextResponse.json({ leadership, coverage: await diagnoseTerenaPortraitCoverage(db) });
    }
    const dryRun = data.action === "preview-repair";
    const repaired = await repairTerenaPortraits(db, {
      dryRun,
      replaceIllustrated: data.replaceIllustrated === true,
      includeOrdinary: data.includeOrdinary === true,
      catalogue,
    });
    if (!dryRun) {
      await createAdminLog(
        {
          category: "system",
          action: "terena_portrait_manage",
          username: auth.admin.username,
          adminUsername: auth.admin.username,
          details: JSON.stringify({
            action: "repair",
            replaceIllustrated: data.replaceIllustrated === true,
            includeOrdinary: data.includeOrdinary === true,
            missingAssigned: repaired.missing.assigned,
            illustratedAssigned: repaired.illustrated.assigned,
          }),
        },
        db
      );
    }
    return NextResponse.json({ repair: repaired, dryRun });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
