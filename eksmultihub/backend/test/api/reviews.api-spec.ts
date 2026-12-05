import { ConflictException, ForbiddenException, INestApplication, NotFoundException } from '@nestjs/common';
import request from 'supertest';
import { ReviewController } from '../../src/modules/review/review.controller';
import { ReviewService } from '../../src/modules/review/review.service';
import { createApiApp } from './helpers/create-api-app';

describe('Reviews API', () => {
  let app: INestApplication;
  let tokenFor: (role?: string, id?: string) => string;
  const svc = { list: jest.fn(), mine: jest.fn(), eligibility: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() };
  const auth = () => ({ Authorization: `Bearer ${tokenFor('STUDENT', 'learner-1')}` });

  beforeAll(async () => { ({ app, tokenFor } = await createApiApp(ReviewController, [[ReviewService, svc]])); });
  afterAll(async () => app.close());
  beforeEach(() => Object.values(svc).forEach((f) => f.mockReset()));

  describe('GET /courses/:id/reviews (public)', () => {
    it('needs no token and forwards validated paging / sort', async () => {
      svc.list.mockResolvedValue({ items: [], page: 2, pageSize: 5, total: 0, totalPages: 1, summary: {} });
      await request(app.getHttpServer()).get('/api/courses/c1/reviews?page=2&pageSize=5&sort=highest').expect(200);
      expect(svc.list).toHaveBeenCalledWith('c1', expect.objectContaining({ page: 2, pageSize: 5, sort: 'highest' }));
    });

    it.each(['page=0', 'pageSize=500', 'sort=random', 'page=abc', 'evil=1'])('400 for invalid query %s', async (q) => {
      await request(app.getHttpServer()).get(`/api/courses/c1/reviews?${q}`).expect(400);
      expect(svc.list).not.toHaveBeenCalled();
    });

    it('404 for an unpublished course (from the service)', async () => {
      svc.list.mockRejectedValue(new NotFoundException('Course not found'));
      await request(app.getHttpServer()).get('/api/courses/draft/reviews').expect(404);
    });
  });

  describe('authentication on every private route', () => {
    it.each([
      ['get', '/api/courses/c1/reviews/mine'],
      ['get', '/api/courses/c1/reviews/eligibility'],
      ['post', '/api/reviews'],
      ['patch', '/api/reviews/r1'],
      ['delete', '/api/reviews/r1'],
    ] as const)('401 for %s %s without a token', async (method, url) => {
      await (request(app.getHttpServer()) as any)[method](url).send({}).expect(401);
      Object.values(svc).forEach((f) => expect(f).not.toHaveBeenCalled());
    });
  });

  describe('POST /reviews', () => {
    it('creates through the service using the AUTHENTICATED user id', async () => {
      svc.create.mockResolvedValue({ id: 'r1', rating: 5, comment: 'Great' });
      await request(app.getHttpServer()).post('/api/reviews').set(auth()).send({ courseId: 'c1', rating: 5, comment: '  Great  ' }).expect(201);
      expect(svc.create).toHaveBeenCalledWith('learner-1', 'c1', 5, 'Great');
    });

    it.each([
      ['rating 0', { courseId: 'c1', rating: 0 }],
      ['rating 6', { courseId: 'c1', rating: 6 }],
      ['rating 3.5', { courseId: 'c1', rating: 3.5 }],
      ['non-numeric rating', { courseId: 'c1', rating: 'five' }],
      ['missing rating', { courseId: 'c1' }],
      ['missing course', { rating: 4 }],
      ['comment over 1000 chars', { courseId: 'c1', rating: 4, comment: 'x'.repeat(1001) }],
      ['a client-supplied userId / isPurchased flag', { courseId: 'c1', rating: 4, userId: 'victim', isPurchased: true }],
    ])('400 for %s, and nothing reaches the service', async (_n, body) => {
      await request(app.getHttpServer()).post('/api/reviews').set(auth()).send(body as any).expect(400);
      expect(svc.create).not.toHaveBeenCalled();
    });

    it('accepts a comment of exactly 1000 characters and the boundary ratings 1 and 5', async () => {
      svc.create.mockResolvedValue({});
      await request(app.getHttpServer()).post('/api/reviews').set(auth()).send({ courseId: 'c1', rating: 1, comment: 'x'.repeat(1000) }).expect(201);
      await request(app.getHttpServer()).post('/api/reviews').set(auth()).send({ courseId: 'c1', rating: 5 }).expect(201);
    });

    it('a whitespace-only comment is treated as no comment', async () => {
      svc.create.mockResolvedValue({});
      await request(app.getHttpServer()).post('/api/reviews').set(auth()).send({ courseId: 'c1', rating: 5, comment: '    ' }).expect(201);
      expect(svc.create).toHaveBeenCalledWith('learner-1', 'c1', 5, undefined);
    });

    it('propagates 403 (not entitled) and 409 (duplicate)', async () => {
      svc.create.mockRejectedValueOnce(new ForbiddenException('nope'));
      await request(app.getHttpServer()).post('/api/reviews').set(auth()).send({ courseId: 'c1', rating: 5 }).expect(403);
      svc.create.mockRejectedValueOnce(new ConflictException('dup'));
      await request(app.getHttpServer()).post('/api/reviews').set(auth()).send({ courseId: 'c1', rating: 5 }).expect(409);
    });
  });

  describe('PATCH / DELETE /reviews/:id', () => {
    it('forwards the authenticated user so the service can enforce ownership', async () => {
      svc.update.mockResolvedValue({});
      await request(app.getHttpServer()).patch('/api/reviews/r1').set(auth()).send({ rating: 2 }).expect(200);
      expect(svc.update).toHaveBeenCalledWith('learner-1', 'r1', expect.objectContaining({ rating: 2 }));
      svc.remove.mockResolvedValue({ deleted: true });
      await request(app.getHttpServer()).delete('/api/reviews/r1').set(auth()).expect(200);
      expect(svc.remove).toHaveBeenCalledWith('learner-1', 'r1');
    });

    it("403 when the service says the review is someone else's; 400 for an out-of-range rating", async () => {
      svc.update.mockRejectedValue(new ForbiddenException('You can only change your own review'));
      await request(app.getHttpServer()).patch('/api/reviews/r1').set(auth()).send({ rating: 2 }).expect(403);
      await request(app.getHttpServer()).patch('/api/reviews/r1').set(auth()).send({ rating: 9 }).expect(400);
    });
  });

  describe('GET eligibility / mine', () => {
    it('returns the service answer for the caller only', async () => {
      svc.eligibility.mockResolvedValue({ eligible: false, reason: 'NOT_ENROLLED' });
      const res = await request(app.getHttpServer()).get('/api/courses/c1/reviews/eligibility').set(auth()).expect(200);
      expect(res.body).toEqual({ eligible: false, reason: 'NOT_ENROLLED' });
      expect(svc.eligibility).toHaveBeenCalledWith('learner-1', 'c1');
      svc.mine.mockResolvedValue(null);
      expect((await request(app.getHttpServer()).get('/api/courses/c1/reviews/mine').set(auth()).expect(200)).body).toEqual({ review: null });
    });
  });
});
