import React, { lazy, type ComponentType } from 'react';

const RELOAD_STORAGE_KEY = 'dd_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : String(error);
  const lower = message.toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('loading chunk') ||
    lower.includes('chunkloaderror') ||
    lower.includes('unable to preload css')
  );
}

export async function clearAppCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          try {
            await reg.update();
          } catch {
            // ignore update errors when offline
          }
        })
      );
    }
  } catch {
    // ignore cache cleanup failures
  }
}

export function reloadOnceOnChunkError(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReloadRaw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
    const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
    const now = Date.now();
    if (!Number.isFinite(lastReload) || now - lastReload > RELOAD_COOLDOWN_MS) {
      window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
      void clearAppCaches().finally(() => {
        window.location.reload();
      });
      return true;
    }
  } catch {
    // sessionStorage unavailable (e.g. strict privacy mode)
  }
  return false;
}

export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstError) {
      if (!isChunkLoadError(firstError)) {
        throw firstError;
      }

      // Brief retry for transient mobile network hiccups
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        return await importer();
      } catch (secondError) {
        if (isChunkLoadError(secondError) && reloadOnceOnChunkError()) {
          // Keep Suspense fallback mounted while browser reloads fresh index.html
          return new Promise<{ default: T }>(() => {});
        }
        throw secondError;
      }
    }
  });
}

export function lazyNamed<M extends Record<string, any>, K extends keyof M>(
  importer: () => Promise<M>,
  exportName: K
): React.LazyExoticComponent<M[K]> {
  return lazyWithRetry(() =>
    importer().then((mod) => ({
      default: mod[exportName],
    }))
  );
}
