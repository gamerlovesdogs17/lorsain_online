import { expandSector } from "@/lib/corporations/commands/sectorOperations/expandSector";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/corporations/[id]/sectors — Expand into a new sector in a target state.
// Auth: requireBasicAuth
// Errors: 400, 403, 404, 409, 503
async function handlePOST(request: Request, { params }: RouteParams) {
  return expandSector(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
