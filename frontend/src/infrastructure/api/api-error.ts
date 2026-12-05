/** The one error type the UI deals with, regardless of whether it came from RTK Query, fetch or XHR. */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const NETWORK_ERROR_MESSAGE = 'Cannot reach the server. Check that the API gateway is running.';

/** NestJS error bodies are `{ message: string | string[] }`. Validation errors arrive as arrays. */
export function messageFromBody(data: unknown, fallback: string): string {
  const m = (data as { message?: unknown } | null | undefined)?.message;
  if (Array.isArray(m)) return m.join('. ');
  return typeof m === 'string' && m ? m : fallback;
}

/**
 * Turns anything thrown by an RTK Query `.unwrap()` (FetchBaseQueryError | SerializedError | ApiError | Error)
 * into a user-facing message.
 */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (!error) return fallback;
  if (error instanceof Error && error.message) return error.message;
  const e = error as { status?: number | string; data?: unknown; error?: string; message?: string };
  if (e.status === 'FETCH_ERROR') return NETWORK_ERROR_MESSAGE;
  if (e.status === 'PARSING_ERROR') return `Request failed (${(e as { originalStatus?: number }).originalStatus ?? 'unexpected response'})`;
  if (typeof e.status === 'number') return messageFromBody(e.data, `Request failed (${e.status})`);
  return e.message || e.error || fallback;
}

/** HTTP status of an RTK Query error, or undefined (network failure / non-HTTP error). */
export function getErrorStatus(error: unknown): number | undefined {
  const s = (error as { status?: unknown } | null | undefined)?.status;
  return typeof s === 'number' ? s : undefined;
}
