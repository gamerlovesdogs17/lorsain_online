import { handleExecutiveOverview } from "@/lib/country/executiveOverview";
import { errorResponse } from "@/lib/api/errors";
import { GET as censureGet, POST as censurePost } from "@/lib/countries/ter/http/censureRoute";
import {
  GET as governorsGet,
  POST as governorsPost,
} from "@/lib/countries/ter/http/governorsRoute";
import {
  GET as accountabilityGet,
  POST as accountabilityPost,
} from "@/lib/countries/ter/http/accountabilityRoute";
import {
  GET as executiveGet,
  POST as executivePost,
} from "@/lib/countries/ter/http/executiveRoute";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

type RouteContext = { params: Promise<{ code: string }> };

// GET /api/country/[code]/executive — Executive overview by country.
// GET /api/country/[code]/executive?resource=censure|governors|accountability — Terena institution records.
// Auth: optional for reads.
export async function GET(request: Request, context: RouteContext) {
  const resource = new URL(request.url).searchParams.get("resource");
  if (resource === "censure") return censureGet(request, context);
  if (resource === "governors") return governorsGet(request, context);
  if (resource === "accountability") return accountabilityGet(request, context);
  if (resource === "executive") return executiveGet(request, context);
  return handleExecutiveOverview(request, context);
}

// POST /api/country/[code]/executive?resource=censure|governors|accountability — Terena actions.
// Auth: required by each resource handler.
async function handlePOST(request: Request, context: RouteContext) {
  const resource = new URL(request.url).searchParams.get("resource");
  if (resource === "censure") return censurePost(request, context);
  if (resource === "governors") return governorsPost(request, context);
  if (resource === "accountability") return accountabilityPost(request, context);
  if (resource === "executive") return executivePost(request, context);
  return errorResponse(404, "Unknown executive resource.");
}

export const POST = withWorldMutationRoute(handlePOST);
