import {
  GET as handleGET,
  PATCH as handlePATCH,
  DELETE as handleDELETE,
} from "@/lib/api/commands/country/[code]/parties/[id]/caucuses/[slug]/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

function routePATCH(...args: Parameters<typeof handlePATCH>) {
  return handlePATCH(...args);
}

function routeDELETE(...args: Parameters<typeof handleDELETE>) {
  return handleDELETE(...args);
}

export const PATCH = withWorldMutationRoute(routePATCH);
export const DELETE = withWorldMutationRoute(routeDELETE);
