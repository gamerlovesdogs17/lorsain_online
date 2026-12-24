import {
  POST as handlePOST,
  DELETE as handleDELETE,
  GET as handleGET,
} from "@/lib/api/commands/admin/officials/init/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

function routeDELETE(...args: Parameters<typeof handleDELETE>) {
  return handleDELETE(...args);
}

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

export const POST = withWorldMutationRoute(routePOST);
export const DELETE = withWorldMutationRoute(routeDELETE);
