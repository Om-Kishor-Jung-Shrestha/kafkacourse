/** Minimal in-memory Prisma stand-in: just the calls the event/outbox/inbox/jobs code uses. */
type Row = Record<string, any>;

const UNIQUES: Record<string, string[][]> = {
  user: [['googleId']],
  inboxEvent: [['eventId', 'consumer']],
  deadLetterEvent: [['eventId', 'topic', 'source']],
};

function flatten(where: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(where ?? {})) {
    if (/_/.test(k) && v && typeof v === 'object' && !('lt' in v) && !('in' in v) && !('gte' in v)) Object.assign(out, v);
    else out[k] = v;
  }
  return out;
}

export function matches(row: Row, whereIn: Row = {}): boolean {
  const where = flatten(whereIn);
  return Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return (v as Row[]).some((w) => matches(row, w));
    const val = row[k];
    if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) {
      if ('lt' in v) return val != null && val < v.lt;
      if ('lte' in v) return val != null && val <= v.lte;
      if ('in' in v) return v.in.includes(val);
      if ('not' in v) return val !== v.not;
      return false;
    }
    return v === null ? val == null : val === v;
  });
}

// Schema defaults the fake must mirror (Prisma applies these in the real database).
const DEFAULTS: Record<string, Row> = { fileAsset: { status: 'ACTIVE', isPublic: false } };

function table(name: string, db: Record<string, Row[]>) {
  let seq = 0;
  const rows = (db[name] = db[name] ?? []);
  const uniqueConflict = (data: Row) => (UNIQUES[name] ?? []).some((keys) => rows.some((r) => keys.every((k) => r[k] === data[k])));
  const apply = (row: Row, data: Row) => {
    for (const [k, v] of Object.entries(data)) row[k] = v && typeof v === 'object' && 'increment' in v ? (row[k] ?? 0) + v.increment : v;
    row.updatedAt = new Date();
  };
  return {
    create: async ({ data }: any) => {
      if (uniqueConflict(data)) throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      const row = { id: data.id ?? `${name}-${++seq}`, createdAt: new Date(), updatedAt: new Date(), timestamp: new Date(), retryCount: 0, published: false, deliveredTransports: [], ...(DEFAULTS[name] ?? {}), ...data };
      rows.push(row);
      return { ...row };
    },
    findUnique: async ({ where }: any) => { const r = rows.find((x) => matches(x, where)); return r ? { ...r } : null; },
    findUniqueOrThrow: async ({ where }: any) => { const r = rows.find((x) => matches(x, where)); if (!r) throw new Error(`${name}: not found`); return { ...r }; },
    findFirst: async ({ where, orderBy }: any = {}) => {
      const list = rows.filter((x) => matches(x, where));
      if (orderBy?.timestamp === 'asc') list.sort((a, b) => a.timestamp - b.timestamp);
      return list[0] ? { ...list[0] } : null;
    },
    findMany: async ({ where }: any = {}) => rows.filter((x) => matches(x, where)).map((r) => ({ ...r })),
    count: async ({ where }: any = {}) => rows.filter((x) => matches(x, where)).length,
    update: async ({ where, data }: any) => {
      const r = rows.find((x) => matches(x, where));
      if (!r) throw new Error(`${name}: record to update not found`);
      apply(r, data);
      return { ...r };
    },
    updateMany: async ({ where, data }: any) => {
      const hit = rows.filter((x) => matches(x, where));
      hit.forEach((r) => apply(r, data));
      return { count: hit.length };
    },
    upsert: async ({ where, update, create }: any) => {
      const r = rows.find((x) => matches(x, where));
      if (r) { apply(r, update); return { ...r }; }
      const row = { id: create.id ?? `${name}-${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...create };
      rows.push(row);
      return { ...row };
    },
    deleteMany: async ({ where }: any = {}) => {
      const keep = rows.filter((x) => !matches(x, where));
      const count = rows.length - keep.length;
      rows.splice(0, rows.length, ...keep);
      return { count };
    },
  };
}

export function createFakePrisma() {
  const db: Record<string, Row[]> = {};
  const t: Record<string, ReturnType<typeof table>> = {};
  const get = (n: string) => (t[n] ??= table(n, db));
  const prisma: any = new Proxy(
    {
      db,
      $transaction: async (arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg)),
      // emulates the relay's `UPDATE … FOR UPDATE SKIP LOCKED … RETURNING` lease query
      $queryRaw: async (_strings: TemplateStringsArray, ...values: any[]) => {
        const limit = values[1] as number;
        const leaseMs = (values[0] as number) * 1000;
        const now = Date.now();
        const due = (db.outboxEvent ?? [])
          .filter((r) => !r.published && !r.deadLetteredAt && (!r.nextAttemptAt || r.nextAttemptAt.getTime() <= now) && (!r.lockedUntil || r.lockedUntil.getTime() < now))
          .sort((a, b) => a.timestamp - b.timestamp)
          .slice(0, limit);
        due.forEach((r) => (r.lockedUntil = new Date(now + leaseMs)));
        return due.map((r) => ({ ...r }));
      },
    } as any,
    { get: (target, prop: string) => (prop in target ? (target as any)[prop] : get(prop)) },
  );
  return prisma;
}

export const stubLogger: any = { log() {}, warn() {}, error() {}, debug() {}, verbose() {} };
