import type { Db } from "mongodb";
import { errorResponse } from "./errors";
import { isWorldWriteMethod } from "@/lib/admin/worldWriteAdmission";
import {
  admitWorldMutation,
  runAdmittedWorldMutation,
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
  /** Pre-admit an explicit database for harnesses and tests; live routes admit through getDb. */
  resolveDb?: () => Promise<Db>;
}

/**
 * Run a route handler inside a lazy durable mutation admission scope. The
 * first real database handle acquired by the handler registers durable
 * custody; validation refusals that never reach the database stay read-only.
 * Handlers without a Request argument keep their direct-call behaviour;
 * Next.js always passes the request, so live mutations are registered.
 */
export function withWorldMutationRoute<Args extends unknown[], R>(
  handler: (...args: Args) => R | Promise<R>,
  options: WorldMutationRouteOptions = {}
): (...args: Args) => Promise<R | Response> {
  return async (...args: Args): Promise<R | Response> => {
    if (!isMutatingArgs(args)) return (await handler(...args)) as R;
    const outcome = await runAdmittedWorldMutation<R>(
      async (): Promise<R> => {
        if (options.resolveDb) await admitWorldMutation(await options.resolveDb());
        return (await handler(...args)) as R;
      },
      {
        owner: options.owner ?? "route-mutation",
        ...(options.ttlMs != null ? { ttlMs: options.ttlMs } : {}),
      }
    );
    if (!outcome.ok) {
      if (outcome.refusal) {
        return errorResponse(409, outcome.refusal.message, { code: "world_reset_in_progress" });
      }
      throw outcome.error;
    }
    return outcome.value;
  };
}

/** Wrap a handler that serves both reads and writes, registering only writes. */
export function withWorldMutationMethod<Args extends unknown[], R>(
  handler: (...args: Args) => R | Promise<R>,
  options: WorldMutationRouteOptions = {}
): (...args: Args) => Promise<R | Response> {
  return withWorldMutationRoute(handler, options);
}
