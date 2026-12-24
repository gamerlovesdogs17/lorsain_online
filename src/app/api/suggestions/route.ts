import { PUT as handlePUT, POST as handlePOST } from "@/lib/api/commands/suggestions/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePUT(...args: Parameters<typeof handlePUT>) {
  return handlePUT(...args);
}

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const PUT = withWorldMutationRoute(routePUT);
export const POST = withWorldMutationRoute(routePOST);
