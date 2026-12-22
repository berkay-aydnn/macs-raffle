/** An unanswered draw keeps its idempotency key, so retrying can never create a second winner. */
import type { ErrorCode } from '@macs/shared';

export interface DrawBody {
  revision: number;
  prizeId: string;
  count: number;
}
export interface PendingDraw {
  key: string;
  body: DrawBody;
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** crypto.randomUUID only exists on https and localhost. */
export function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function pendingDraws(eventId: string, storage: () => Store, createKey = newKey) {
  const name = `macs:pending-draw:${eventId}`;
  // Memory copy: blocked or full storage must not lose the key.
  let memory: PendingDraw | null = null;

  function load(): PendingDraw | null {
    if (memory) return memory;
    try {
      const value = JSON.parse(storage().getItem(name) ?? 'null') as PendingDraw | null;
      memory = value?.key && value.body ? value : null;
    } catch {
      memory = null;
    }
    return memory;
  }

  return {
    load,
    /** Returns the unanswered request if there is one, ignoring the new body. */
    begin(body: DrawBody): PendingDraw {
      const existing = load();
      if (existing) return existing;
      memory = { key: createKey(), body };
      try {
        storage().setItem(name, JSON.stringify(memory));
      } catch {
        /* the memory copy still covers retries on this page */
      }
      return memory;
    },
    clear(): void {
      memory = null;
      try {
        storage().removeItem(name);
      } catch {
        /* nothing to clean up */
      }
    },
  };
}

/**
 * retry: the server may or may not have drawn, keep the key.
 * login: same, but the session has to be renewed first.
 * reload: the server refused; drop the key and show the current state.
 */
export function drawErrorAction(
  code: ErrorCode | 'NETWORK',
  status: number,
): 'retry' | 'login' | 'reload' {
  if (code === 'UNAUTHENTICATED') return 'login';
  if (code === 'NETWORK' || code === 'RATE_LIMITED' || code === 'INTERNAL') return 'retry';
  return status >= 500 ? 'retry' : 'reload';
}

interface BatchWinner {
  drawId: string;
  sequenceNumber: number;
  drawnAt: string;
}

/** Winners of one unrevealed request. Winners of a request share a timestamp. */
export function latestBatch<T extends BatchWinner>(winners: readonly T[], requestId: string): T[] {
  const ordered = [...winners].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const own = ordered.filter((winner) => winner.drawId === requestId);
  if (own.length) return own;
  const last = ordered.at(-1);
  return ordered.filter((winner) => winner.drawnAt === last?.drawnAt);
}
