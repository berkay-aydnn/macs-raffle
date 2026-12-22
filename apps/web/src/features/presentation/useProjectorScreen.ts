import { onBeforeUnmount, onMounted, ref } from 'vue';

const IDLE_MS = 3000;

/** Fullscreen, pointer idleness and the screen wake lock for an unattended projector. */
export function useProjectorScreen() {
  const fullscreen = ref(false);
  const still = ref(false);
  const canFullscreen = ref(false);
  let timer = 0;
  let lock: WakeLockSentinel | null = null;
  let gone = false;

  function moved(): void {
    still.value = false;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => (still.value = true), IDLE_MS);
  }
  async function keepAwake(): Promise<void> {
    if (document.hidden || (lock && !lock.released)) return;
    try {
      const next = await navigator.wakeLock.request('screen');
      if (gone) void next.release();
      else lock = next;
    } catch {
      /* unsupported or refused: the screen may dim */
    }
  }
  const sync = () => (fullscreen.value = !!document.fullscreenElement);
  const visible = () => void keepAwake();
  function enterFullscreen(): void {
    void document.documentElement.requestFullscreen().catch(() => {});
    void keepAwake();
  }

  onMounted(() => {
    canFullscreen.value = !!document.fullscreenEnabled;
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerdown', moved);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('visibilitychange', visible);
    sync();
    moved();
    void keepAwake();
  });
  onBeforeUnmount(() => {
    gone = true;
    window.clearTimeout(timer);
    window.removeEventListener('pointermove', moved);
    window.removeEventListener('pointerdown', moved);
    document.removeEventListener('fullscreenchange', sync);
    document.removeEventListener('visibilitychange', visible);
    void lock?.release().catch(() => {});
  });

  return { fullscreen, still, canFullscreen, enterFullscreen };
}
