import { renameSector } from "@/lib/corporations/commands/sectorOperations/renameSector";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; sectorId: string }>;
}

// POST /api/corporations/[id]/sectors/[sectorId]/name — Rename a sector's display name.
// Auth: requireBasicAuth
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return renameSector(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
