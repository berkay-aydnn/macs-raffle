import { describe, expect, it, vi } from 'vitest';
import {
  drawErrorAction,
  latestBatch,
  newKey,
  pendingDraws,
} from '../src/features/draw/pendingDraw.ts';
import { nextPollDelay, stageStep, tokenFromHash } from '../src/features/presentation/polling.ts';
import { auditLabel } from '../src/features/results/format.ts';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}
const body = { revision: 3, prizeId: 'p1', count: 1 };

describe('pending draw', () => {
  it('reuses the key and body until answered, also after a refresh', () => {
    const storage = memoryStorage();
    const createKey = vi.fn().mockReturnValueOnce('k1').mockReturnValueOnce('k2');
    const first = pendingDraws('e1', () => storage, createKey);
    expect(first.begin(body)).toEqual({ key: 'k1', body });
    expect(first.begin({ ...body, revision: 4, count: 2 })).toEqual({ key: 'k1', body });

    const refreshed = pendingDraws('e1', () => storage, createKey);
    expect(refreshed.load()).toEqual({ key: 'k1', body });
    expect(refreshed.begin({ ...body, revision: 9 }).key).toBe('k1');
    refreshed.clear();
    expect(pendingDraws('e1', () => storage, createKey).load()).toBeNull();
    expect(refreshed.begin(body).key).toBe('k2');
  });

  it('keeps the key in memory when storage is blocked and ignores junk', () => {
    const blocked = pendingDraws('e1', () => {
      throw new Error('blocked');
    });
    const request = blocked.begin(body);
    expect(blocked.begin(body).key).toBe(request.key);

    const storage = memoryStorage();
    storage.setItem('macs:pending-draw:e1', '{oops');
    expect(pendingDraws('e1', () => storage).load()).toBeNull();
  });

  it('keeps events apart', () => {
    const storage = memoryStorage();
    pendingDraws('e1', () => storage).begin(body);
    expect(pendingDraws('e2', () => storage).load()).toBeNull();
  });

  it('makes a v4 uuid without randomUUID', () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(newKey()).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
    }
  });

  it('decides what to do with an error', () => {
    expect(drawErrorAction('NETWORK', 0)).toBe('retry');
    expect(drawErrorAction('INTERNAL', 502)).toBe('retry');
    expect(drawErrorAction('RATE_LIMITED', 429)).toBe('retry');
    expect(drawErrorAction('UNAUTHENTICATED', 401)).toBe('login');
    for (const code of ['STALE_REVISION', 'INVALID_STATE', 'PRIZE_EXHAUSTED'] as const) {
      expect(drawErrorAction(code, 409)).toBe('reload');
    }
  });

  it('finds every winner of the unrevealed request', () => {
    const winner = (drawId: string, sequenceNumber: number, drawnAt: string) => ({
      drawId,
      sequenceNumber,
      drawnAt,
    });
    const all = [winner('c', 3, 't2'), winner('a', 1, 't1'), winner('b', 2, 't2')];
    expect(latestBatch(all, 'request').map((w) => w.sequenceNumber)).toEqual([2, 3]);
    expect(latestBatch([winner('r', 1, 't1'), winner('r', 2, 't1')], 'r')).toHaveLength(2);
    expect(latestBatch([], 'r')).toEqual([]);
  });
});

describe('projector', () => {
  it('polls soon after the reveal and backs off on errors', () => {
    expect(nextPollDelay({ phase: 'idle', revealInMs: 0 }, 0)).toBe(1000);
    expect(nextPollDelay({ phase: 'drawing', revealInMs: 300 }, 0)).toBe(360);
    expect(nextPollDelay({ phase: 'drawing', revealInMs: 8000 }, 0)).toBe(1000);
    expect(nextPollDelay(null, 1)).toBe(2000);
    expect(nextPollDelay(null, 9)).toBe(5000);
  });

  it('never replays a draw key', () => {
    const drawing = { phase: 'drawing', drawKey: 'k' } as const;
    const result = { phase: 'result', drawKey: 'k' } as const;
    expect(stageStep(drawing, null, null)).toBe('spin');
    expect(stageStep(drawing, null, 'k')).toBe('keep');
    expect(stageStep(result, null, 'k')).toBe('land');
    expect(stageStep(result, null, null)).toBe('show');
    expect(stageStep(result, 'k', null)).toBe('keep');
    expect(stageStep(drawing, 'k', null)).toBe('keep');
  });

  it('reads the token from the fragment', () => {
    expect(tokenFromHash('#t=abc_-1')).toBe('abc_-1');
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash('#t=')).toBeNull();
  });
});

describe('audit labels', () => {
  it('translates known actions and keeps unknown ones', () => {
    expect(auditLabel('event.locked')).toBe('Liste kilitlendi');
    expect(auditLabel('draw.completed')).toBe('Çekiliş yapıldı');
    expect(auditLabel('something.else')).toBe('something.else');
  });
});
