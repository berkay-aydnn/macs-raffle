/** Tiny synthesised cues. Every failure is ignored: sound is never needed to run a draw. */
export function createSound() {
  let context: AudioContext | null = null;
  let lastTick = 0;

  function blip(frequency: number, seconds: number, volume: number): void {
    if (!context || context.state !== 'running') return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + seconds);
    } catch {
      /* ignore */
    }
  }

  return {
    /** Call from a click or key handler, browsers block audio otherwise. */
    unlock(): void {
      try {
        context ??= new AudioContext();
        void context.resume().catch(() => {});
      } catch {
        context = null;
      }
    },
    tick(): void {
      const now = performance.now();
      if (now - lastTick < 70) return;
      lastTick = now;
      blip(880, 0.04, 0.04);
    },
    count(): void {
      blip(440, 0.18, 0.1);
    },
    land(): void {
      blip(523.25, 0.7, 0.16);
    },
    close(): void {
      void context?.close().catch(() => {});
      context = null;
    },
  };
}
