/**
 * Safe storage utility wrapping window.localStorage in try/catch blocks
 * with an automatic in-memory Map fallback for Incognito mode, sandboxed
 * iframes, or restricted/quota-exceeded browser environments.
 */

const memoryFallback = new Map<string, string>();
const memoryOnlyKeys = new Set<string>();

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

export function safeGetItem(key: string): string | null {
  if (memoryOnlyKeys.has(key)) {
    return memoryFallback.has(key) ? (memoryFallback.get(key) ?? null) : null;
  }
  const storage = getStorage();
  if (storage) {
    try {
      const value = storage.getItem(key);
      if (value !== null) {
        memoryFallback.set(key, value);
        return value;
      }
    } catch {
      // Fall back to in-memory store on SecurityError / access restrictions
    }
  }
  return memoryFallback.has(key) ? (memoryFallback.get(key) ?? null) : null;
}

export function safeSetItem(key: string, value: string): void {
  memoryFallback.set(key, value);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(key, value);
      memoryOnlyKeys.delete(key);
      return;
    } catch {
      // QuotaExceededError / SecurityError: preserve latest value in memory
    }
  }
  memoryOnlyKeys.add(key);
}

export function safeRemoveItem(key: string): void {
  memoryFallback.delete(key);
  memoryOnlyKeys.delete(key);
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  }
}

export function safeGetNumber(key: string, fallback: number): number {
  const raw = safeGetItem(key);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function safeSetNumber(key: string, value: number): void {
  if (!Number.isFinite(value)) return;
  safeSetItem(key, String(value));
}

export function safeGetBool(key: string, fallback: boolean): boolean {
  const raw = safeGetItem(key);
  if (raw === null) return fallback;
  return raw === 'true';
}

export function safeSetBool(key: string, value: boolean): void {
  safeSetItem(key, String(value));
}
