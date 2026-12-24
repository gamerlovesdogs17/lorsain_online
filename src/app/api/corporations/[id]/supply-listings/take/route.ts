import { takeSupplyListing } from "@/lib/corporations/commands/takeSupplyListing";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** POST: take a standing board listing, forming an active supply agreement. */
async function handlePOST(request: Request, { params }: RouteParams) {
  const { id } = await params;
  return takeSupplyListing(request, id);
}

export const POST = withWorldMutationRoute(handlePOST);
