import type { ApiErrorBody, ErrorCode } from '@macs/shared';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'NETWORK',
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

let sessionEnded = (): void => {};
/** Registers what to do when the server no longer knows the session: it expired or was closed. */
export function onSessionEnd(handler: () => void): void {
  sessionEnded = handler;
}

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** `path` starts after /api, e.g. api('/events'). Throws ApiError with a Turkish message. */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, headers, signal, timeoutMs = 20_000 } = options;
  // Not AbortSignal.any and .timeout: iPhones before iOS 17.4 and Chrome before 116 lack them.
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = window.setTimeout(abort, timeoutMs);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort);
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.status !== 204) data = await response.json().catch(() => null);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      'NETWORK',
      'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.',
      0,
    );
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
  if (!response.ok) {
    const error = (data as ApiErrorBody | null)?.error;
    // Elsewhere a 401 means a wrong password or a dead projector link.
    if (response.status === 401 && path.startsWith('/events')) sessionEnded();
    throw new ApiError(
      error?.code ?? 'INTERNAL',
      error?.message ?? 'Beklenmeyen bir sorun oluştu. Tekrar deneyin.',
      response.status,
      error?.fields,
    );
  }
  return data as T;
}
