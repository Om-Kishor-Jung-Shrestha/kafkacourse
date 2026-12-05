import { InboxBusyError, InboxService } from '../../../src/common/inbox/inbox.service';
import { MetricsService } from '../../../src/metrics/metrics.service';
import { createFakePrisma } from '../../helpers/fake-prisma';

describe('InboxService (idempotent consumer)', () => {
  const setup = () => {
    const prisma = createFakePrisma();
    return { prisma, inbox: new InboxService(prisma, new MetricsService()) };
  };

  it('runs the handler once and records PROCESSED', async () => {
    const { prisma, inbox } = setup();
    const fn = jest.fn();
    expect(await inbox.process('c1', 'evt-1', 't', fn)).toBe('processed');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(prisma.db.inboxEvent[0]).toMatchObject({ eventId: 'evt-1', consumer: 'c1', status: 'PROCESSED' });
  });

  it('skips a duplicate delivery without running the handler', async () => {
    const { inbox } = setup();
    const fn = jest.fn();
    await inbox.process('c1', 'evt-1', 't', fn);
    expect(await inbox.process('c1', 'evt-1', 't', fn)).toBe('duplicate');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('scopes idempotency per consumer: another consumer still processes the same event', async () => {
    const { inbox } = setup();
    const a = jest.fn(), b = jest.fn();
    await inbox.process('consumer-a', 'evt-1', 't', a);
    await inbox.process('consumer-b', 'evt-1', 't', b);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('a failing handler marks FAILED and rethrows (so the transport does not ack); the next delivery retries it', async () => {
    const { prisma, inbox } = setup();
    const fn = jest.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue(undefined);
    await expect(inbox.process('c1', 'evt-1', 't', fn)).rejects.toThrow('db down');
    expect(prisma.db.inboxEvent[0]).toMatchObject({ status: 'FAILED', lastError: 'db down' });
    expect(await inbox.process('c1', 'evt-1', 't', fn)).toBe('processed');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(prisma.db.inboxEvent[0]).toMatchObject({ status: 'PROCESSED', attempts: 2 });
  });

  it('a concurrent delivery while the lease is held gets InboxBusyError (retry later), not a second run', async () => {
    const { inbox } = setup();
    let release!: () => void;
    const slow = jest.fn(() => new Promise<void>((r) => (release = r)));
    const first = inbox.process('c1', 'evt-1', 't', slow);
    await new Promise((r) => setImmediate(r));
    await expect(inbox.process('c1', 'evt-1', 't', jest.fn())).rejects.toBeInstanceOf(InboxBusyError);
    release();
    await first;
    expect(slow).toHaveBeenCalledTimes(1);
  });

  it('re-claims a row whose lease expired (worker crashed mid-processing)', async () => {
    const { prisma, inbox } = setup();
    await prisma.inboxEvent.create({ data: { eventId: 'evt-1', consumer: 'c1', topic: 't', status: 'PROCESSING', lockedUntil: new Date(Date.now() - 1000) } });
    const fn = jest.fn();
    expect(await inbox.process('c1', 'evt-1', 't', fn)).toBe('processed');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
