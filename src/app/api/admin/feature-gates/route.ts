import { withAdminRoute } from "@/lib/api/withAdminAuth";
import {
  readFeatureGates,
  changeFeatureGate,
} from "@/lib/api/commands/admin/feature-gates/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";
export const GET = withAdminRoute(async () => readFeatureGates());
const handlePOST = withAdminRoute(async (auth, request: Request) =>
  changeFeatureGate(request, auth.admin.username)
);

export const POST = withWorldMutationRoute(handlePOST);
