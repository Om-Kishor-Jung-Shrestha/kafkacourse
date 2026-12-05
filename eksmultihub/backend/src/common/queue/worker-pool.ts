import { Worker, ResourceLimits } from 'worker_threads';
import * as fs from 'fs';

export class PoolShuttingDownError extends Error {}
export class PoolSaturatedError extends Error {}
export class TaskTimeoutError extends Error {}
export class TaskCancelledError extends Error {}
export class WorkerCrashedError extends Error {}
export class TaskFailedError extends Error {}

export interface WorkerPoolOptions {
  /** Compiled .js worker, or a .ts one (loaded through ts-node — dev/tests only). */
  workerFile: string;
  size: number;
  taskTimeoutMs: number;
  /** Max tasks waiting for a free thread before run() rejects (back-pressure, instead of unbounded memory growth). */
  maxQueue: number;
  resourceLimits?: ResourceLimits;
  onMetric?: (m: { size: number; busy: number; queued: number }) => void;
  onTaskFinished?: (task: string, durationMs: number, outcome: 'ok' | 'error' | 'timeout' | 'crash' | 'cancelled') => void;
}

export interface RunOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
}

interface Slot {
  worker: Worker;
  current?: Pending;
}

interface Pending {
  id: number;
  task: string;
  input: unknown;
  opts: RunOptions;
  startedAt?: number;
  timer?: NodeJS.Timeout;
  abortListener?: () => void;
  resolve: (v: any) => void;
  reject: (e: Error) => void;
}

/**
 * Fixed-size pool of long-lived worker threads for CPU-bound work, so the main event loop (HTTP, Dapr callbacks,
 * outbox polling) is never blocked by it.
 *
 *  - threads are created lazily up to `size`, then REUSED (never one thread per job)
 *  - excess tasks queue (bounded by `maxQueue`)
 *  - a task that times out, is cancelled, or crashes its thread gets that thread terminated and replaced, so a
 *    runaway loop can't poison later tasks
 *  - progress messages are forwarded to the caller (→ BullMQ job.updateProgress)
 *  - shutdown() stops intake, lets running tasks finish (grace period), then terminates threads
 */
export class WorkerPool {
  private readonly slots: Slot[] = [];
  private readonly queue: Pending[] = [];
  private seq = 0;
  private closing = false;

  constructor(private readonly opts: WorkerPoolOptions) {}

  stats() {
    return { size: this.slots.length, busy: this.slots.filter((s) => s.current).length, queued: this.queue.length };
  }

  run<TOut = unknown>(task: string, input: unknown, runOpts: RunOptions = {}): Promise<TOut> {
    if (this.closing) return Promise.reject(new PoolShuttingDownError('worker pool is shutting down'));
    if (runOpts.signal?.aborted) return Promise.reject(new TaskCancelledError(`task "${task}" cancelled before start`));
    return new Promise<TOut>((resolve, reject) => {
      const pending: Pending = { id: ++this.seq, task, input, opts: runOpts, resolve, reject };
      const idle = this.slots.find((s) => !s.current) ?? this.grow();
      if (idle) return this.dispatch(idle, pending);
      if (this.queue.length >= this.opts.maxQueue) return reject(new PoolSaturatedError(`worker pool queue is full (${this.opts.maxQueue})`));
      this.queue.push(pending);
      this.emitMetrics();
    });
  }

  private grow(): Slot | undefined {
    if (this.slots.length >= this.opts.size) return undefined;
    const slot: Slot = { worker: this.spawn() };
    this.attach(slot);
    this.slots.push(slot);
    return slot;
  }

  private spawn(): Worker {
    const file = this.opts.workerFile;
    const resourceLimits = this.opts.resourceLimits;
    if (file.endsWith('.ts')) {
      // dev / test only: compile the TypeScript worker on the fly
      return new Worker(`require('ts-node').register({ transpileOnly: true }); require(${JSON.stringify(file)});`, { eval: true, resourceLimits });
    }
    if (!fs.existsSync(file)) throw new Error(`worker file not found: ${file}`);
    return new Worker(file, { resourceLimits });
  }

