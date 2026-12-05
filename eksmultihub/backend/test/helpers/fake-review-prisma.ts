/**
 * In-memory stand-in for the exact Prisma calls ReviewService makes — including the two behaviours the tests are about:
 * the UNIQUE (userId, courseId) index on Review (throws Prisma's P2002) and database-side aggregation (aggregate / groupBy).
 * `yieldBeforeRead` makes every lookup yield to the event loop first, so two "concurrent" requests both pass the service's
 * friendly pre-check and only the unique index can stop the second one — exactly the production race.
 */
type Row = Record<string, any>;

export interface ReviewFakeData {
  courses?: Row[];
  enrollments?: Row[];
  payments?: Row[];
  reviews?: Row[];
  users?: Row[];
}

export function createReviewFakePrisma(seed: ReviewFakeData = {}, opts: { yieldBeforeRead?: boolean } = {}) {
  const db: { course: Row[]; enrollment: Row[]; payment: Row[]; review: Row[]; user: Row[]; outboxEvent: Row[] } = {
    course: [...(seed.courses ?? [])],
    enrollment: [...(seed.enrollments ?? [])],
    payment: [...(seed.payments ?? [])],
    review: (seed.reviews ?? []).map((r): Row => ({ createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'), ...r })),
    user: [...(seed.users ?? [])],
    outboxEvent: [] as Row[],
  };
  let seq = 0;
  const tick = () => (opts.yieldBeforeRead ? new Promise<void>((r) => setImmediate(r)) : Promise.resolve());
  const pick = (row: Row | undefined, select?: Row) => {
    if (!row) return null;
    if (!select) return { ...row };
    const out: Row = {};
    for (const [k, v] of Object.entries(select)) {
      if (!v) continue;
      if (k === 'user' && typeof v === 'object') {
        const u = db.user.find((x) => x.id === row.userId) ?? {};
        out.user = Object.fromEntries(Object.keys((v as Row).select).map((f) => [f, u[f] ?? null]));
      } else out[k] = row[k];
    }
    return out;
  };
  const matches = (r: Row, where: Row = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (k === 'userId_courseId') return r.userId === (v as Row).userId && r.courseId === (v as Row).courseId;
      return r[k] === v;
    });

  const orderRows = (rows: Row[], orderBy: Row[] = []) =>
    [...rows].sort((a, b) => {
      for (const o of orderBy) {
        const [key, dir] = Object.entries(o)[0] as [string, 'asc' | 'desc'];
        const x = a[key] instanceof Date ? a[key].getTime() : a[key];
        const y = b[key] instanceof Date ? b[key].getTime() : b[key];
        if (x !== y) return (x < y ? -1 : 1) * (dir === 'asc' ? 1 : -1);
      }
      return 0;
    });

  const review = {
    findUnique: async ({ where, select }: any) => { await tick(); return pick(db.review.find((r) => matches(r, where)), select); },
    findMany: async ({ where, orderBy, skip = 0, take = 1000, select }: any) => orderRows(db.review.filter((r) => matches(r, where)), orderBy).slice(skip, skip + take).map((r) => pick(r, select)),
    count: async ({ where }: any) => db.review.filter((r) => matches(r, where)).length,
    create: async ({ data, select }: any) => {
      if (db.review.some((r) => r.userId === data.userId && r.courseId === data.courseId)) throw Object.assign(new Error('Unique constraint failed on (userId, courseId)'), { code: 'P2002' });
      const row = { id: `review-${++seq}`, createdAt: new Date(Date.now() + seq), updatedAt: new Date(), comment: null, ...data };
      db.review.push(row);
      return pick(row, select);
    },
    update: async ({ where, data, select }: any) => {
      const row = db.review.find((r) => matches(r, where));
      if (!row) throw new Error('Record to update not found');
      Object.assign(row, data, { updatedAt: new Date() });
      return pick(row, select);
    },
    delete: async ({ where }: any) => {
      const i = db.review.findIndex((r) => matches(r, where));
      if (i < 0) throw new Error('Record to delete does not exist');
      return db.review.splice(i, 1)[0];
    },
    aggregate: async ({ where }: any) => {
      const rows = db.review.filter((r) => matches(r, where));
      return { _avg: { rating: rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : null }, _count: { _all: rows.length } };
    },
    groupBy: async ({ where }: any) => {
      const by = new Map<number, number>();
      db.review.filter((r) => matches(r, where)).forEach((r) => by.set(r.rating, (by.get(r.rating) ?? 0) + 1));
      return [...by].map(([rating, n]) => ({ rating, _count: { _all: n } }));
    },
  };

  const prisma: any = {
    db,
    review,
    course: { findUnique: async ({ where }: any) => { await tick(); return db.course.find((c) => c.id === where.id) ?? null; } },
    enrollment: { findUnique: async ({ where }: any) => { await tick(); return db.enrollment.find((e) => matches(e, where)) ?? null; } },
    payment: { findFirst: async ({ where }: any) => { await tick(); return db.payment.find((p) => matches(p, where)) ?? null; } },
    outboxEvent: { create: async ({ data }: any) => { db.outboxEvent.push(data); return data; } },
    // The service writes the review first and the outbox row second, so a failed review insert (unique violation) never leaves an outbox row.
    $transaction: async (fn: any) => fn(prisma),
  };
  return prisma;
}
