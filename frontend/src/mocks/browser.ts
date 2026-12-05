import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';

/**
 * MSW worker for developing the UI without a backend. Not started automatically. To use it, generate the worker script once
 * (`npx msw init public/ --save`) and call `worker.start()` from a client-only dev entry point.
 */
export const worker = setupWorker(...handlers);
