import type { Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { errorResponse } from "./errors";
import { isWorldWriteMethod } from "@/lib/admin/worldWriteAdmission";
import {
  withWorldMutationCustody,
  WorldMaintenanceBusyError,
} from "@/lib/admin/worldMaintenanceCustody";

function requestFromArgs(args: readonly unknown[]): Request | null {
  const first = args[0];
  return first instanceof Request ? first : null;
}

function isMutatingArgs(args: readonly unknown[]): boolean {
  const request = requestFromArgs(args);
  return request ? isWorldWriteMethod(request.method) : false;
}

export interface WorldMutationRouteOptions {
  owner?: string;
  ttlMs?: number;
  /** Database resolver for harnesses and tests; defaults to the app database. */
  resolveDb?: () => Promise<Db>;
}

/**
 * Run a route handler inside a durable mutation registration. Handlers without
 * a Request argument keep their direct-call behaviour; Next.js always passes
 * the request, so live mutations are registered.
 */
export function withWorldMutationRoute<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response> | Response,
  options: WorldMutationRouteOptions = {}
): (...args: Args) => Promise<Response> {
  return async (...args: Args): Promise<Response> => {
    if (!isMutatingArgs(args)) return handler(...args);
    const db = options.resolveDb ? await options.resolveDb() : await getDb();
    try {
      return await withWorldMutationCustody(db, async () => handler(...args), {
        owner: options.owner ?? "route-mutation",
        ...(options.ttlMs != null ? { ttlMs: options.ttlMs } : {}),
      });
    } catch (error) {
      if (error instanceof WorldMaintenanceBusyError) {
        return errorResponse(409, error.message, { code: "world_reset_in_progress" });
      }
      throw error;
    }
  };
}

/** Wrap a handler that serves both reads and writes, registering only writes. */
export function withWorldMutationMethod<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response> | Response,
  options: WorldMutationRouteOptions = {}
): (...args: Args) => Promise<Response> {
  return withWorldMutationRoute(handler, options);
}
