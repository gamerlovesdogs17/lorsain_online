import { buyListedSector } from "@/lib/corporations/commands/sectorOperations/buyListedSector";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/buy — Buy a listed sector from another corporation.
// Auth: requireBasicAuth
// Errors: 400, 403, 404, 409
async function handlePOST(request: Request, { params }: RouteParams) {
  return buyListedSector(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
