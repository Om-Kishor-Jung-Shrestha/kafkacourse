import { ConflictException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { ReviewService } from '../../../src/modules/review/review.service';
import { createReviewFakePrisma, ReviewFakeData } from '../../helpers/fake-review-prisma';

const PAID = { id: 'paid', status: 'PUBLISHED', priceCents: 4900 };
const FREE = { id: 'free', status: 'PUBLISHED', priceCents: 0 };
const DRAFT = { id: 'draft', status: 'DRAFT', priceCents: 0 };

const world = (over: ReviewFakeData = {}, opts: { yieldBeforeRead?: boolean } = {}) => {
  const prisma = createReviewFakePrisma(
    {
      courses: [PAID, FREE, DRAFT],
      users: [
        { id: 'ann', firstName: 'Ann', lastName: 'A', email: 'ann@private.test', avatarUrl: null },
        { id: 'bob', firstName: 'Bob', lastName: 'B', email: 'bob@private.test', avatarUrl: null },
      ],
      enrollments: [
        { userId: 'ann', courseId: 'paid', status: 'ACTIVE' },
        { userId: 'ann', courseId: 'free', status: 'ACTIVE' },
        { userId: 'bob', courseId: 'paid', status: 'ACTIVE' },
      ],
      payments: [
        { userId: 'ann', courseId: 'paid', status: 'COMPLETED' },
        { userId: 'bob', courseId: 'paid', status: 'PENDING' }, // enrolled row exists but the payment never captured
      ],
      ...over,
    },
    opts,
  );
  return { prisma, service: new ReviewService(prisma) };
};

describe('ReviewService — eligibility is decided from trusted server state', () => {
  it('a learner with an active enrollment AND a completed payment may review a paid course', async () => {
    const { service } = world();
    expect(await service.eligibility('ann', 'paid')).toEqual({ eligible: true, reason: 'ELIGIBLE' });
  });

  it('a paid course needs a COMPLETED payment — an enrollment row alone (payment still pending) is not enough', async () => {
    const { service } = world();
    expect(await service.eligibility('bob', 'paid')).toEqual({ eligible: false, reason: 'PURCHASE_REQUIRED' });
  });

  it('documented rule: a valid enrollment in a FREE course grants review eligibility (no payment exists)', async () => {
    const { service } = world();
    expect(await service.eligibility('ann', 'free')).toEqual({ eligible: true, reason: 'ELIGIBLE' });
  });

  it('someone who merely viewed / carted / wishlisted a course (no enrollment) is not eligible', async () => {
    const { service } = world();
    expect(await service.eligibility('bob', 'free')).toEqual({ eligible: false, reason: 'NOT_ENROLLED' });
  });

  it.each(['REFUNDED', 'DROPPED'])('a %s enrollment does not grant eligibility', async (status) => {
    const { service } = world({ enrollments: [{ userId: 'ann', courseId: 'free', status }] });
    expect(await service.eligibility('ann', 'free')).toEqual({ eligible: false, reason: 'ENROLLMENT_INACTIVE' });
  });

  it('a COMPLETED enrollment is eligible', async () => {
    const { service } = world({ enrollments: [{ userId: 'ann', courseId: 'free', status: 'COMPLETED' }] });
    expect((await service.eligibility('ann', 'free')).eligible).toBe(true);
  });

  it('unpublished or unknown courses cannot be reviewed', async () => {
    const { service } = world({ enrollments: [{ userId: 'ann', courseId: 'draft', status: 'ACTIVE' }] });
    expect((await service.eligibility('ann', 'draft')).reason).toBe('COURSE_UNAVAILABLE');
    expect((await service.eligibility('ann', 'nope')).reason).toBe('COURSE_UNAVAILABLE');
  });

  it('after reviewing, the learner is reported as ALREADY_REVIEWED', async () => {
    const { service } = world();
    await service.create('ann', 'paid', 5, 'Great');
    expect(await service.eligibility('ann', 'paid')).toEqual({ eligible: false, reason: 'ALREADY_REVIEWED' });
  });
});

describe('ReviewService.create', () => {
  it('stores the review, emits review.created in the same transaction and returns only public fields', async () => {
    const { service, prisma } = world();
    const created: any = await service.create('ann', 'paid', 4, 'Solid');
    expect(created).toMatchObject({ rating: 4, comment: 'Solid', user: { firstName: 'Ann', lastName: 'A' } });
    expect(created).not.toHaveProperty('userId');
    expect(JSON.stringify(created)).not.toContain('ann@private.test');
    expect(prisma.db.outboxEvent).toEqual([expect.objectContaining({ topic: 'review.created', payload: { reviewId: created.id, courseId: 'paid', rating: 4 } })]);
  });

  it('an ineligible caller gets 403 even when calling the API directly (no review is written)', async () => {
    const { service, prisma } = world();
    await expect(service.create('bob', 'paid', 5)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create('bob', 'free', 5)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.db.review).toHaveLength(0);
    expect(prisma.db.outboxEvent).toHaveLength(0);
  });

  it('404 for an unpublished course', async () => {
    const { service } = world({ enrollments: [{ userId: 'ann', courseId: 'draft', status: 'ACTIVE' }] });
    await expect(service.create('ann', 'draft', 5)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a second review of the same course is a 409', async () => {
    const { service } = world();
    await service.create('ann', 'paid', 5);
    await expect(service.create('ann', 'paid', 1)).rejects.toBeInstanceOf(ConflictException);
  });

  it('CONCURRENT duplicate creation: both requests pass the pre-check, the unique index lets exactly one win', async () => {
    const { service, prisma } = world({}, { yieldBeforeRead: true });
    const results = await Promise.allSettled([service.create('ann', 'paid', 5, 'a'), service.create('ann', 'paid', 2, 'b')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);
    expect(prisma.db.review).toHaveLength(1);
    expect(prisma.db.outboxEvent).toHaveLength(1); // the loser failed on its insert, before any outbox row
  });

  it('non-unique database failures are not disguised as a duplicate', async () => {
    const { service, prisma } = world();
    prisma.review.create = async () => { throw new Error('connection reset'); };
    await expect(service.create('ann', 'paid', 5)).rejects.toThrow('connection reset');
  });
});

describe('ReviewService.update / remove — ownership', () => {
  it('the author can edit rating and comment; an event is emitted', async () => {
    const { service, prisma } = world();
    const r: any = await service.create('ann', 'paid', 5, 'Good');
    const updated: any = await service.update('ann', r.id, { rating: 3, comment: 'Meh' });
    expect(updated).toMatchObject({ rating: 3, comment: 'Meh' });
    expect(prisma.db.outboxEvent.map((e: any) => e.topic)).toEqual(['review.created', 'review.updated']);
  });

  it('an empty comment clears the written part but keeps the stars', async () => {
    const { service } = world();
    const r: any = await service.create('ann', 'paid', 5, 'Good');
    expect(await service.update('ann', r.id, { comment: '' })).toMatchObject({ rating: 5, comment: null });
  });

  it("another learner cannot edit or delete someone else's review (403) and the review is untouched", async () => {
    const { service, prisma } = world({ enrollments: [{ userId: 'ann', courseId: 'paid', status: 'ACTIVE' }, { userId: 'bob', courseId: 'paid', status: 'ACTIVE' }], payments: [{ userId: 'ann', courseId: 'paid', status: 'COMPLETED' }, { userId: 'bob', courseId: 'paid', status: 'COMPLETED' }] });
    const r: any = await service.create('ann', 'paid', 5, 'Good');
    await expect(service.update('bob', r.id, { rating: 1 })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove('bob', r.id)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.db.review[0]).toMatchObject({ rating: 5, comment: 'Good' });
  });

  it('unknown review → 404; empty patch → 400', async () => {
    const { service } = world();
    await expect(service.update('ann', 'missing', { rating: 2 })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove('ann', 'missing')).rejects.toBeInstanceOf(NotFoundException);
    const r: any = await service.create('ann', 'paid', 5);
    await expect(service.update('ann', r.id, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('the author can delete; the learner may then review again', async () => {
    const { service, prisma } = world();
    const r: any = await service.create('ann', 'paid', 5);
    expect(await service.remove('ann', r.id)).toEqual({ deleted: true });
    expect(prisma.db.review).toHaveLength(0);
    expect(prisma.db.outboxEvent.map((e: any) => e.topic)).toEqual(['review.created', 'review.deleted']);
    expect((await service.eligibility('ann', 'paid')).eligible).toBe(true);
  });
});

describe('ReviewService — aggregates and listing', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, userId: i % 2 ? 'bob' : 'ann', courseId: 'paid', rating: (i % 5) + 1, comment: `c${i}`, createdAt: new Date(2026, 0, i + 1) }));

  it('summary is empty for an unreviewed course', async () => {
    const { service } = world();
    expect(await service.summary('paid')).toEqual({ average: 0, count: 0, distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } });
  });

  it('average and count follow create → edit → delete', async () => {
    const { service } = world({ enrollments: [{ userId: 'ann', courseId: 'paid', status: 'ACTIVE' }, { userId: 'bob', courseId: 'paid', status: 'ACTIVE' }], payments: [{ userId: 'ann', courseId: 'paid', status: 'COMPLETED' }, { userId: 'bob', courseId: 'paid', status: 'COMPLETED' }] });
    const a: any = await service.create('ann', 'paid', 5);
    expect(await service.summary('paid')).toMatchObject({ average: 5, count: 1 });
    const b: any = await service.create('bob', 'paid', 2);
    expect(await service.summary('paid')).toMatchObject({ average: 3.5, count: 2, distribution: { '2': 1, '5': 1 } });
    await service.update('bob', b.id, { rating: 4 });
    expect(await service.summary('paid')).toMatchObject({ average: 4.5, count: 2 });
    await service.remove('ann', a.id);
    expect(await service.summary('paid')).toMatchObject({ average: 4, count: 1 });
  });

  it('paginates: page size, total, totalPages and no overlap between pages', async () => {
    const { service } = world({ reviews: many(25) });
    const p1 = await service.list('paid', { page: 1, pageSize: 10 });
    const p3 = await service.list('paid', { page: 3, pageSize: 10 });
    expect(p1).toMatchObject({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
    expect(p1.items).toHaveLength(10);
    expect(p3.items).toHaveLength(5);
    const ids = new Set([...p1.items, ...(await service.list('paid', { page: 2, pageSize: 10 })).items, ...p3.items].map((r: any) => r.id));
    expect(ids.size).toBe(25);
  });

  it.each([
    ['newest', (a: any, b: any) => a.createdAt >= b.createdAt],
    ['oldest', (a: any, b: any) => a.createdAt <= b.createdAt],
    ['highest', (a: any, b: any) => a.rating >= b.rating],
    ['lowest', (a: any, b: any) => a.rating <= b.rating],
  ] as const)('sorts by %s', async (sort, inOrder) => {
    const { service } = world({ reviews: many(12) });
    const { items } = await service.list('paid', { sort, pageSize: 50 });
    for (let i = 1; i < items.length; i++) expect(inOrder(items[i - 1], items[i])).toBe(true);
  });

  it('clamps absurd paging input', async () => {
    const { service } = world({ reviews: many(3) });
    expect(await service.list('paid', { page: -4, pageSize: 9999 })).toMatchObject({ page: 1, pageSize: 50 });
  });

  it('public items never expose the reviewer id or e-mail', async () => {
    const { service } = world({ reviews: many(4) });
    const res = await service.list('paid');
    const text = JSON.stringify(res);
    expect(text).not.toMatch(/userId|private\.test|"email"/);
    expect(res.items[0]).toEqual(expect.objectContaining({ rating: expect.any(Number), user: expect.objectContaining({ firstName: expect.any(String) }) }));
  });

  it('listing an unpublished course is a 404', async () => {
    const { service } = world();
    await expect(service.list('draft')).rejects.toBeInstanceOf(NotFoundException);
  });
});
