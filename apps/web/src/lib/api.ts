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
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      'NETWORK',
      'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.',
      0,
    );
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as ApiErrorBody | null)?.error;
    throw new ApiError(
      error?.code ?? 'INTERNAL',
      error?.message ?? 'Beklenmeyen bir sorun oluştu. Tekrar deneyin.',
      response.status,
      error?.fields,
    );
  }
  return data as T;
}
