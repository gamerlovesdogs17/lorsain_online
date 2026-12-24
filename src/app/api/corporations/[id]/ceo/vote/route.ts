import {
  POST as handlePOST,
  GET as handleGET,
  DELETE as handleDELETE,
} from "@/lib/api/commands/corporations/[id]/ceo/vote/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

function routeDELETE(...args: Parameters<typeof handleDELETE>) {
  return handleDELETE(...args);
}

export const POST = withWorldMutationRoute(routePOST);
export const DELETE = withWorldMutationRoute(routeDELETE);
