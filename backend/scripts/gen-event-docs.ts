/**
 * Generates docs/EVENT_CATALOG.md from the in-code catalog (src/shared/events), so the documentation can never
 * drift from the routing table the runtime actually uses.   npm run docs:events
 */
import * as fs from 'fs';
import * as path from 'path';
import { EVENT_CATALOG, dlqTopicFor } from '../src/shared/events';

// ── scan src/ so the doc names the exact file + line of every PRODUCER (outbox write) and CONSUMER (bus.subscribe) ──
const BACKEND = path.resolve(__dirname, '..');
const SRC = path.resolve(BACKEND, 'src');
const REPO = path.resolve(BACKEND, '..');
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []));
const rel = (f: string) => path.relative(BACKEND, f);
const files = walk(SRC).sort();

const CONSUMER_NAMES: Record<string, string> = {};
const constants = fs.readFileSync(path.join(SRC, 'shared/events/event-catalog.ts'), 'utf8');
for (const m of constants.matchAll(/^\s+(\w+): '([a-z-]+)',$/gm)) CONSUMER_NAMES[`CONSUMERS.${m[1]}`] = m[2];

/** Nearest `export class X` above a line — the class that owns the producer / consumer code. */
const classAt = (lines: string[], i: number): string => {
  for (let k = i; k >= 0; k--) {
    const m = /export (?:abstract )?class (\w+)/.exec(lines[k]);
    if (m) return m[1];
  }
  return '—';
};
/** `src/modules/<module>/…` → module; `src/common/<area>/…` → area; `src/projectors/…` → projectors. */
const moduleOf = (f: string): string => {
  const parts = rel(f).split(path.sep);
  return parts[1] === 'modules' || parts[1] === 'common' ? parts[2] : parts[1];
};
const quoted = (text: string) => [...text.matchAll(/'([a-z][a-z_.]*\.[a-z_.]+)'/g)].map((m) => m[1]);

interface Sub { topic: string; consumer: string; cls: string; module: string; where: string }
interface Pub { topic: string; cls: string; module: string; where: string }
const subs: Sub[] = [];
const pubs: Pub[] = [];

