import { relocateHeadquarters } from "@/lib/corporations/commands/capitalOperations/relocateHeadquarters";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/corporations/[id]/relocate — Relocate corporation headquarters and handle payment/currency effects.
// Auth: requireBasicAuth
// Errors: 400, 401, 403, 404, 409, 429, 500, 503
async function handlePOST(request: Request, { params }: RouteParams) {
  return relocateHeadquarters(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
