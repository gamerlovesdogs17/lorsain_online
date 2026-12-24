import { abandonSector } from "@/lib/corporations/commands/sectorOperations/abandonSector";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/abandon — Abandon a sector and restore it to the unowned pool.
// Auth: requireBasicAuth
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return abandonSector(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
