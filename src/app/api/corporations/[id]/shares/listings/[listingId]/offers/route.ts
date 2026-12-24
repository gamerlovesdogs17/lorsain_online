import { submitShareOffer } from "@/lib/corporations/commands/shareTrading/submitShareOffer";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; listingId: string }>;
}

// POST /api/corporations/[id]/shares/listings/[listingId]/offers — Submit an offer against a private share listing.
// Auth: requireBasicAuth
// Errors: 400, 403, 404, 503
async function handlePOST(request: Request, { params }: RouteParams) {
  return submitShareOffer(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