  private attach(slot: Slot) {
    slot.worker.on('message', (msg: any) => {
      const p = slot.current;
      if (!p || msg.id !== p.id) return;
      if (msg.type === 'progress') return p.opts.onProgress?.(msg.value);
      this.finish(slot, msg.type === 'result' ? 'ok' : 'error');
      if (msg.type === 'result') p.resolve(msg.value);
      else p.reject(new TaskFailedError(msg.message ?? 'task failed'));
    });
    slot.worker.on('error', (err) => this.onThreadDied(slot, err));
    slot.worker.on('exit', (code) => {
      if (slot.current) this.onThreadDied(slot, new Error(`worker thread exited with code ${code}`));
    });
  }

  private onThreadDied(slot: Slot, err: Error) {
    const p = slot.current;
    this.replace(slot);
    if (p) {
      this.finishPending(p, 'crash');
      p.reject(new WorkerCrashedError(`worker thread crashed while running "${p.task}": ${err.message}`));
    }
  }

  private dispatch(slot: Slot, p: Pending) {
    slot.current = p;
    p.startedAt = Date.now();
    const timeoutMs = p.opts.timeoutMs ?? this.opts.taskTimeoutMs;
    p.timer = setTimeout(() => {
      this.terminateRunning(slot, 'timeout', new TaskTimeoutError(`task "${p.task}" exceeded ${timeoutMs}ms and its thread was terminated`));
    }, timeoutMs);
    if (p.opts.signal) {
      p.abortListener = () => this.terminateRunning(slot, 'cancelled', new TaskCancelledError(`task "${p.task}" was cancelled`));
      p.opts.signal.addEventListener('abort', p.abortListener, { once: true });
    }
    slot.worker.postMessage({ id: p.id, task: p.task, input: p.input });
    this.emitMetrics();
  }

  /** A CPU loop cannot be interrupted cooperatively, so cancelling/timeouts kill the thread and spawn a fresh one. */
  private terminateRunning(slot: Slot, outcome: 'timeout' | 'cancelled', error: Error) {
    const p = slot.current;
    if (!p) return;
    this.replace(slot);
    this.finishPending(p, outcome);
    p.reject(error);
  }

  private replace(slot: Slot) {
    slot.current = undefined;
    slot.worker.removeAllListeners();
    slot.worker.on('error', () => undefined); // swallow late errors from the dying thread
    void slot.worker.terminate();
    if (this.closing) {
      this.slots.splice(this.slots.indexOf(slot), 1);
      this.emitMetrics();
      return;
    }
    slot.worker = this.spawn();
    this.attach(slot);
    this.drain(slot);
  }

  private finish(slot: Slot, outcome: 'ok' | 'error') {
    const p = slot.current!;
    slot.current = undefined;
    this.finishPending(p, outcome);
    this.drain(slot);
  }

  private finishPending(p: Pending, outcome: 'ok' | 'error' | 'timeout' | 'crash' | 'cancelled') {
    if (p.timer) clearTimeout(p.timer);
    if (p.abortListener) p.opts.signal?.removeEventListener('abort', p.abortListener);
    this.opts.onTaskFinished?.(p.task, Date.now() - (p.startedAt ?? Date.now()), outcome);
    this.emitMetrics();
  }

  private drain(slot: Slot) {
    if (slot.current || this.closing) return;
    const next = this.queue.shift();
    if (next) this.dispatch(slot, next);
    else this.emitMetrics();
  }

  private emitMetrics() {
    this.opts.onMetric?.(this.stats());
  }

  /** Stop intake, reject queued tasks, wait up to `graceMs` for running ones, then terminate every thread. */
  async shutdown(graceMs = 10_000): Promise<void> {
    this.closing = true;
    for (const q of this.queue.splice(0)) q.reject(new PoolShuttingDownError('worker pool is shutting down'));
    const deadline = Date.now() + graceMs;
    while (this.slots.some((s) => s.current) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    await Promise.all(
      this.slots.map(async (s) => {
        const p = s.current;
        if (p) {
          this.finishPending(p, 'cancelled');
          p.reject(new PoolShuttingDownError(`pool shut down while "${p.task}" was running`));
        }
        s.worker.removeAllListeners();
        s.worker.on('error', () => undefined);
        await s.worker.terminate();
      }),
    );
    this.slots.length = 0;
    this.emitMetrics();
  }
}
