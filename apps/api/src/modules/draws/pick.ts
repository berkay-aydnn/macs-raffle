export const ALGORITHM_VERSION = 'csprng-swor-v1';

export interface Pick {
  participantId: string;
  /** Pool size right before this individual pick. */
  eligibleCount: number;
}

/** Uniform sampling without replacement: the first `count` steps of a Fisher-Yates shuffle. */
export function pickWinners(
  eligibleIds: readonly string[],
  count: number,
  randomIndex: (exclusiveMax: number) => number,
): Pick[] {
  if (count > eligibleIds.length) throw new RangeError('Not enough eligible participants');
  const pool = [...eligibleIds];
  const picks: Pick[] = [];
  for (let i = 0; i < count; i++) {
    const eligibleCount = pool.length - i;
    const chosen = i + randomIndex(eligibleCount);
    const participantId = pool[chosen];
    if (participantId === undefined) throw new RangeError('Random index out of range');
    pool[chosen] = pool[i]!;
    picks.push({ participantId, eligibleCount });
  }
  return picks;
}
