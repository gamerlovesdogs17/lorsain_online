import { runHostileTakeover } from "@/lib/corporations/commands/takeovers/hostileTakeover";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/corporations/[id]/hostile-takeover — Absorb a subsidiary after paying minority holders.
// Auth: requireBasicAuth
// Errors: 400, 401, 403, 404, 429, 503
async function handlePOST(request: Request, { params }: RouteParams) {
  return runHostileTakeover(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