for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  lines.forEach((line, i) => {
    // ── consumers: bus.subscribe('<topic>' … { consumer: <NAME> })
    const m = /bus\.subscribe\(\s*'([a-z_.]+)'/.exec(line) ?? (/bus\.subscribe\(\s*$/.test(line) ? /^\s*'([a-z_.]+)'/.exec(lines[i + 1] ?? '') : null);
    if (m) {
      // the `{ consumer: … }` option can sit after a long inline handler: read until the next subscribe() or 50 lines
      let end = i + 1;
      while (end < lines.length && end < i + 50 && !/bus\.subscribe\(/.test(lines[end])) end++;
      const c = /consumer:\s*([\w.]+)/.exec(lines.slice(i, end).join(' '))?.[1] ?? '?';
      subs.push({ topic: m[1], consumer: CONSUMER_NAMES[c] ?? c, cls: classAt(lines, i), module: moduleOf(f), where: `${rel(f)}:${i + 1}` });
    }
    // ── producers: every outbox row is written by `outboxEvent.create({ data: { …, topic: '<topic>' } })`
    if (/outboxEvent\.create\(/.test(line)) {
      let end = i + 1;
      while (end < lines.length && end < i + 40 && !/outboxEvent\.create\(/.test(lines[end])) end++;
      const win = lines.slice(i, end).join(' ');
      const t = /\btopic\b(?:\s*:\s*([^,}]+))?\s*[,}]/.exec(win);
      let topics = t?.[1] ? quoted(t[1]) : [];
      if (topics.length) {
        for (const topic of topics) pubs.push({ topic, cls: classAt(lines, i), module: moduleOf(f), where: `${rel(f)}:${i + 1}` });
      } else {
        // shorthand `topic` (a parameter of a helper): the real producers are the helper's CALL sites in this file
        const helper = /private (?:async )?(\w+)\(/.exec([...lines.slice(0, i + 1)].reverse().find((l) => /private (?:async )?\w+\(/.test(l)) ?? '')?.[1];
        lines.forEach((l, j) => {
          if (helper && j !== i && new RegExp(`this\\.${helper}\\(`).test(l)) {
            const tp = quoted(l).filter((q) => /^[a-z]+\.[a-z_.]+$/.test(q) && !/Event$/.test(q));
            for (const topic of tp) pubs.push({ topic, cls: classAt(lines, j), module: moduleOf(f), where: `${rel(f)}:${j + 1}` });
          }
        });
        topics = [];
      }
    }
  });
}
const byTopic = <T extends { topic: string }>(a: T, b: T) => a.topic.localeCompare(b.topic);
subs.sort(byTopic);
pubs.sort(byTopic);
const loc = (w: string) => `\`${w}\``;

// ── transport-level consumer groups, read from the real infra files (not hard-coded) ──
const read = (p: string) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');
const yamlVal = (text: string, name: string) => new RegExp(`name:\\s*${name}\\s*\\n\\s*value:\\s*"?([^"\\n]+)"?`).exec(text)?.[1]?.trim() ?? '?';
const durable = read(path.join(REPO, 'infra/dapr/components/pubsub.durable.yaml'));
const immediate = read(path.join(REPO, 'infra/dapr/components/pubsub.immediate.yaml'));
const compose = read(path.join(REPO, 'docker-compose.yml'));
const appId = /"-app-id",\s*"([^"]+)"/.exec(compose)?.[1] ?? '?';
const kafkaGroup = yamlVal(durable, 'consumerGroup');
const redisConsumerId = yamlVal(immediate, 'consumerID');

// ── transport (Dapr SDK) + infrastructure locations, found by pattern so they never go stale ──
const lineOf = (file: string, re: RegExp, nth = 0): string => {
  const p = path.isAbsolute(file) ? file : path.join(REPO, file);
  if (!fs.existsSync(p)) return '`(missing)`';
  const hits = fs.readFileSync(p, 'utf8').split('\n').flatMap((l, i) => (re.test(l) ? [i + 1] : []));
  const rl = path.relative(REPO, p);
  return hits[nth] ? `\`${rl}:${hits[nth]}\`` : `\`${rl}\``;
};
const BUS = 'backend/src/common/events/event-bus.service.ts';
const RELAY = 'backend/src/common/outbox/outbox-relay.service.ts';
const wiring: [string, string, string][] = [
  ['Producer API', 'Transactional **Outbox**: `outboxEvent.create(...)` inside the business transaction (see §3 for every call site)', lineOf('backend/prisma/schema.prisma', /^model OutboxEvent/)],
  ['Outbox relay — claim', '`UPDATE … FOR UPDATE SKIP LOCKED … RETURNING` lease of due rows (multi-instance safe)', lineOf(RELAY, /async claim\(/)],
  ['Outbox relay — publish', '`EventBusService.publish(transport, envelope)` per transport, retry / backoff / dead-letter', lineOf(RELAY, /\.publish\(/)],
  ['Dapr SDK client', '`new DaprClient({ daprHost, daprPort })` (host from `DAPR_HOST`, default 127.0.0.1)', lineOf(BUS, /new DaprClient\(/)],
  ['Dapr SDK publish', '`client.pubsub.publish(pubsub, topic, envelope, { metadata: partitionKey, cloudevent.id/type })`', lineOf(BUS, /pubsub\.publish\(/)],
  ['Transport routing', '`PUBSUB` map: kafka → `pubsub.durable`, redis → `pubsub.immediate`; per-event transport from the catalog (`transportsFor`)', lineOf(BUS, /const PUBSUB/)],
  ['Dapr SDK server', '`new DaprServer({ serverPort: DAPR_APP_PORT })` — the endpoint the sidecar pushes events to', lineOf(BUS, /new DaprServer\(/)],
  ['Subscription — topic', '`server.pubsub.subscribeWithOptions(pubsub, topic, { callback, deadLetterTopic })`', lineOf(BUS, /subscribeWithOptions\(/, 0)],
  ['Subscription — dead-letter topic', '`subscribeWithOptions(pubsub, dlq.<topic>, { callback })` → persists a `DeadLetterEvent`', lineOf(BUS, /subscribeWithOptions\(/, 1)],
  ['Ack contract (callback)', '`onTransportMessage` → `SUCCESS` / `RETRY` / `DROP` (poison → `dlq.<topic>`)', lineOf(BUS, /private async onTransportMessage/)],
  ['Dead-letter handler', '`onDeadLetter` → `deadLetterEvent.upsert` + `multihub_dead_letter_events_total`', lineOf(BUS, /private async onDeadLetter/)],
  ['Consumer idempotency', '`InboxService.process(consumer, eventId, …)` — one Inbox record per (event, consumer)', lineOf('backend/src/common/inbox/inbox.service.ts', /async process\(/)],
  ['Per-consumer fan-out', '`EventBusService.deliver` runs each consumer inside its own Inbox scope', lineOf(BUS, /async deliver\(/)],
  ['Health endpoint', '`GET /api/health/events` — sidecar, SDK server, subscriptions, outbox backlog (503 = events not flowing)', lineOf('backend/src/common/events/event-health.controller.ts', /@Get\('events'\)/)],
  ['Kafka component', 'Dapr `pubsub.durable` (brokers, consumerGroup, `initialOffset: oldest`)', lineOf('infra/dapr/components/pubsub.durable.yaml', /name: pubsub\.durable/)],
  ['Redis Streams component', 'Dapr `pubsub.immediate` (consumerID = consumer group, processingTimeout, redeliverInterval)', lineOf('infra/dapr/components/pubsub.immediate.yaml', /name: pubsub\.immediate/)],
  ['Resiliency policy', 'inbound exponential retry (6×, ≤30s) before dead-lettering; short outbound retry (the Outbox is the real retry)', lineOf('infra/dapr/components/resiliency.yaml', /kind: Resiliency/)],
  ['Dapr sidecar container', '`backend-dapr` (`daprio/daprd`, shares the backend network namespace, `-app-port` = SDK server)', lineOf('docker-compose.yml', /^ {2}backend-dapr:/)],
  ['Kafka broker container', '`kafka` (KRaft single node)', lineOf('docker-compose.yml', /^ {2}kafka:/)],
  ['Redis container', '`redis` (Streams + BullMQ)', lineOf('docker-compose.yml', /^ {2}redis:/)],
  ['Test: Dapr adapter (mocked SDK)', 'publish metadata, subscriptions, ack contract, DLQ — runs in `backend-unit`', lineOf('backend/test/unit/events/event-bus-dapr.spec.ts', /^describe\('publish/)],
  ['Test: real brokers', 'Dapr SDK → sidecar → Kafka + Redis Streams (retry + dead-letter) — `./scripts/test.sh events`', lineOf('backend/test/dapr/dapr-kafka-redis.spec.ts', /^describe\(/)],
  ['Test stack', '`kafka-test` + `redis-test` + `daprd-test` + `backend-dapr-e2e`', lineOf('docker-compose.test.yml', /^ {2}daprd-test:/)],
];
const producedSet = new Set(pubs.map((x) => x.topic));
const consumedSet = new Set(subs.map((x) => x.topic));
const reservedRows = EVENT_CATALOG.filter((e) => !producedSet.has(e.name)).map((e) => `| \`${e.name}\` | ${e.transports.map((t) => (t === 'kafka' ? 'Kafka' : 'Redis Streams')).join(' + ')} | ${consumedSet.has(e.name) ? 'yes' : 'no'} |`);
const wiringRows = wiring.map(([what, detail, where]) => `| ${what} | ${detail} | ${where} |`);

const subRows = subs.map((x) => `| \`${x.topic}\` | \`${x.consumer}\` | \`${x.cls}\` | ${loc(x.where)} |`);
const pubRows = pubs.map((x) => `| \`${x.topic}\` | \`${x.module}\` | \`${x.cls}\` | ${loc(x.where)} |`);

// per-topic routing map: producer(s) → topic → consumer(s)
const topicsAll = [...new Set([...EVENT_CATALOG.map((e) => e.name), ...pubs.map((p) => p.topic), ...subs.map((x) => x.topic)])].sort();
const routeRows = topicsAll.map((t) => {
  const def = EVENT_CATALOG.find((e) => e.name === t);
  const ps = pubs.filter((p) => p.topic === t);
  const cs = subs.filter((x) => x.topic === t);
  const transport = def ? def.transports.map((x) => (x === 'kafka' ? 'Kafka' : 'Redis Streams')).join(' + ') : '? (not in catalog)';
  const producer = ps.length ? ps.map((p) => `\`${p.module}\` — ${loc(p.where)}`).join('<br>') : '— (not produced in code)';
  const consumer = cs.length ? cs.map((c) => `\`${c.consumer}\` — ${loc(c.where)}`).join('<br>') : '— (no consumer yet)';
  return `| \`${t}\` | ${transport} | ${producer} | ${consumer} |`;
});

// in-app consumer groups (Inbox scopes): one row per scope with every topic it subscribes to
const scopes = [...new Set(subs.map((x) => x.consumer))].sort();
const scopeRows = scopes.map((sc) => {
  const mine = subs.filter((x) => x.consumer === sc);
  return `| \`${sc}\` | \`${mine[0].cls}\` | ${loc(mine[0].where.replace(/:\d+$/, ''))} | ${mine.map((x) => `\`${x.topic}\``).join(', ')} |`;
});

const rows = EVENT_CATALOG.map((e) => {
  const schema = Object.entries(e.schema).map(([k, v]) => `\`${k}\`${v.endsWith('?') ? '?' : ''}:${v[0] === 's' ? 'string' : v[0] === 'n' ? 'number' : 'bool'}`).join(', ');
  return `| \`${e.name}\` | v${e.version} | ${e.owner} | ${e.transports.map((t) => (t === 'kafka' ? 'Kafka (`pubsub.durable`)' : 'Redis Streams (`pubsub.immediate`)')).join(' + ')} | ${e.consumers.length ? e.consumers.map((c) => `\`${c}\``).join(', ') : '— (none yet)'} | ${schema} | \`${dlqTopicFor(e.name)}\` |`;
});

const md = `# Event catalog (generated — do not edit)

Source of truth: \`backend/src/shared/events/event-catalog.ts\`. Regenerate with \`npm run docs:events\` (from \`backend/\`).
Paths are relative to \`backend/\`.

## 1. Event catalog

| Event / topic | Ver | Owner | Transport | Consumers (Inbox scope) | Payload | Dead-letter topic |
| --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

## 2. Routing map — where each event is produced and where it is consumed

One row per topic. **Producer** = the module + the line that writes the outbox row (inside the business transaction); the
outbox relay then publishes it. **Consumer** = the Inbox scope + the line of its \`bus.subscribe(...)\` call.

| Topic | Transport | Producer — written at | Consumer (Inbox scope) — registered at |
| --- | --- | --- | --- |
${routeRows.join('\n')}

## 3. Who produces? (generated from the source)

Every row is one \`outboxEvent.create(...)\` call (or one call of a helper that wraps it). Nothing is published directly: producers only write
to the Outbox in the same DB transaction as the business change; \`src/common/outbox/outbox-relay.service.ts\` publishes the rows via \`EventBusService.publish\`.

| Topic | Producer module | Producer class | Written at |
| --- | --- | --- | --- |
${pubRows.join('\n')}

## 4. Who listens? (generated from the source)

Every row is one \`bus.subscribe(...)\` call. The **consumer** column is the Inbox scope (its idempotency + retry unit); the file is where the handler lives.

| Topic | Consumer (Inbox scope) | Consumer class | Registered at |
| --- | --- | --- | --- |
${subRows.join('\n')}

## 5. Consumer groups

There are **two layers** of consumer group. They are different things:

### 5a. Transport-level groups (what the broker sees)

All modules share one Dapr app-id, so the whole backend is **one** consumer of each broker. Read from \`infra/dapr/components/*.yaml\` and \`docker-compose.yml\`.

| Transport | Dapr component | Consumer group | Where it is configured |
| --- | --- | --- | --- |
| Kafka | \`pubsub.durable\` | \`${kafkaGroup}\` | \`infra/dapr/components/pubsub.durable.yaml\` (\`consumerGroup\`) |
| Redis Streams | \`pubsub.immediate\` | group = Dapr app-id \`${appId}\`; consumer name \`${redisConsumerId}\` | \`docker-compose.yml\` (\`-app-id\`) + \`infra/dapr/components/pubsub.immediate.yaml\` (\`consumerID\`) |

The subscriptions themselves are registered at start-up in \`src/common/events/event-bus.service.ts\` (\`onApplicationBootstrap\` → \`subscribeWithOptions\`), one per topic + one for \`dlq.<topic>\`.
Inspect them live: Kafka UI → *Consumers* (\`http://localhost:8090\`), RedisInsight → Streams → consumer groups (\`http://localhost:5540\`).

### 5b. In-app groups = Inbox scopes (what the code sees)

Inside the single broker-level consumer, each scope below is an independent consumer: its own idempotency record (\`InboxEvent\`, unique on \`eventId + consumer\`) and its own retry.
A redelivered event re-runs only the scopes that have not succeeded yet.

| Inbox scope (consumer group) | Class | File | Topics it consumes |
| --- | --- | --- | --- |
${scopeRows.join('\n')}

Kafka events are partitioned by aggregate id (per-aggregate ordering). Redis Streams events carry no ordering guarantee.

## 6. Transport (Dapr SDK) and infrastructure locations

Everything between "a service wrote an event" and "a consumer handled it", with where each piece lives. Paths are relative to the repository root.

| Step / piece | What it does | Location |
| --- | --- | --- |
${wiringRows.join('\n')}

## 7. Reserved events (declared in the catalog, no producer yet)

These names are part of the contract but nothing writes them to the Outbox today. \`test/unit/events/architecture.spec.ts\` allow-lists exactly these, so a **new** catalog event without a producer fails the build, and an event listed here that gains a producer must be removed from the allow-list.

| Event | Transport | Has a consumer? |
| --- | --- | --- |
${reservedRows.join('\n') || '| _none_ | | |'}

### End-to-end path

\`\`\`text
producer (§3)  →  outboxEvent.create  (same DB transaction as the business change)
              →  OutboxRelayService.claim → EventBusService.publish
              →  DaprClient.pubsub.publish ─► Dapr sidecar ─► Kafka (pubsub.durable)  |  Redis Streams (pubsub.immediate)
              ─► sidecar ─► DaprServer subscription callback (onTransportMessage)
              →  InboxService.process(consumer, eventId)  →  consumer handler (§4)
                   SUCCESS = ack · RETRY = redeliver (Dapr resiliency) · DROP / retries exhausted → dlq.<topic> → DeadLetterEvent
\`\`\`
`;
const out = path.resolve(__dirname, '../../docs/EVENT_CATALOG.md');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, md);
console.log(`wrote ${out} (${EVENT_CATALOG.length} events)`);

// ── keep a copy of the routing map + wiring table inside the hand-written EVENT_ARCHITECTURE.md ──
// Only the text between the markers is generated; everything else in that file is hand-written and untouched.
const archPath = path.resolve(__dirname, '../../docs/EVENT_ARCHITECTURE.md');
const BEGIN = '<!-- BEGIN:GENERATED-EVENT-LOCATIONS (npm run docs:events) -->';
const END = '<!-- END:GENERATED-EVENT-LOCATIONS -->';
const block = `${BEGIN}
## Where events are produced and consumed (generated)

Regenerated by \`npm run docs:events\` from the source — do not edit between the markers. Full per-event detail: [EVENT_CATALOG.md](EVENT_CATALOG.md).

| Topic | Transport | Producer — written at | Consumer (Inbox scope) — registered at |
| --- | --- | --- | --- |
${routeRows.join('\n')}

### Dapr SDK, Kafka and Redis — where each piece lives

| Step / piece | What it does | Location |
| --- | --- | --- |
${wiringRows.join('\n')}
${END}
`;
if (fs.existsSync(archPath)) {
  let doc = fs.readFileSync(archPath, 'utf8');
  const a = doc.indexOf(BEGIN);
  const b = doc.indexOf(END);
  doc = a >= 0 && b > a ? doc.slice(0, a) + block.trimEnd() + doc.slice(b + END.length) : doc.trimEnd() + '\n\n' + block;
  fs.writeFileSync(archPath, doc);
  console.log(`updated ${archPath}`);
}
