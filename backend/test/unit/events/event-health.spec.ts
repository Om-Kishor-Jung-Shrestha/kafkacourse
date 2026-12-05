import { OUTBOX_LAG_WARN_SECONDS, evaluateEventHealth, httpStatusFor, type EventHealthInput } from '../../../src/common/events/event-health';

const healthy: EventHealthInput = { daprEnabled: true, serverListening: true, sidecar: 'up', pending: 0, deadLettered: 0, oldestPendingSeconds: null };

describe('evaluateEventHealth', () => {
  it('ok when everything is up and the outbox is drained', () => {
    expect(evaluateEventHealth(healthy)).toEqual({ status: 'ok', reasons: [] });
  });

  it('a young backlog is fine (events are being relayed)', () => {
    expect(evaluateEventHealth({ ...healthy, pending: 40, oldestPendingSeconds: 3 }).status).toBe('ok');
  });

  it('down when the sidecar is unreachable', () => {
    const r = evaluateEventHealth({ ...healthy, sidecar: 'down' });
    expect(r.status).toBe('down');
    expect(r.reasons[0]).toMatch(/sidecar/i);
  });

  it('down when our SDK subscription server is not listening (nothing can be consumed)', () => {
    expect(evaluateEventHealth({ ...healthy, serverListening: false }).status).toBe('down');
  });

  it('degraded when the oldest unpublished event is older than the threshold', () => {
    const r = evaluateEventHealth({ ...healthy, pending: 5, oldestPendingSeconds: OUTBOX_LAG_WARN_SECONDS + 1 });
    expect(r.status).toBe('degraded');
    expect(r.reasons[0]).toMatch(/outbox/);
  });

  it('degraded when rows were dead-lettered', () => {
    expect(evaluateEventHealth({ ...healthy, deadLettered: 2 })).toMatchObject({ status: 'degraded', reasons: [expect.stringMatching(/2 outbox event/)] });
  });

  it('down outranks degraded, and every reason is reported', () => {
    const r = evaluateEventHealth({ ...healthy, sidecar: 'down', deadLettered: 1, pending: 1, oldestPendingSeconds: 9999 });
    expect(r.status).toBe('down');
    expect(r.reasons).toHaveLength(3);
  });

  it('with Dapr disabled on purpose (in-process delivery) sidecar/server state is irrelevant', () => {
    expect(evaluateEventHealth({ ...healthy, daprEnabled: false, sidecar: 'disabled', serverListening: false }).status).toBe('ok');
  });
});

describe('httpStatusFor', () => {
  it('503 only when events are not flowing', () => {
    expect([httpStatusFor('ok'), httpStatusFor('degraded'), httpStatusFor('down')]).toEqual([200, 200, 503]);
  });
});
