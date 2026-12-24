import { POST as handlePOST } from "@/lib/api/commands/admin/country/[code]/region/[id]/assign-seat/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const POST = withWorldMutationRoute(routePOST);
