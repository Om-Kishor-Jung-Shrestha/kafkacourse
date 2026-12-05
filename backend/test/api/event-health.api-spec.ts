import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { EventBusService } from '../../src/common/events/event-bus.service';
import { EventHealthController } from '../../src/common/events/event-health.controller';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { createApiApp } from './helpers/create-api-app';

describe('GET /api/health/events', () => {
  let app: INestApplication;
  const bus = { status: jest.fn(), sidecarHealthy: jest.fn() };
  const prisma = { outboxEvent: { count: jest.fn(), findFirst: jest.fn() } };

  const state = (over: Record<string, unknown> = {}) => ({
    daprEnabled: true, serverListening: true, appPort: 3002, sidecar: '127.0.0.1:3500', topics: ['course.updated'],
    subscriptions: [{ topic: 'course.updated', pubsub: 'pubsub.durable', transport: 'kafka', deadLetterTopic: 'dlq.course.updated' }], ...over,
  });

  beforeAll(async () => {
    ({ app } = await createApiApp(EventHealthController, [[EventBusService, bus as any], [PrismaService, prisma as any]]));
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
    bus.status.mockReturnValue(state());
    bus.sidecarHealthy.mockResolvedValue(true);
    prisma.outboxEvent.count.mockResolvedValue(0);
    prisma.outboxEvent.findFirst.mockResolvedValue(null);
  });

  it('200 ok, public (no token), with dapr / subscription / outbox details', async () => {
    const res = await request(app.getHttpServer()).get('/api/health/events').expect(200);
    expect(res.body).toMatchObject({
      status: 'ok', reasons: [],
      dapr: { enabled: true, sidecar: 'up', sdkServerListening: true, sdkServerPort: 3002 },
      subscriptions: { topics: 1, registrations: 1 },
      outbox: { pending: 0, oldestPendingSeconds: null, deadLettered: 0 },
    });
    expect(res.body.subscriptions.list[0]).toMatchObject({ pubsub: 'pubsub.durable', transport: 'kafka' });
  });

  it('503 when the Dapr sidecar does not answer', async () => {
    bus.sidecarHealthy.mockResolvedValue(false);
    const res = await request(app.getHttpServer()).get('/api/health/events').expect(503);
    expect(res.body).toMatchObject({ status: 'down', dapr: { sidecar: 'down' } });
  });

  it('503 when the SDK subscription server is not listening', async () => {
    bus.status.mockReturnValue(state({ serverListening: false }));
    await request(app.getHttpServer()).get('/api/health/events').expect(503);
  });

  it('200 "degraded" with the backlog age when the oldest outbox row is stale', async () => {
    prisma.outboxEvent.count.mockImplementation(async ({ where }: any) => (where.deadLetteredAt?.not === null ? 0 : 7));
    prisma.outboxEvent.findFirst.mockResolvedValue({ timestamp: new Date(Date.now() - 10 * 60 * 1000) });
    const res = await request(app.getHttpServer()).get('/api/health/events').expect(200);
    expect(res.body.status).toBe('degraded');
    expect(res.body.outbox.pending).toBe(7);
    expect(res.body.outbox.oldestPendingSeconds).toBeGreaterThanOrEqual(600);
  });

  it('Dapr disabled on purpose → ok, sidecar "disabled", and the sidecar is never probed', async () => {
    bus.status.mockReturnValue(state({ daprEnabled: false, serverListening: false }));
    const res = await request(app.getHttpServer()).get('/api/health/events').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', dapr: { enabled: false, sidecar: 'disabled' } });
    expect(bus.sidecarHealthy).not.toHaveBeenCalled();
  });
});
