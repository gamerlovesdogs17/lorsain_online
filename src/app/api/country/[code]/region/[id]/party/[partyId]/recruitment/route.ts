import {
  GET as handleGET,
  POST as handlePOST,
} from "@/lib/api/commands/country/[code]/region/[id]/party/[partyId]/recruitment/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const POST = withWorldMutationRoute(routePOST);
