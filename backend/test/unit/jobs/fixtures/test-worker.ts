import { parentPort } from 'worker_threads';

/** Worker used only by the pool tests: tasks to prove concurrency, progress, timeouts, crashes. */
const port = parentPort!;
const spin = (ms: number) => { const end = Date.now() + ms; let x = 0; while (Date.now() < end) x += Math.sqrt(x + 1); return x; };

port.on('message', (m: { id: number; task: string; input: any }) => {
  try {
    if (m.task === 'spin') { spin(m.input.ms); return port.postMessage({ id: m.id, type: 'result', value: { pid: 'thread', ms: m.input.ms } }); }
    if (m.task === 'progress') { for (const v of [0.25, 0.5, 1]) port.postMessage({ id: m.id, type: 'progress', value: v }); return port.postMessage({ id: m.id, type: 'result', value: 'done' }); }
    if (m.task === 'throw') throw new Error('task exploded');
    if (m.task === 'crash') process.exit(1);
    if (m.task === 'forever') { for (;;) { /* never yields */ } }
    if (m.task === 'echo') return port.postMessage({ id: m.id, type: 'result', value: m.input });
    port.postMessage({ id: m.id, type: 'error', message: `unknown task ${m.task}` });
  } catch (e) { port.postMessage({ id: m.id, type: 'error', message: (e as Error).message }); }
});
