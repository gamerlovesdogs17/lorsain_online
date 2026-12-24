import { GET as handleGET, POST as handlePOST } from "@/lib/api/commands/congress/bills/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

export const POST = withWorldMutationRoute((...args: Parameters<typeof handlePOST>) =>
  handlePOST(...args)
);
