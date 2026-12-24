import { setSectorSupplyPriority } from "@/lib/corporations/commands/sectorOperations/setSectorSupplyPriority";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/supply-priority — Sell outside buyers first.
// Auth: requireBasicAuth (CEO)
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return setSectorSupplyPriority(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
