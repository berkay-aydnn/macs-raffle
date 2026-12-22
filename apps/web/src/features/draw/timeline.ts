/** Pure motion math for the name reel. Positions are in rows, times in milliseconds. */

export const ACCEL_MS = 500;
export const LAND_MS = 900;
export const CRUISE_ROWS_PER_S = 16;
/** The reel shows two rows either side of the centre, so the winner is always written off screen. */
export const MIN_LAND_ROWS = 4;
const IDEAL_DECEL_EXPONENT = 3.5;

export type DrawUiState = 'IDLE' | 'REQUESTING' | 'PLAYING' | 'REVEALING' | 'RESULT';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Smoothstep acceleration from rest, then constant speed. */
export function spinPosition(elapsedMs: number): number {
  const t = Math.max(0, elapsedMs) / 1000;
  const a = ACCEL_MS / 1000;
  if (t >= a) return CRUISE_ROWS_PER_S * (t - a / 2);
  const u = t / a;
  return CRUISE_ROWS_PER_S * a * (u ** 3 - u ** 4 / 2);
}

export function spinVelocity(elapsedMs: number): number {
  const u = clamp01(elapsedMs / ACCEL_MS);
  return CRUISE_ROWS_PER_S * u * u * (3 - 2 * u);
}

export interface Landing {
  from: number;
  /** Whole row the reel stops on. The winner's name belongs here. */
  target: number;
  /** Rows per second when the landing starts. */
  velocity: number;
  durationMs: number;
}

export function planLanding(from: number, velocity: number, durationMs: number): Landing {
  const ideal = (velocity * durationMs) / 1000 / IDEAL_DECEL_EXPONENT;
  const target = Math.max(Math.round(from + ideal), Math.ceil(from + MIN_LAND_ROWS));
  return { from, target, velocity, durationMs };
}

/** Starts at the incoming speed and ends at rest exactly on `target`, never overshooting. */
export function landingPosition(landing: Landing, elapsedMs: number): number {
  const { from, target, velocity, durationMs } = landing;
  const u = durationMs > 0 ? clamp01(elapsedMs / durationMs) : 1;
  if (u >= 1) return target;
  const delta = target - from;
  const slope = (velocity * durationMs) / 1000;
  if (slope >= 2 * delta) return from + delta * (1 - (1 - u) ** (slope / delta));
  return from + slope * u + (3 * delta - 2 * slope) * u ** 2 + (slope - 2 * delta) * u ** 3;
}

/** Splits the time until the server's reveal into free spinning and the landing. */
export function revealSchedule(revealInMs: number): { landAfterMs: number; landMs: number } {
  const total = Math.max(0, revealInMs);
  const landMs = Math.min(LAND_MS, total);
  return { landAfterMs: total - landMs, landMs };
}

export const COUNTDOWN_MS = 3000;
/** Part of the wait to spend on "3, 2, 1", leaving at least 3 s of reel. Short animations have none. */
export function countdownMs(revealInMs: number, animationMs: number): number {
  if (animationMs < 2 * COUNTDOWN_MS) return 0;
  return Math.min(COUNTDOWN_MS, Math.max(0, revealInMs - (animationMs - COUNTDOWN_MS)));
}

export function stripName(
  index: number,
  decoys: readonly string[],
  target: number | null,
  winner: string,
): string {
  if (target !== null && index === target) return winner;
  if (decoys.length === 0) return '• • •';
  const length = decoys.length;
  return decoys[((index % length) + length) % length]!;
}

/** Fisher-Yates for decoy order only; the winner is decided by the server. */
export function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  const random = crypto.getRandomValues(new Uint32Array(result.length));
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = random[i]! % (i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export type NameTier = 'short' | 'medium' | 'long' | 'huge';

export function nameTier(name: string): NameTier {
  const length = [...name].length;
  if (length <= 18) return 'short';
  if (length <= 32) return 'medium';
  return length <= 60 ? 'long' : 'huge';
}
