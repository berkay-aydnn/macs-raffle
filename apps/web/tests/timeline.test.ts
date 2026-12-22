import { describe, expect, it } from 'vitest';
import {
  ACCEL_MS,
  CRUISE_ROWS_PER_S,
  LAND_MS,
  MIN_LAND_ROWS,
  countdownMs,
  landingPosition,
  nameTier,
  planLanding,
  revealSchedule,
  shuffled,
  spinPosition,
  spinVelocity,
  stripName,
} from '../src/features/draw/timeline.ts';

describe('spin', () => {
  it('starts at rest, accelerates without a jump and cruises', () => {
    expect(spinPosition(0)).toBe(0);
    expect(spinVelocity(0)).toBe(0);
    expect(spinPosition(10)).toBeLessThan(0.001);
    expect(spinPosition(ACCEL_MS + 0.01)).toBeCloseTo(spinPosition(ACCEL_MS), 2);
    expect(spinPosition(2000) - spinPosition(1000)).toBeCloseTo(CRUISE_ROWS_PER_S);
  });
});

describe('landing', () => {
  const speeds = [0, 1, 6, CRUISE_ROWS_PER_S];

  it.each(speeds)('lands exactly on the winner row from %s rows/s, never overshooting', (speed) => {
    for (const from of [0, 0.5, 7.37, 123.999]) {
      const landing = planLanding(from, speed, LAND_MS);
      expect(Number.isInteger(landing.target)).toBe(true);
      expect(landing.target - from).toBeGreaterThanOrEqual(MIN_LAND_ROWS);
      let previous = from;
      for (let ms = 0; ms <= LAND_MS; ms += 4) {
        const position = landingPosition(landing, ms);
        expect(position).toBeGreaterThanOrEqual(previous - 1e-9);
        expect(position).toBeLessThanOrEqual(landing.target + 1e-9);
        previous = position;
      }
      expect(landingPosition(landing, LAND_MS)).toBe(landing.target);
      expect(landingPosition(landing, LAND_MS * 3)).toBe(landing.target);
      expect(stripName(landing.target, ['a', 'b'], landing.target, 'Kazanan')).toBe('Kazanan');
    }
  });

  it('keeps the incoming speed and comes to rest', () => {
    const landing = planLanding(10, CRUISE_ROWS_PER_S, LAND_MS);
    const start = (landingPosition(landing, 1) - landingPosition(landing, 0)) * 1000;
    const end = (landingPosition(landing, LAND_MS) - landingPosition(landing, LAND_MS - 1)) * 1000;
    expect(start).toBeCloseTo(CRUISE_ROWS_PER_S, 0);
    expect(end).toBeLessThan(0.1);
  });

  it('respects the duration', () => {
    const landing = planLanding(0, CRUISE_ROWS_PER_S, LAND_MS);
    expect(landingPosition(landing, LAND_MS * 0.6)).toBeLessThan(landing.target);
    expect(landingPosition(planLanding(0, 16, 0), 0)).toBe(planLanding(0, 16, 0).target);
  });

  it('splits the server delay so that spin plus landing equals it', () => {
    for (const total of [0, 300, 2000, 4000, 10_000]) {
      const { landAfterMs, landMs } = revealSchedule(total);
      expect(landAfterMs + landMs).toBe(total);
      expect(landMs).toBeLessThanOrEqual(LAND_MS);
    }
  });
});

describe('names on the strip', () => {
  it('works with a single name and with none', () => {
    for (const index of [-3, 0, 5, 99]) {
      expect(stripName(index, ['Ada'], 5, 'Ada')).toBe('Ada');
      expect(stripName(index, [], 5, 'Ada')).toBe(index === 5 ? 'Ada' : '• • •');
    }
  });

  it('shows no winner before the landing is planned', () => {
    expect(stripName(4, ['a', 'b'], null, '')).toBe('a');
    expect(stripName(-1, ['a', 'b'], null, '')).toBe('b');
  });

  it('shuffles without losing names', () => {
    const names = ['İpek', 'Şule', 'Ağa', 'Can'];
    expect([...shuffled(names)].sort()).toEqual([...names].sort());
  });

  it('sizes long Turkish names down', () => {
    expect(nameTier('Ada Şen')).toBe('short');
    expect(nameTier('Muhammed İbrahim Çağrı Büyükşahinoğlu Yıldız')).toBe('long');
    expect(nameTier('a'.repeat(120))).toBe('huge');
  });
});

describe('countdown', () => {
  it('fills the time before the reel, also for a screen that joins late', () => {
    expect(countdownMs(7000, 7000)).toBe(3000);
    expect(countdownMs(6200, 7000)).toBe(2200);
    expect(countdownMs(3500, 7000)).toBe(0);
  });
  it('leaves short animations to the reel', () => {
    expect(countdownMs(4000, 4000)).toBe(0);
  });
});
