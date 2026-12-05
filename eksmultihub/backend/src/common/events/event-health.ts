/**
 * Pure rules behind GET /api/health/events — kept separate from the controller so they can be unit-tested without Nest,
 * Dapr or a database.
 *
 *   down      the event system cannot move events: Dapr is enabled but the sidecar does not answer, or our own Dapr SDK
 *             server (the subscription endpoint) is not listening → HTTP 503
 *   degraded  events flow but something needs attention: the outbox backlog is old, or rows were dead-lettered → HTTP 200
 *   ok        everything healthy (also the status when Dapr is disabled on purpose: in-process delivery)
 */
export type SidecarState = 'up' | 'down' | 'disabled';
export type EventHealthStatus = 'ok' | 'degraded' | 'down';

export interface EventHealthInput {
  daprEnabled: boolean;
  serverListening: boolean;
  sidecar: SidecarState;
  pending: number;
  deadLettered: number;
  /** Age in seconds of the OLDEST unpublished outbox row (null when none are pending). */
  oldestPendingSeconds: number | null;
}

export const OUTBOX_LAG_WARN_SECONDS = 300;

export function evaluateEventHealth(i: EventHealthInput): { status: EventHealthStatus; reasons: string[] } {
  const reasons: string[] = [];
  let status: EventHealthStatus = 'ok';
  const raise = (to: EventHealthStatus, why: string) => {
    reasons.push(why);
    if (to === 'down' || (to === 'degraded' && status === 'ok')) status = to;
  };

  if (i.daprEnabled) {
    if (i.sidecar === 'down') raise('down', 'Dapr sidecar is not reachable');
    if (!i.serverListening) raise('down', 'Dapr SDK subscription server is not listening (no events can be consumed)');
  }
  if (i.oldestPendingSeconds !== null && i.oldestPendingSeconds > OUTBOX_LAG_WARN_SECONDS) {
    raise('degraded', `oldest unpublished outbox event is ${Math.round(i.oldestPendingSeconds)}s old (> ${OUTBOX_LAG_WARN_SECONDS}s)`);
  }
  if (i.deadLettered > 0) raise('degraded', `${i.deadLettered} outbox event(s) were dead-lettered`);
  return { status, reasons };
}

export const httpStatusFor = (s: EventHealthStatus): number => (s === 'down' ? 503 : 200);
