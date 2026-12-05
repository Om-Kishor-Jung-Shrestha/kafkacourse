import { http, HttpResponse } from 'msw';
import { API_URL } from '@/infrastructure/api/api-url';

/** Background calls the app shell makes on every page. Individual tests override them with `server.use(...)`. */
export const commonHandlers = [
  http.get(`${API_URL}/api/notifications/unread-count`, () => HttpResponse.json({ count: 0 })),
  http.get(`${API_URL}/api/notifications`, () => HttpResponse.json([])),
  http.get(`${API_URL}/api/search/suggestions`, () => HttpResponse.json([])),
  http.get(`${API_URL}/api/auth/google/status`, () => HttpResponse.json({ enabled: false })),
  http.get(`${API_URL}/api/cart`, () => HttpResponse.json([])),
  http.get(`${API_URL}/api/wishlist`, () => HttpResponse.json([])),
  http.get(`${API_URL}/api/enrollments/me`, () => HttpResponse.json([])),
];
