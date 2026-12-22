import { onBeforeUnmount, ref } from 'vue';

/** Whole seconds for the big digit, 0 while nothing is counted. */
export function useCountdown() {
  const count = ref(0);
  let timer = 0;

  function stop(): void {
    window.clearTimeout(timer);
    count.value = 0;
  }

  /** Resolves at the end. After stop() it never does, so nothing runs for an abandoned draw. */
  function run(ms: number): Promise<void> {
    stop();
    const end = performance.now() + ms;
    return new Promise((resolve) => {
      const step = () => {
        const left = end - performance.now();
        count.value = Math.max(0, Math.ceil(left / 1000));
        if (count.value === 0) return resolve();
        timer = window.setTimeout(step, left - (count.value - 1) * 1000);
      };
      step();
    });
  }

  onBeforeUnmount(stop);
  return { count, run, stop };
}
