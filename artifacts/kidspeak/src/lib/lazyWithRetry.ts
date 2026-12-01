import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const RELOAD_STORAGE_KEY = "ks-chunk-reload-ts";
const RELOAD_COOLDOWN_MS = 10_000;

function isChunkLoadError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes("failed to fetch dynamically imported module") ||
    msg.includes("importing a module script failed") ||
    msg.includes("error loading dynamically imported module") ||
    msg.includes("loading chunk") ||
    msg.includes("chunkloaderror") ||
    err.name === "ChunkLoadError"
  );
}

/**
 * Wraps React.lazy with one automatic retry on transient failure and a guarded
 * single page reload when a stale chunk hash is requested after a new deploy.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        return await factory();
      } catch (secondErr) {
        if (typeof window !== "undefined" && isChunkLoadError(secondErr)) {
          const lastReloadRaw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
          const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
          if (!Number.isFinite(lastReload) || Date.now() - lastReload > RELOAD_COOLDOWN_MS) {
            window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(Date.now()));
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
        }
        throw secondErr;
      }
    }
  });
}
