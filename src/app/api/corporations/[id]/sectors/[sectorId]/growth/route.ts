import { setSectorGrowth } from "@/lib/corporations/commands/sectorOperations/setSectorGrowth";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/growth — Update a sector's growth target.
// Auth: requireBasicAuth
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return setSectorGrowth(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
