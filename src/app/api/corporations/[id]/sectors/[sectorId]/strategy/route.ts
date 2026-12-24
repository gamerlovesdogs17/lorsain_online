import { setSectorStrategy } from "@/lib/corporations/commands/sectorOperations/setSectorStrategy";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/strategy — Start a sector strategy transition.
// Auth: requireBasicAuth
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return setSectorStrategy(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
