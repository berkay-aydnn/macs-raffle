import { ref } from 'vue';
import type { User } from '@macs/shared';
import { api } from './api.ts';

export const user = ref<User | null>(null);
let loaded: Promise<void> | null = null;

/** Loads the current user once. A failed request is retried on the next navigation. */
export function loadUser(): Promise<void> {
  loaded ??= api<{ user: User | null }>('/auth/me').then(
    (result) => {
      user.value = result.user;
    },
    () => {
      loaded = null;
    },
  );
  return loaded;
}
export async function login(username: string, password: string): Promise<void> {
  const result = await api<{ user: User }>('/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  user.value = result.user;
  loaded = Promise.resolve();
}
export async function logout(): Promise<void> {
  await api('/auth/logout', { method: 'POST' });
  user.value = null;
}
