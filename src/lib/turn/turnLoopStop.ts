/**
 * Cooperative stop for standalone turn workers.
 *
 * A signal only asks the loop to stop; the turn already running finishes and
 * commits at its normal boundary. `processTurn` refuses to start another turn
 * once the flag is set. Server deployments keep their own SIGTERM handler in
 * `shutdownHandler.ts`.
 */
let stopRequested = false;
let stopReason: string | null = null;

export function requestTurnLoopStop(reason = "stop requested"): void {
  stopRequested = true;
  stopReason = reason;
}

export function isTurnLoopStopRequested(): boolean {
  return stopRequested;
}

export function turnLoopStopReason(): string | null {
  return stopReason;
}

/** Test hook: clear the flag between loop runs. */
export function resetTurnLoopStop(): void {
  stopRequested = false;
  stopReason = null;
}

/**
 * Install signal handlers for a standalone worker. Unlike a server deploy,
 * these handlers do not exit: the current turn runs to its committed boundary
 * and the worker's loop reads `isTurnLoopStopRequested()` before the next turn.
 */
export function installTurnWorkerStopHandlers(
  proc: Pick<NodeJS.Process, "prependOnceListener"> = process
): void {
  const handle = (signal: NodeJS.Signals) => {
    requestTurnLoopStop(signal);
  };
  proc.prependOnceListener("SIGTERM", () => handle("SIGTERM"));
  proc.prependOnceListener("SIGINT", () => handle("SIGINT"));
}
