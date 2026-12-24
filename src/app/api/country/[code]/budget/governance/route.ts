import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { requireHumanSessionWithCharacter } from "@/lib/api/requireAuth";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { parseJsonBody } from "@/lib/api/validate";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import {
  authorizeTerenaProcurement,
  cancelTerenaProcurement,
  fileTerenaBudgetMeasure,
  loadTerenaBudgetGovernance,
  payTerenaProcurement,
} from "@/lib/countries/ter/budgetGovernanceService";
import type { TerenaSpendingPurpose } from "@/lib/countries/ter/rules/fiscalAuthority";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ code: string }>;
}

const purposeSchema = z.enum([
  "healthcare",
  "education",
  "socialSecurity",
  "defense",
  "infrastructure",
  "administration",
  "other",
]);

const lineSchema = z
  .object({
    purpose: purposeSchema,
    percent: z.number().int().min(0).max(100),
  })
  .strict();

const bodySchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("file_bill"),
      kind: z.enum(["budget", "supplementary", "amendment", "reduction"]),
      lines: z.array(lineSchema).min(1).max(7),
      confirmElectionRisk: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("authorize_procurement"),
      purpose: purposeSchema,
      title: z.string().trim().min(2).max(120),
      amount: z.number().finite().positive().max(1_000_000_000_000_000),
      counterparty: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("background") }).strict(),
        z
          .object({
            kind: z.literal("publicBuyer"),
            accountId: z.string().min(1).max(200),
          })
          .strict(),
      ]),
    })
    .strict(),
  z
    .object({
      action: z.literal("pay_procurement"),
      orderId: z.string().regex(/^[a-f\d]{24}$/),
    })
    .strict(),
  z
    .object({
      action: z.literal("cancel_procurement"),
      orderId: z.string().regex(/^[a-f\d]{24}$/),
    })
    .strict(),
]);

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { code } = await params;
    if (!isTerenaCountry(code.toUpperCase()))
      return errorResponse(404, "Budget governance is not available for this country.");
    const db = await getDb();
    const user = await getAuthUserWithCharacter().catch(() => null);
    const viewer = user?.character
      ? { characterId: user.character._id.toString(), name: user.character.name }
      : null;
    const view = await loadTerenaBudgetGovernance(db, viewer);
    if (!view) return errorResponse(404, "The Terena budget is unavailable for this world.");
    return NextResponse.json(view, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleRouteError(error);
  }
}

async function handlePOST(request: Request, { params }: RouteParams) {
  try {
    const { code } = await params;
    if (!isTerenaCountry(code.toUpperCase()))
      return errorResponse(404, "Budget governance is not available for this country.");
    const auth = await requireHumanSessionWithCharacter(request);
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(`budget-governance:${auth.user.userId}`, 30, 60_000);
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, bodySchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const character = auth.user.character;
    let result;
    if (parsed.data.action === "file_bill") {
      result = await fileTerenaBudgetMeasure(db, auth.user, character, {
        kind: parsed.data.kind,
        lines: parsed.data.lines.map((line) => ({
          purpose: line.purpose as TerenaSpendingPurpose,
          percent: line.percent,
        })),
        confirmElectionRisk: parsed.data.confirmElectionRisk,
      });
    } else if (parsed.data.action === "authorize_procurement") {
      result = await authorizeTerenaProcurement(db, character, {
        purpose: parsed.data.purpose as TerenaSpendingPurpose,
        title: parsed.data.title,
        amount: parsed.data.amount,
        counterparty: parsed.data.counterparty,
      });
    } else if (parsed.data.action === "pay_procurement") {
      result = await payTerenaProcurement(db, character, { orderId: parsed.data.orderId });
    } else {
      result = await cancelTerenaProcurement(db, character, {
        orderId: parsed.data.orderId,
      });
    }
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
