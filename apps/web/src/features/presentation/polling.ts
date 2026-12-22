import type { PresentationState } from '@macs/shared';

export const POLL_MS = 1000;
export const MAX_BACKOFF_MS = 5000;

export function nextPollDelay(
  state: Pick<PresentationState, 'phase' | 'revealInMs'> | null,
  failures: number,
): number {
  if (failures > 0) return Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures);
  // Ask again right after the reveal, but never wait long: the operator may skip.
  if (state?.phase === 'drawing') return Math.min(POLL_MS, Math.max(0, state.revealInMs) + 60);
  return POLL_MS;
}

export type StageStep = 'spin' | 'land' | 'show' | 'keep';

/** `shownKey` was already revealed, `spinningKey` is on the reel now. A key never replays. */
export function stageStep(
  next: Pick<PresentationState, 'phase' | 'drawKey'>,
  shownKey: string | null,
  spinningKey: string | null,
): StageStep {
  if (next.phase === 'drawing') {
    return next.drawKey === spinningKey || next.drawKey === shownKey ? 'keep' : 'spin';
  }
  if (next.phase === 'result' && next.drawKey !== shownKey) {
    return next.drawKey === spinningKey ? 'land' : 'show';
  }
  return 'keep';
}

/** The token travels in the fragment so it never reaches server logs. */
export function tokenFromHash(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get('t') || null;
}
