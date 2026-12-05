import { API_URL } from './api-url';
import { ApiError, messageFromBody } from './api-error';
import { refreshSession } from './refresh-session';
import { getAccessToken } from './token-storage';

export interface UploadOptions {
  /** extra multipart text fields (e.g. lessonId, name) */
  fields?: Record<string, string>;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/**
 * Multipart upload with REAL progress. `fetch` (and therefore RTK Query) cannot report upload progress, XHR can — so
 * file uploads live here, as the single documented exception to "all HTTP goes through RTK Query". Handles one silent
 * token refresh on 401 and surfaces the server's error message. Used for videos, resources and images.
 */
export function uploadWithProgress<T = any>(path: string, file: File, opts: UploadOptions = {}, retry = true): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    const token = getAccessToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && opts.onProgress?.(e.loaded / e.total);
    xhr.onerror = () => reject(new ApiError('Upload failed — cannot reach the server.', 0));
    xhr.onabort = () => reject(new ApiError('Upload cancelled', 0));
    xhr.onload = async () => {
      let data: unknown = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* non-JSON body (e.g. proxy error page) */ }
      if (xhr.status === 401 && retry && token && (await refreshSession())) {
        return uploadWithProgress<T>(path, file, opts, false).then(resolve, reject);
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data as T);
      const fallback = xhr.status === 413 ? 'The file is too large.' : `Upload failed (${xhr.status})`;
      reject(new ApiError(messageFromBody(data, fallback), xhr.status));
    };
    opts.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    const form = new FormData();
    Object.entries(opts.fields ?? {}).forEach(([k, v]) => form.append(k, v)); // text fields BEFORE the file
    form.append('file', file);
    xhr.send(form);
  });
}
