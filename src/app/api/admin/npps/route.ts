import {
  GET as handleGET,
  POST as handlePOST,
  DELETE as handleDELETE,
} from "@/lib/api/commands/admin/npps/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

function routeDELETE(...args: Parameters<typeof handleDELETE>) {
  return handleDELETE(...args);
}

export const POST = withWorldMutationRoute(routePOST);
export const DELETE = withWorldMutationRoute(routeDELETE);
