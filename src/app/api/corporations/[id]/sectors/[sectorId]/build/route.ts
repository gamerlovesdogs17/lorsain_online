import { buildCapacity } from "@/lib/corporations/commands/sectorOperations/buildCapacity";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/build — Order, cancel, mothball
// or reactivate a sector's productive capacity (plants tier only).
// Auth: requireBasicAuth (CEO only)
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return buildCapacity(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
