import type { EventDetail } from '@macs/shared';
import { onBeforeUnmount, onMounted } from 'vue';
import { api } from '../../lib/api.ts';

const EVERY_MS = 3000;

/** Keeps the count fresh while people register on their phones. A failure is reported and tried again next round. */
export function useEventRefresh(
  id: string,
  wanted: () => boolean,
  accept: (event: EventDetail) => void,
  failed?: (cause: unknown) => void,
): void {
  const controller = new AbortController();
  let timer = 0;

  async function refresh(): Promise<void> {
    if (wanted() && !document.hidden) {
      try {
        const { event } = await api<{ event: EventDetail }>(`/events/${encodeURIComponent(id)}`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted && wanted()) accept(event);
      } catch (cause) {
        if (!controller.signal.aborted) failed?.(cause);
      }
    }
    if (!controller.signal.aborted) timer = window.setTimeout(refresh, EVERY_MS);
  }

  onMounted(() => {
    timer = window.setTimeout(refresh, EVERY_MS);
  });
  onBeforeUnmount(() => {
    controller.abort();
    window.clearTimeout(timer);
  });
}
