import type { EventDetail, ImportReport, ReadinessCode } from '@macs/shared';
import { ref, watch, type Ref } from 'vue';
import { ApiError } from '../../lib/api.ts';

export const steps = [
  { key: 'katilimcilar', label: 'Katılımcılar' },
  { key: 'oduller', label: 'Ödüller' },
  { key: 'kontrol', label: 'Son kontrol' },
] as const;

export type Step = (typeof steps)[number]['key'];

export const issueSteps: Record<ReadinessCode, Step> = {
  REGISTRATION_OPEN: 'katilimcilar',
  NO_PARTICIPANTS: 'katilimcilar',
  AMBIGUOUS_NAMES: 'katilimcilar',
  NO_PRIZES: 'oduller',
  TOO_MANY_WINNERS: 'oduller',
};

export type ChangeEvent = (
  suffix: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
) => Promise<EventDetail>;

export type ImportParticipants = (text: string, dryRun: boolean) => Promise<ImportReport>;

export function useFormError() {
  const error = ref('');
  const fields = ref<Record<string, string>>({});

  function clearError() {
    error.value = '';
    fields.value = {};
  }

  function showError(cause: unknown) {
    if (cause instanceof ApiError) {
      error.value = cause.message;
      fields.value = cause.fields;
    } else {
      error.value = 'İşlem tamamlanamadı. Tekrar deneyin.';
    }
  }

  return { error, fields, clearError, showError };
}

export function useDebouncedSearch(search: Ref<string>) {
  const query = ref(search.value.trim());
  watch(search, (value, _, onCleanup) => {
    const timer = setTimeout(() => {
      query.value = value.trim();
    }, 250);
    onCleanup(() => clearTimeout(timer));
  });
  return query;
}
