import * as fs from 'fs';
import * as path from 'path';
import { EVENT_CATALOG, assertEnvelope, dlqTopicFor, getDefinition, topicFor, transportsFor, validatePayload } from '../../../src/shared/events';

const SRC = path.resolve(__dirname, '../../../src');
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));

describe('event catalog', () => {
  it('has unique event names and valid definitions', () => {
    const names = EVENT_CATALOG.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
    for (const d of EVENT_CATALOG) {
      expect(d.version).toBeGreaterThanOrEqual(1);
      expect(d.transports.length).toBeGreaterThan(0);
      expect(new Set(d.transports).size).toBe(d.transports.length);
      expect(d.owner).toBeTruthy();
    }
  });

  it('routes every event to exactly one transport (dual publication must be an explicit decision)', () => {
    for (const d of EVENT_CATALOG) expect(d.transports).toHaveLength(1);
  });

  it('keeps the established split: Redis Streams for immediate updates, Kafka for durable facts', () => {
    for (const t of ['user.login', 'progress.updated', 'notification.created', 'cache.invalidate', 'certificate.issued']) expect(transportsFor(t)).toEqual(['redis']);
    for (const t of ['payment.completed', 'enrollment.completed', 'course.published', 'user.registered']) expect(transportsFor(t)).toEqual(['kafka']);
  });

  it('every topic literal written to the outbox in src/ exists in the catalog (no uncatalogued events)', () => {
    const used = new Set<string>();
    for (const f of walk(SRC)) {
      const text = fs.readFileSync(f, 'utf8');
      for (const m of text.matchAll(/topic:\s*'([a-z_.]+)'/g)) used.add(m[1]);
      for (const m of text.matchAll(/'(Course(?:Updated|Archived)Event)',\s*'([a-z_.]+)'/g)) used.add(m[2]); // updateAndEmit(...)
    }
    used.delete('');
    const missing = [...used].filter((t) => !getDefinition(t));
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(10);
  });

  it('every in-process subscriber names a topic that exists in the catalog', () => {
    const subscribed = new Set<string>();
    for (const f of walk(SRC)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/bus\.subscribe\(\s*'([a-z_.]+)'/g)) subscribed.add(m[1]);
    expect([...subscribed].filter((t) => !getDefinition(t))).toEqual([]);
  });

  it('declared consumers match what is actually subscribed (documentation cannot drift)', () => {
    const subscribed = new Map<string, number>();
    for (const f of walk(SRC)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/bus\.subscribe\(\s*'([a-z_.]+)'/g)) subscribed.set(m[1], (subscribed.get(m[1]) ?? 0) + 1);
    for (const d of EVENT_CATALOG) expect({ topic: d.name, subscribers: subscribed.get(d.name) ?? 0 }).toEqual({ topic: d.name, subscribers: d.consumers.length });
  });
});

describe('payload validation', () => {
  it('accepts a valid payload and tolerates unknown extra fields (tolerant reader)', () => {
    expect(validatePayload('payment.completed', { paymentId: 'p', userId: 'u', courseId: 'c', amountCents: 100 })).toEqual([]);
    expect(validatePayload('payment.completed', { paymentId: 'p', orderId: 'o', userId: 'u', courseId: 'c', amountCents: 100, brandNewField: 1 })).toEqual([]);
  });
  it('rejects missing and mistyped required fields', () => {
    expect(validatePayload('payment.completed', { paymentId: 'p', userId: 'u', courseId: 'c' })).toContain('missing required field "amountCents"');
    expect(validatePayload('payment.completed', { paymentId: 'p', userId: 'u', courseId: 'c', amountCents: '100' })).toContain('field "amountCents" must be a number');
    expect(validatePayload('course.published', null)).toEqual(['payload must be an object']);
  });
  it('rejects uncatalogued events', () => {
    expect(validatePayload('nope.nothing', {})[0]).toMatch(/not in the event catalog/);
  });
});

describe('versioning + envelope', () => {
  it('v1 keeps the bare topic, later versions get a suffix so they can run side by side', () => {
    expect(topicFor('course.published', 1)).toBe('course.published');
    expect(topicFor('course.published', 2)).toBe('course.published.v2');
    expect(dlqTopicFor('course.published')).toBe('dlq.course.published');
  });
  it('validates the envelope', () => {
    const ok = { id: 'e', type: 't', version: 1, topic: 't', occurredAt: new Date().toISOString(), correlationId: 'c', causationId: null, producer: 'p', aggregate: { type: 'A', id: '1' }, payload: {} };
    expect(assertEnvelope(ok)).toEqual([]);
    expect(assertEnvelope({ ...ok, version: 0 })).toContain('envelope.version must be a positive integer');
    expect(assertEnvelope({ ...ok, id: '' })).toContain('envelope.id is required');
  });
});
