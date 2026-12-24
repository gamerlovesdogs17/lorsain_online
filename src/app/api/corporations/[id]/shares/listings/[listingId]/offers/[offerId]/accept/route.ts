import { acceptShareOffer } from "@/lib/corporations/commands/shareTrading/acceptShareOffer";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; listingId: string; offerId: string }>;
}

// POST /api/corporations/[id]/shares/listings/[listingId]/offers/[offerId]/accept — Accept a pending private listing offer.
// Auth: requireBasicAuth
// Errors: 400, 403, 404, 409, 503
async function handlePOST(request: Request, { params }: RouteParams) {
  return acceptShareOffer(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
