import { server } from '@/mocks/server';

// Any request without a matching handler FAILS the test — nothing ever silently reaches a network.
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
