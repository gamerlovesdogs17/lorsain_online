import { fillShareOrder } from "@/lib/corporations/commands/shareTrading/fillShareOrder";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; orderId: string }>;
}

// POST /api/corporations/[id]/shares/orders/[orderId]/fill — Fill another holder's open order.
// Auth: requireBasicAuth
// Errors: 400, 403, 404, 409, 503
async function handlePOST(request: Request, { params }: RouteParams) {
  return fillShareOrder(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
