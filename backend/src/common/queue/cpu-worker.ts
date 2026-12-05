import { parentPort } from 'worker_threads';
import { TASKS } from './cpu-tasks';

/** Worker-thread entry point: receives {id, task, input}, answers with progress / result / error messages. */
if (!parentPort) throw new Error('cpu-worker must run inside a worker thread');
const port = parentPort;

port.on('message', (msg: { id: number; task: string; input: any }) => {
  const fn = (TASKS as Record<string, (i: any, p: (v: number) => void) => unknown>)[msg.task];
  if (!fn) return port.postMessage({ id: msg.id, type: 'error', message: `unknown task "${msg.task}"` });
  try {
    const value = fn(msg.input, (v) => port.postMessage({ id: msg.id, type: 'progress', value: v }));
    port.postMessage({ id: msg.id, type: 'result', value });
  } catch (err) {
    port.postMessage({ id: msg.id, type: 'error', message: (err as Error).message });
  }
});
