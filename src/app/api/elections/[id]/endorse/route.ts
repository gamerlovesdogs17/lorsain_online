import {
  POST as handlePOST,
  DELETE as handleDELETE,
} from "@/lib/api/commands/elections/[id]/endorse/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

function routeDELETE(...args: Parameters<typeof handleDELETE>) {
  return handleDELETE(...args);
}

export const POST = withWorldMutationRoute(routePOST);
export const DELETE = withWorldMutationRoute(routeDELETE);
