/**
 * Architecture rules of the event-driven design, enforced against the SOURCE (no infrastructure needed).
 *
 *   1. Dual-write is impossible: nothing publishes to the broker except the Outbox relay.
 *   2. One adapter: only EventBusService talks to the Dapr SDK.
 *   3. Every event in the catalog has a producer (an Outbox write) — except the explicitly RESERVED ones below.
 *   4. The reserved list cannot go stale: an event listed there that gains a producer must be removed from it.
 */
import * as fs from 'fs';
import * as path from 'path';
import { EVENT_CATALOG } from '../../../src/shared/events';

const SRC = path.resolve(__dirname, '../../../src');
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []));
const FILES = walk(SRC);
const rel = (f: string) => path.relative(SRC, f).split(path.sep).join('/');
const read = (f: string) => fs.readFileSync(f, 'utf8');

/** Declared in the catalog, intentionally not produced yet (documented in docs/EVENT_CATALOG.md §7). */
const RESERVED_EVENTS = ['notification.created', 'cache.invalidate'];

/** Topics written to the Outbox: quoted catalog names near `outboxEvent.create(` or in `updateAndEmit(...)` calls. */
function producedTopics(): Set<string> {
  const names = EVENT_CATALOG.map((d) => d.name);
  const found = new Set<string>();
  for (const f of FILES) {
    const lines = read(f).split('\n');
    lines.forEach((line, i) => {
      let text = '';
      if (/outboxEvent\.create\(/.test(line)) {
        let end = i + 1;
        while (end < lines.length && end < i + 40 && !/outboxEvent\.create\(/.test(lines[end])) end++;
        text = lines.slice(i, end).join(' ');
      } else if (/\.updateAndEmit\(/.test(line)) text = line;
      for (const n of names) if (text.includes(`'${n}'`)) found.add(n);
    });
  }
  return found;
}

describe('event-driven architecture rules', () => {
  it('only the Outbox relay (and the bus itself) may publish to the broker — no dual writes', () => {
    const offenders = FILES.filter((f) => !['common/outbox/outbox-relay.service.ts', 'common/events/event-bus.service.ts'].includes(rel(f)))
      .filter((f) => /\b(?:bus|eventBus)\.publish\(/.test(read(f)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('only EventBusService imports the Dapr SDK (a single adapter to mock, trace and replace)', () => {
    const importers = FILES.filter((f) => /from ['"]@dapr\/dapr['"]/.test(read(f))).map(rel);
    expect(importers).toEqual(['common/events/event-bus.service.ts']);
  });

  it('every catalog event has a producer, except the reserved ones', () => {
    const produced = producedTopics();
    const orphans = EVENT_CATALOG.map((d) => d.name).filter((n) => !produced.has(n) && !RESERVED_EVENTS.includes(n));
    expect(orphans).toEqual([]);
  });

  it('the reserved list is not stale: reserved events really have no producer yet and exist in the catalog', () => {
    const produced = producedTopics();
    const names = EVENT_CATALOG.map((d) => d.name);
    for (const r of RESERVED_EVENTS) {
      expect(names).toContain(r);
      expect(produced.has(r)).toBe(false);
    }
  });

  it('every produced topic is declared in the catalog (no ad-hoc topics)', () => {
    const declared = new Set(EVENT_CATALOG.map((d) => d.name));
    const written: string[] = [];
    for (const f of FILES) {
      const lines = read(f).split('\n');
      lines.forEach((line, i) => {
        if (!/outboxEvent\.create\(/.test(line)) return;
        const window = lines.slice(i, i + 40).join(' ');
        const m = /\btopic\s*:\s*'([a-z_.]+)'/.exec(window);
        if (m) written.push(m[1]);
      });
    }
    expect(written.filter((t) => !declared.has(t))).toEqual([]);
  });
});
