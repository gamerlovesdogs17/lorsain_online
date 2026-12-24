import {
  GET as handleGET,
  POST as handlePOST,
  PATCH as handlePATCH,
  DELETE as handleDELETE,
} from "@/lib/api/commands/admin/country/[code]/elections/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

function routePATCH(...args: Parameters<typeof handlePATCH>) {
  return handlePATCH(...args);
}

function routeDELETE(...args: Parameters<typeof handleDELETE>) {
  return handleDELETE(...args);
}

export const POST = withWorldMutationRoute(routePOST);
export const PATCH = withWorldMutationRoute(routePATCH);
export const DELETE = withWorldMutationRoute(routeDELETE);
