'use client';

import { toast } from 'sonner';
import type { StateStorage } from 'zustand/middleware';
import {
  APP_STATE_STORE_NAMES,
  type AppStateStoreName,
} from './appStateStoreNames';

export type RuntimeStorageConfig =
  | { mode: 'browser' }
  | { mode: 'sqlite'; empty: boolean };

type StoreRecord = { version: number; json: string | null };
type HydrationListener = () => void;

interface AppStateAdapter extends StateStorage {
  cancelDebounce: () => void;
  clearPending: () => void;
  markHydrated: (hydrated: boolean) => void;
  resumePending: () => void;
  waitForInFlight: () => Promise<void>;
}

const adapters = new Map<AppStateStoreName, AppStateAdapter>();
const completedHydrations = new Set<AppStateStoreName>();
const hydrationErrors = new Map<AppStateStoreName, string>();
const hydrationListeners = new Set<HydrationListener>();

let storageConfigPromise: Promise<RuntimeStorageConfig> | null = null;
let hydrationStatus: 'loading' | 'ready' | 'error' = 'loading';
let hydrationError: string | null = null;
let writesPaused = false;

function notifyHydrationListeners(): void {
  for (const listener of hydrationListeners) listener();
}

export function subscribeToAppStorage(listener: HydrationListener): () => void {
  hydrationListeners.add(listener);
  return () => hydrationListeners.delete(listener);
}

export function getAppStorageHydrationStatus(): 'loading' | 'ready' | 'error' {
  return hydrationStatus;
}

export function getAppStorageHydrationError(): string | null {
  return hydrationError;
}

export function beginAppStorageHydration(): void {
  storageConfigPromise = null;
  completedHydrations.clear();
  hydrationErrors.clear();
  hydrationStatus = 'loading';
  hydrationError = null;
  for (const adapter of adapters.values()) adapter.markHydrated(false);
  notifyHydrationListeners();
}

export function markAppStoreHydrated(
  storeName: AppStateStoreName,
  error?: unknown,
): void {
  const adapter = adapters.get(storeName);
  if (error) {
    const message = error instanceof Error ? error.message : 'Storage hydration failed.';
    hydrationErrors.set(storeName, message);
    adapter?.markHydrated(false);
  } else {
    hydrationErrors.delete(storeName);
    completedHydrations.add(storeName);
    adapter?.markHydrated(true);
  }

  if (hydrationErrors.size > 0) {
    hydrationStatus = 'error';
    hydrationError = [...hydrationErrors.values()][0];
  } else if (completedHydrations.size === APP_STATE_STORE_NAMES.length) {
    hydrationStatus = 'ready';
    hydrationError = null;
  } else {
    hydrationStatus = 'loading';
    hydrationError = null;
  }
  notifyHydrationListeners();
}

export async function getRuntimeStorageConfig(): Promise<RuntimeStorageConfig> {
  if (!storageConfigPromise) {
    storageConfigPromise = fetch('/api/state', { cache: 'no-store' }).then(
      async (response) => {
        const body: unknown = await response.json();
        if (!response.ok) {
          const message =
            typeof body === 'object' &&
            body !== null &&
            'error' in body &&
            typeof body.error === 'string'
              ? body.error
              : 'Unable to initialize app storage.';
          throw new Error(message);
        }

        if (
          typeof body !== 'object' ||
          body === null ||
          !('mode' in body) ||
          (body.mode !== 'browser' && body.mode !== 'sqlite')
        ) {
          throw new Error('The server returned an invalid storage mode.');
        }

        if (body.mode === 'sqlite') {
          if (!('empty' in body) || typeof body.empty !== 'boolean') {
            throw new Error('The server returned an invalid SQLite storage status.');
          }
          return { mode: 'sqlite', empty: body.empty };
        }
        return { mode: 'browser' };
      },
    );
  }
  return storageConfigPromise;
}

function getStoreRecord(storeName: AppStateStoreName): Promise<StoreRecord> {
  return fetch(`/api/state/${encodeURIComponent(storeName)}`, {
    cache: 'no-store',
  }).then(async (response) => {
    const body: unknown = await response.json();
    if (!response.ok) {
      const message =
        typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof body.error === 'string'
          ? body.error
          : 'Unable to load shared app data.';
      throw new Error(message);
    }

    if (
      typeof body !== 'object' ||
      body === null ||
      !('version' in body) ||
      typeof body.version !== 'number' ||
      !Number.isInteger(body.version) ||
      body.version < 0 ||
      !('json' in body) ||
      (body.json !== null && typeof body.json !== 'string')
    ) {
      throw new Error('The server returned invalid store data.');
    }
    return { version: body.version, json: body.json };
  });
}

