import { setSectorWageLevel } from "@/lib/corporations/commands/sectorOperations/setSectorWageLevel";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/wage — Set a sector's wage level (Labour system).
// Auth: requireBasicAuth (CEO).
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return setSectorWageLevel(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
