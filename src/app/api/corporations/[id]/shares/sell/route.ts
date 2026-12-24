import { sellPublicShares } from "@/lib/corporations/commands/shareTrading/sellPublicShares";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/corporations/[id]/shares/sell — Sell shares into public float at current market price.
// Auth: requireBasicAuth
// Errors: 400, 403, 404, 409
async function handlePOST(request: Request, { params }: RouteParams) {
  return sellPublicShares(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
