import { updateCorporationSettings } from "@/lib/corporations/commands/capitalOperations/updateCorporationSettings";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/corporations/[id]/settings — Update corporation budgets, salary, and dividend settings.
// Auth: requireBasicAuth
// Errors: 400, 403, 404
async function handlePOST(request: Request, { params }: RouteParams) {
  return updateCorporationSettings(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