function createAdapter(storeName: AppStateStoreName): AppStateAdapter {
  let version = 0;
  let hydrated = false;
  let pendingValue: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | null = null;
  let conflict = false;
  let notifiedOfSaveError = false;

  function showSaveError(message: string): void {
    if (notifiedOfSaveError) return;
    notifiedOfSaveError = true;
    toast.error('Could not save shared data', {
      description: `${message} Your latest changes remain in this tab and were not replaced.`,
    });
  }

  async function flush(): Promise<void> {
    if (inFlight) return inFlight;
    if (!hydrated || writesPaused || conflict || pendingValue === undefined) return;

    inFlight = (async () => {
      while (
        hydrated &&
        !writesPaused &&
        !conflict &&
        pendingValue !== undefined
      ) {
        const outgoing = pendingValue;
        pendingValue = undefined;

        try {
          const response = await fetch(`/api/state/${encodeURIComponent(storeName)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version, json: outgoing }),
          });

          if (response.status === 409) {
            pendingValue = pendingValue ?? outgoing;
            conflict = true;
            try {
              await getStoreRecord(storeName);
            } catch {
              showSaveError(
                'A concurrent edit was detected, but the latest server copy could not be fetched.',
              );
              return;
            }
            toast.error('Shared data changed on another device', {
              description:
                'The latest server copy was fetched. Your local edits remain unsaved in this tab; writes are paused to avoid overwriting the other device.',
            });
            return;
          }

          const body: unknown = await response.json();
          if (!response.ok) {
            const message =
              typeof body === 'object' &&
              body !== null &&
              'error' in body &&
              typeof body.error === 'string'
                ? body.error
                : 'The server rejected the update.';
            pendingValue = pendingValue ?? outgoing;
            showSaveError(message);
            return;
          }

          if (
            typeof body !== 'object' ||
            body === null ||
            !('version' in body) ||
            typeof body.version !== 'number' ||
            !Number.isInteger(body.version)
          ) {
            pendingValue = pendingValue ?? outgoing;
            showSaveError('The server returned an invalid save response.');
            return;
          }

          version = body.version;
          notifiedOfSaveError = false;
        } catch (error) {
          pendingValue = pendingValue ?? outgoing;
          showSaveError(
            error instanceof Error ? error.message : 'The storage request failed.',
          );
          return;
        }
      }
    })();

    try {
      await inFlight;
    } finally {
      inFlight = null;
    }
  }

  function scheduleFlush(): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, 250);
  }

  return {
    async getItem(name) {
      const config = await getRuntimeStorageConfig();
      if (config.mode === 'browser') return localStorage.getItem(name);

      const record = await getStoreRecord(storeName);
      version = record.version;
      return record.json;
    },

    async setItem(name, value) {
      if (writesPaused) return;
      const config = await getRuntimeStorageConfig();
      if (writesPaused || !hydrated) return;

      if (config.mode === 'browser') {
        localStorage.setItem(name, value);
        return;
      }

      pendingValue = value;
      if (hydrated) scheduleFlush();
    },

    async removeItem(name) {
      const config = await getRuntimeStorageConfig();
      if (config.mode === 'browser') {
        localStorage.removeItem(name);
        return;
      }

      if (timer) clearTimeout(timer);
      timer = undefined;
      pendingValue = undefined;
      await inFlight;
      const response = await fetch(`/api/state/${encodeURIComponent(storeName)}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        throw new Error('Could not remove shared app data.');
      }
      version = 0;
      conflict = false;
    },

    cancelDebounce() {
      if (timer) clearTimeout(timer);
      timer = undefined;
    },

    clearPending() {
      pendingValue = undefined;
      version = 0;
      conflict = false;
      notifiedOfSaveError = false;
    },

    markHydrated(value) {
      hydrated = value;
      if (hydrated && pendingValue !== undefined) scheduleFlush();
    },

    resumePending() {
      if (hydrated && pendingValue !== undefined && !conflict) scheduleFlush();
    },

    async waitForInFlight() {
      await inFlight;
    },
  };
}

export function createAppStateStorage(storeName: AppStateStoreName): StateStorage {
  let adapter = adapters.get(storeName);
  if (!adapter) {
    adapter = createAdapter(storeName);
    adapters.set(storeName, adapter);
  }
  return adapter;
}

export async function clearSqliteStateAndReset(
  resetStores: () => void,
): Promise<void> {
  const config = await getRuntimeStorageConfig();
  if (config.mode !== 'sqlite') {
    throw new Error('SQLite storage is not enabled.');
  }

  writesPaused = true;
  for (const adapter of adapters.values()) adapter.cancelDebounce();
  try {
    await Promise.all(
      [...adapters.values()].map((adapter) => adapter.waitForInFlight()),
    );

    const response = await fetch('/api/state', { method: 'DELETE' });
    if (!response.ok) {
      const body: unknown = await response.json();
      const message =
        typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof body.error === 'string'
          ? body.error
          : 'Could not clear SQLite data.';
      throw new Error(message);
    }

    for (const adapter of adapters.values()) adapter.clearPending();
    resetStores();
  } catch (error) {
    for (const adapter of adapters.values()) adapter.resumePending();
    throw error;
  } finally {
    writesPaused = false;
  }
}
