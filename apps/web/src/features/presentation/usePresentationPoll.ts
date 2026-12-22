import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { PresentationState } from '@macs/shared';
import { api, ApiError } from '../../lib/api.ts';
import { nextPollDelay, tokenFromHash } from './polling.ts';

/** Read-only polling of the projector state: one request at a time, paused while hidden. */
export function usePresentationPoll(eventId: string, apply: (state: PresentationState) => void) {
  const invalid = ref(false);
  const offline = ref(false);
  const storageKey = `macs:presentation:${eventId}`;
  let token: string | null = null;
  let timer = 0;
  let failures = 0;
  let inflight: AbortController | null = null;
  let stopped = false;
  let last: PresentationState | null = null;

  function readToken(): string | null {
    const fromLink = tokenFromHash(window.location.hash);
    try {
      if (fromLink) window.sessionStorage.setItem(storageKey, fromLink);
      return fromLink ?? window.sessionStorage.getItem(storageKey);
    } catch {
      return fromLink;
    }
  }

  async function poll(): Promise<void> {
    window.clearTimeout(timer);
    if (stopped || inflight || invalid.value || document.hidden) return;
    const request = new AbortController();
    inflight = request;
    try {
      const state = await api<PresentationState>(`/presentation/${eventId}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: request.signal,
        timeoutMs: 8000,
      });
      if (stopped || request.signal.aborted) return;
      if (!state?.phase) throw new ApiError('NETWORK', 'Eksik yanıt', 0);
      failures = 0;
      offline.value = false;
      last = state;
      apply(state);
    } catch (error) {
      if (stopped || request.signal.aborted) return;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        invalid.value = true;
      } else {
        failures += 1;
        offline.value = true;
      }
    } finally {
      if (inflight === request) {
        inflight = null;
        if (!stopped && !invalid.value) {
          timer = window.setTimeout(poll, nextPollDelay(last, failures));
        }
      }
    }
  }

  function start(): void {
    inflight?.abort();
    inflight = null;
    token = readToken();
    failures = 0;
    invalid.value = !token;
    void poll();
  }
  const wake = () => void poll();

  onMounted(() => {
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('hashchange', start);
    start();
  });
  onBeforeUnmount(() => {
    stopped = true;
    window.clearTimeout(timer);
    inflight?.abort();
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
    window.removeEventListener('hashchange', start);
  });

  return { invalid, offline };
}
