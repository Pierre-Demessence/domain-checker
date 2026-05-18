import type { CacheEntry, CheckResult } from "./patterns";

const CACHE_KEY = "domain-checker:cache:v1";
const SETTINGS_KEY = "domain-checker:settings:v1";
const PATTERNS_KEY = "domain-checker:patterns:v1";
const NAMES_KEY = "domain-checker:names:v1";

type CacheShape = Record<string, CacheEntry>;

function readCache(): CacheShape {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    return parsed as CacheShape;
  } catch {
    return {};
  }
}

function writeCache(cache: CacheShape): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Quota exceeded or storage disabled — silently no-op.
  }
}

export function getCachedResult(
  domain: string,
  ttlMs: number,
): CheckResult | null {
  const cache = readCache();
  const entry = cache[domain];
  if (!entry) return null;
  if (Date.now() - entry.checkedAt > ttlMs) return null;
  return { domain: entry.domain, status: entry.status, priceUsdPerYear: entry.priceUsdPerYear, message: entry.message };
}

export function setCachedResult(result: CheckResult): void {
  // Don't cache transient errors; let the user retry.
  if (result.status === "error") return;
  const cache = readCache();
  cache[result.domain] = { ...result, checkedAt: Date.now() };
  writeCache(cache);
}

export function clearCache(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(CACHE_KEY);
}

export function getCachedAt(domain: string): number | null {
  const cache = readCache();
  return cache[domain]?.checkedAt ?? null;
}

export function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export const STORAGE_KEYS = {
  settings: SETTINGS_KEY,
  patterns: PATTERNS_KEY,
  names: NAMES_KEY,
} as const;
