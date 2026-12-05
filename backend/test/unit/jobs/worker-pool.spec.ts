import * as path from 'path';
import { monitorEventLoopDelay } from 'perf_hooks';
import { PoolSaturatedError, PoolShuttingDownError, TaskCancelledError, TaskFailedError, TaskTimeoutError, WorkerCrashedError, WorkerPool } from '../../../src/common/queue/worker-pool';

jest.setTimeout(30_000);
const WORKER = path.join(__dirname, 'fixtures', 'test-worker.ts');
const make = (over: Partial<ConstructorParameters<typeof WorkerPool>[0]> = {}) => new WorkerPool({ workerFile: WORKER, size: 2, taskTimeoutMs: 5000, maxQueue: 10, ...over });

describe('WorkerPool', () => {
  let pool: WorkerPool;
  afterEach(async () => pool?.shutdown(500));

  it('runs a task in a worker thread and returns the result', async () => {
    pool = make();
    expect(await pool.run('echo', { a: 1 })).toEqual({ a: 1 });
  });

  it('forwards progress updates', async () => {
    pool = make();
    const seen: number[] = [];
    expect(await pool.run('progress', {}, { onProgress: (p) => seen.push(p) })).toBe('done');
    expect(seen).toEqual([0.25, 0.5, 1]);
  });

  it('does NOT block the main event loop while CPU-heavy tasks run (concurrent spin tasks, p99 lag stays small)', async () => {
    pool = make({ size: 2 });
    await pool.run('echo', 1); // warm one thread
    const h = monitorEventLoopDelay({ resolution: 10 });
    h.enable();
    let ticks = 0;
    const t = setInterval(() => ticks++, 20);
    const started = Date.now();
    await Promise.all([pool.run('spin', { ms: 700 }), pool.run('spin', { ms: 700 }), pool.run('spin', { ms: 700 }), pool.run('spin', { ms: 700 })]);
    const elapsed = Date.now() - started;
    clearInterval(t);
    h.disable();
    expect(ticks).toBeGreaterThan(40); // main thread kept ticking (≈1400ms / 20ms)
    expect(h.percentile(99) / 1e6).toBeLessThan(120); // ms
    expect(elapsed).toBeGreaterThanOrEqual(1300); // 4×700ms on 2 threads ⇒ ~2 waves — i.e. the pool really is bounded
    expect(pool.stats().size).toBe(2); // threads were REUSED, not one per task
  });

  it('queues beyond the pool size and applies back-pressure when the queue is full', async () => {
    pool = make({ size: 1, maxQueue: 1 });
    const a = pool.run('spin', { ms: 300 });
    const b = pool.run('spin', { ms: 10 }); // queued
    await expect(pool.run('echo', 1)).rejects.toBeInstanceOf(PoolSaturatedError);
    await Promise.all([a, b]);
  });

  it('a task that throws rejects with TaskFailedError and the pool keeps working', async () => {
    pool = make({ size: 1 });
    await expect(pool.run('throw', {})).rejects.toBeInstanceOf(TaskFailedError);
    expect(await pool.run('echo', 'still alive')).toBe('still alive');
  });

  it('a timed-out (never-yielding) task is killed, rejected, and its thread replaced', async () => {
    pool = make({ size: 1 });
    await expect(pool.run('forever', {}, { timeoutMs: 200 })).rejects.toBeInstanceOf(TaskTimeoutError);
    expect(await pool.run('echo', 'recovered')).toBe('recovered');
  });

  it('a crashing worker thread rejects with WorkerCrashedError and is replaced', async () => {
    pool = make({ size: 1 });
    await expect(pool.run('crash', {})).rejects.toBeInstanceOf(WorkerCrashedError);
    expect(await pool.run('echo', 'recovered')).toBe('recovered');
  });

  it('supports cancellation via AbortSignal', async () => {
    pool = make({ size: 1 });
    const ac = new AbortController();
    const p = pool.run('forever', {}, { signal: ac.signal });
    setTimeout(() => ac.abort(), 100);
    await expect(p).rejects.toBeInstanceOf(TaskCancelledError);
    expect(await pool.run('echo', 'after cancel')).toBe('after cancel');
  });

  it('graceful shutdown lets running work finish, rejects queued work, then refuses new work', async () => {
    pool = make({ size: 1 });
    const running = pool.run('spin', { ms: 200 });
    const queued = pool.run('echo', 'never runs');
    const down = pool.shutdown(5000);
    await expect(queued).rejects.toBeInstanceOf(PoolShuttingDownError);
    await expect(running).resolves.toMatchObject({ ms: 200 });
    await down;
    await expect(pool.run('echo', 1)).rejects.toBeInstanceOf(PoolShuttingDownError);
  });
});
