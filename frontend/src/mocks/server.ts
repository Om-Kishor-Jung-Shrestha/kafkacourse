import { setupServer } from 'msw/node';
import { handlers } from './handlers';

/** MSW server for Jest (node). */
export const server = setupServer(...handlers);
