import {
  useCallback,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import { getCachedResult, setCachedResult } from "./cache";
import { expandDomain, type CheckResult, type Pattern } from "./patterns";
import type { ScoredName } from "./scoring";

export interface PausedState {
  resumeAt: number;
  remaining: string[];
  retryAfterSeconds: number;
}

export interface ProgressState {
  done: number;
  total: number;
  errors: number;
  current: string | null;
}

const AUTO_RESUME_THRESHOLD_S = 30;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTld(domain: string): string {
  return domain.slice(domain.lastIndexOf(".") + 1);
}

export interface NameStatusFilter {
  value: "passing" | "not-passing" | "all";
}
export interface DomainStatusFilter {
  value: "available" | "unavailable" | "all";
}

export interface UseCheckQueueReturn {
  running: boolean;
  progress: ProgressState | null;
  paused: PausedState | null;
  error: string | null;
  setError: Dispatch<SetStateAction<string | null>>;
  setPaused: Dispatch<SetStateAction<PausedState | null>>;
  setProgress: Dispatch<SetStateAction<ProgressState | null>>;
  runCheck: (args: {
    normalizedNames: string[];
    enabledPatterns: Pattern[];
  }) => Promise<void>;
  resumeCheck: () => Promise<void>;
  forceRecheck: (args: {
    scored: ScoredName[];
    nameStatusFilter: NameStatusFilter["value"];
    domainStatusFilter: DomainStatusFilter["value"];
  }) => Promise<void>;
  recheckDomain: (domain: string) => Promise<void>;
}

export function useCheckQueue(
  setResults: Dispatch<SetStateAction<Map<string, CheckResult>>>,
): UseCheckQueueReturn {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [paused, setPaused] = useState<PausedState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const processQueue = useCallback(
    async (
      queue: string[],
      totalContext: { done: number; total: number },
    ): Promise<void> => {
      setError(null);
      setRunning(true);
      setProgress({
        done: totalContext.done,
        total: totalContext.total,
        errors: 0,
        current: null,
      });

      // Fire pricing fetch in parallel with the RDAP loop. Result is the
      // full TLD -> USD/year map (Porkbun if enabled, else static fallback).
      let pricingMap: Record<string, number> | null = null;
      const pricingPromise: Promise<Record<string, number>> = fetch(
        "/api/pricing",
      )
        .then((r) => r.json() as Promise<{ prices: Record<string, number> }>)
        .then((j) => {
          pricingMap = j.prices;
          // Backfill prices for any already-resolved `available` entries.
          setResults((prev) => {
            const next = new Map(prev);
            for (const [d, r] of next) {
              if (r.status === "available" && r.priceUsdPerYear === null) {
                const price = j.prices[extractTld(d)] ?? null;
                if (price !== null) {
                  const updated = { ...r, priceUsdPerYear: price };
                  next.set(d, updated);
                  setCachedResult(updated);
                }
              }
            }
            return next;
          });
          return j.prices;
        })
        .catch(() => ({}) as Record<string, number>);

      let errorCount = 0;

      try {
        for (let i = 0; i < queue.length; i++) {
          const domain = queue[i]!;
          setProgress((prev) => (prev ? { ...prev, current: domain } : prev));

          let result: CheckResult;
          try {
            const response = await fetch("/api/check", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ domain }),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const json = (await response.json()) as { result: CheckResult };
            if (!json.result) throw new Error("empty response");
            result = json.result;
          } catch (e) {
            const message = e instanceof Error ? e.message : "fetch failed";
            result = {
              domain,
              status: "error",
              priceUsdPerYear: null,
              message,
            };
          }

          if (result.status === "rate-limited") {
            const wait = result.retryAfterSeconds ?? 60;
            if (wait <= AUTO_RESUME_THRESHOLD_S) {
              setProgress((prev) =>
                prev
                  ? { ...prev, current: `${domain} — waiting ${wait}s…` }
                  : prev,
              );
              await sleep(wait * 1000);
              i--; // retry same domain
              continue;
            }
            setPaused({
              resumeAt: Date.now() + wait * 1000,
              remaining: queue.slice(i),
              retryAfterSeconds: wait,
            });
            return;
          }

          // Enrich `available` results with price from the parallel fetch.
          if (result.status === "available") {
            const tld = extractTld(domain);
            const price =
              pricingMap?.[tld] ?? (await pricingPromise)[tld] ?? null;
            result = { ...result, priceUsdPerYear: price };
          }

          if (result.status === "error") errorCount++;

          setResults((prev) => {
            const next = new Map(prev);
            next.set(domain, result);
            setCachedResult(result);
            return next;
          });
          setProgress((prev) =>
            prev
              ? {
                  ...prev,
                  done: prev.done + 1,
                  errors: errorCount,
                  current: null,
                }
              : prev,
          );
        }
        setPaused(null);
      } finally {
        setRunning(false);
      }
    },
    [setResults],
  );

  const runCheck = useCallback(
    async ({
      normalizedNames,
      enabledPatterns,
    }: {
      normalizedNames: string[];
      enabledPatterns: Pattern[];
    }) => {
      setError(null);
      if (normalizedNames.length === 0) {
        setError("No valid names to check.");
        return;
      }
      if (enabledPatterns.length === 0) {
        setError("No enabled patterns. Add at least one pattern.");
        return;
      }

      const allDomains: string[] = [];
      const seen = new Set<string>();
      for (const name of normalizedNames) {
        for (const pattern of enabledPatterns) {
          const d = expandDomain(name, pattern);
          if (!seen.has(d)) {
            seen.add(d);
            allDomains.push(d);
          }
        }
      }

      const cached = new Map<string, CheckResult>();
      const toFetch: string[] = [];
      for (const domain of allDomains) {
        const hit = getCachedResult(domain);
        if (hit) cached.set(domain, hit);
        else toFetch.push(domain);
      }

      setResults((prev) => {
        const next = new Map(prev);
        for (const [domain, result] of cached) next.set(domain, result);
        return next;
      });

      if (toFetch.length === 0) {
        setProgress({
          done: allDomains.length,
          total: allDomains.length,
          errors: 0,
          current: null,
        });
        return;
      }

      await processQueue(toFetch, {
        done: cached.size,
        total: allDomains.length,
      });
    },
    [processQueue, setResults],
  );

  const resumeCheck = useCallback(async () => {
    if (!paused) return;
    const remaining = paused.remaining;
    setPaused(null);
    const currentProgress = progress;
    await processQueue(remaining, {
      done: currentProgress?.done ?? 0,
      total: currentProgress?.total ?? remaining.length,
    });
  }, [paused, progress, processQueue]);

  const forceRecheck = useCallback(
    async ({
      scored,
      nameStatusFilter,
      domainStatusFilter,
    }: {
      scored: ScoredName[];
      nameStatusFilter: NameStatusFilter["value"];
      domainStatusFilter: DomainStatusFilter["value"];
    }) => {
      setError(null);
      const matchesName = (row: ScoredName): boolean => {
        switch (nameStatusFilter) {
          case "passing":
            return row.passes;
          case "not-passing":
            return !row.passes;
          case "all":
            return true;
        }
      };
      const matchesDomain = (
        status: CheckResult["status"] | undefined,
      ): boolean => {
        if (!status) return false; // never-checked rows: skip (use Check all)
        switch (domainStatusFilter) {
          case "available":
            return status === "available";
          case "unavailable":
            return status !== "available";
          case "all":
            return true;
        }
      };
      const toFetch: string[] = [];
      const seen = new Set<string>();
      for (const row of scored) {
        if (!matchesName(row)) continue;
        for (const b of row.breakdown) {
          if (!b.pattern.enabled) continue;
          if (!matchesDomain(b.result?.status)) continue;
          if (seen.has(b.domain)) continue;
          seen.add(b.domain);
          toFetch.push(b.domain);
        }
      }
      if (toFetch.length === 0) {
        setError("Nothing matches the current filters.");
        return;
      }
      await processQueue(toFetch, { done: 0, total: toFetch.length });
    },
    [processQueue],
  );

  const recheckDomain = useCallback(
    async (domain: string) => {
      setError(null);
      try {
        const response = await fetch("/api/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ domain }),
        });
        if (!response.ok) throw new Error(`API HTTP ${response.status}`);
        const json = (await response.json()) as { result: CheckResult };
        let result = json.result;
        if (result.status === "rate-limited") {
          setError(
            `Rate-limited by RDAP, retry in ${result.retryAfterSeconds ?? 60}s.`,
          );
          return;
        }
        if (result.status === "available") {
          try {
            const pr = await fetch("/api/pricing");
            const pj = (await pr.json()) as { prices: Record<string, number> };
            const price = pj.prices[extractTld(domain)] ?? null;
            result = { ...result, priceUsdPerYear: price };
          } catch {
            // pricing enrichment is best-effort
          }
        }
        setResults((prev) => {
          const next = new Map(prev);
          next.set(result.domain, result);
          setCachedResult(result);
          return next;
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Re-check failed");
      }
    },
    [setResults],
  );

  return {
    running,
    progress,
    paused,
    error,
    setError,
    setPaused,
    setProgress,
    runCheck,
    resumeCheck,
    forceRecheck,
    recheckDomain,
  };
}
