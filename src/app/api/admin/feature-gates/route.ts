import { withAdminRoute } from "@/lib/api/withAdminAuth";
import {
  readFeatureGates,
  changeFeatureGate,
} from "@/lib/api/commands/admin/feature-gates/handlers";
export const GET = withAdminRoute(async () => readFeatureGates());
export const POST = withAdminRoute(async (auth, request: Request) =>
  changeFeatureGate(request, auth.admin.username)
);
