import {
  POST as handlePOST,
  GET as handleGET,
} from "@/lib/api/commands/admin/officials/appoint/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export const POST = withWorldMutationRoute((...args: Parameters<typeof handlePOST>) =>
  handlePOST(...args)
);

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}
