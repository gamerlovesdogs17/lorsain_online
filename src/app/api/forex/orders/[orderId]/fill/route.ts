import { POST as handlePOST } from "@/lib/api/commands/forex/orders/[orderId]/fill/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const POST = withWorldMutationRoute(routePOST);
