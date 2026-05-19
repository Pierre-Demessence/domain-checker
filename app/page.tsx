"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ScoreHistogram } from "@/components/score-histogram";
import {
  getCachedAt,
  getCachedResult,
  setCachedResult,
  clearCache,
  readJson,
  writeJson,
  STORAGE_KEYS,
} from "@/lib/cache";
import {
  expandDomain,
  isValidName,
  normalizeName,
  type CheckResult,
  type Pattern,
} from "@/lib/patterns";
import { scoreName, sortScored, type ScoredName } from "@/lib/scoring";
import { cn } from "@/lib/utils";

interface Settings {
  threshold: number;
  maxPriceUsdPerYear: number;
  collapsed: {
    names: boolean;
    patterns: boolean;
    settings: boolean;
    actions: boolean;
  };
}

const DEFAULT_SETTINGS: Settings = {
  threshold: 1,
  maxPriceUsdPerYear: 0,
  collapsed: {
    names: false,
    patterns: false,
    settings: false,
    actions: false,
  },
};

const SUGGESTED_PATTERNS: Array<Pick<Pattern, "prefix" | "suffix" | "tld">> = [
  { prefix: "", suffix: "", tld: "com" },
  { prefix: "", suffix: "", tld: "app" },
  { prefix: "", suffix: "", tld: "io" },
  { prefix: "", suffix: "", tld: "dev" },
  { prefix: "", suffix: "", tld: "ai" },
  { prefix: "get", suffix: "", tld: "com" },
  { prefix: "", suffix: "app", tld: "com" },
  { prefix: "use", suffix: "", tld: "com" },
];

type StatusLike =
  | CheckResult["status"]
  | "skipped"
  | "too-expensive"
  | "disabled"
  | "?";

function statusBadgeClass(status: StatusLike): string {
  switch (status) {
    case "available":
      return "border-transparent bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20";
    case "registered":
      return "border-transparent bg-red-500/20 text-red-300";
    case "too-expensive":
      return "border-transparent bg-orange-500/20 text-orange-300";
    case "dropping":
      return "border-transparent bg-amber-500/15 text-amber-300";
    case "rate-limited":
      return "border-transparent bg-orange-500/25 text-orange-200";
    case "error":
      return "border-transparent bg-rose-600/30 text-rose-200";
    case "skipped":
    case "disabled":
    case "?":
    default:
      return "border-transparent bg-zinc-700/40 text-zinc-400";
  }
}

function patternLabel(p: Pick<Pattern, "prefix" | "suffix" | "tld">): string {
  return p.prefix || p.suffix
    ? `${p.prefix}[name]${p.suffix}.${p.tld}`
    : `.${p.tld}`;
}

function makePatternId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const AUTO_RESUME_THRESHOLD_S = 30;

const NAMES_CAP = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTld(domain: string): string {
  return domain.slice(domain.lastIndexOf(".") + 1);
}

interface PausedState {
  resumeAt: number;
  remaining: string[];
  retryAfterSeconds: number;
}

export default function Page() {
  const [namesText, setNamesText] = useState("");
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [results, setResults] = useState<Map<string, CheckResult>>(new Map());
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
    errors: number;
    current: string | null;
  } | null>(null);
  const [paused, setPaused] = useState<PausedState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [nameStatusFilter, setNameStatusFilter] = useState<
    "passing" | "not-passing" | "all"
  >("passing");
  const [domainStatusFilter, setDomainStatusFilter] = useState<
    "available" | "unavailable" | "all"
  >("available");

  // Tick the clock once a second while paused so the countdown UI updates.
  useEffect(() => {
    if (!paused) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [paused]);

  useEffect(() => {
    // SSR-safe localStorage hydration: must read after mount and write the
    // result into state. This is the documented exception to
    // set-state-in-effect (see React docs: "You Might Not Need an Effect",
    // "Initializing the application" subsection).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNamesText(readJson(STORAGE_KEYS.names, ""));
    setPatterns(readJson<Pattern[]>(STORAGE_KEYS.patterns, []));
    const stored = readJson<Partial<Settings>>(STORAGE_KEYS.settings, {});
    setSettings({
      ...DEFAULT_SETTINGS,
      ...stored,
      collapsed: { ...DEFAULT_SETTINGS.collapsed, ...(stored.collapsed ?? {}) },
    });
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writeJson(STORAGE_KEYS.names, namesText);
  }, [namesText, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJson(STORAGE_KEYS.patterns, patterns);
  }, [patterns, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJson(STORAGE_KEYS.settings, settings);
  }, [settings, hydrated]);

  const nameParse = useMemo(() => {
    const seen = new Set<string>();
    const valid: string[] = [];
    const invalid: string[] = [];
    let duplicates = 0;
    for (const raw of namesText.split("\n")) {
      const trimmed = raw.trim();
      if (trimmed.length === 0) continue;
      const n = normalizeName(raw);
      if (n.length === 0 || !isValidName(n)) {
        invalid.push(trimmed);
        continue;
      }
      if (seen.has(n)) {
        duplicates++;
        continue;
      }
      seen.add(n);
      valid.push(n);
    }
    const truncated = Math.max(0, valid.length - NAMES_CAP);
    return {
      names: truncated > 0 ? valid.slice(0, NAMES_CAP) : valid,
      invalid,
      duplicates,
      truncated,
    };
  }, [namesText]);
  const normalizedNames = nameParse.names;

  const enabledPatterns = useMemo(
    () => patterns.filter((p) => p.enabled),
    [patterns],
  );

  const maxPossiblePoints = useMemo(
    () =>
      enabledPatterns.reduce(
        (sum, p) => sum + (Number.isFinite(p.points) ? p.points : 0),
        0,
      ),
    [enabledPatterns],
  );

  useEffect(() => {
    if (!hydrated) return;
    if (maxPossiblePoints < settings.threshold) {
      // Persisted-state clamp: when the user deletes patterns and the new
      // maxPossiblePoints falls below the saved threshold, write the clamped
      // value back to settings so the number input and localStorage agree.
      // Could be lifted to render-derived state, but that would lose the
      // previously-saved threshold across pattern toggles.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSettings((s) => ({ ...s, threshold: maxPossiblePoints }));
    }
  }, [maxPossiblePoints, settings.threshold, hydrated]);

  // Hydrate cached results into the table whenever names/patterns change,
  // so the user sees prior runs the moment the page loads without having to
  // click "Check all" first.
  useEffect(() => {
    if (!hydrated) return;
    // localStorage cache hydration: pull previously-saved CheckResults into
    // the in-memory Map so prior runs show up on page load. Same "sync from
    // external store" exception as the mount-hydration effect above.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResults((prev) => {
      const next = new Map(prev);
      let changed = false;
      for (const name of normalizedNames) {
        for (const pattern of patterns) {
          const d = expandDomain(name, pattern);
          if (next.has(d)) continue;
          const hit = getCachedResult(d);
          if (hit) {
            next.set(d, hit);
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [hydrated, normalizedNames, patterns]);

  const effectiveThreshold = Math.min(settings.threshold, maxPossiblePoints);

  const scored: ScoredName[] = useMemo(() => {
    if (normalizedNames.length === 0 || patterns.length === 0) return [];
    const list = normalizedNames.map((name) =>
      scoreName(name, patterns, results, {
        threshold: effectiveThreshold,
        maxPriceUsdPerYear: settings.maxPriceUsdPerYear,
      }),
    );
    return sortScored(list);
  }, [
    normalizedNames,
    patterns,
    results,
    effectiveThreshold,
    settings.maxPriceUsdPerYear,
  ]);

  const addPattern = useCallback(() => {
    setPatterns((prev) => [
      ...prev,
      {
        id: makePatternId(),
        prefix: "",
        suffix: "",
        tld: "com",
        points: 1,
        priceUsdPerYear: null,
        enabled: true,
      },
    ]);
  }, []);

  const addSuggested = useCallback(
    (suggested: Pick<Pattern, "prefix" | "suffix" | "tld">) => {
      setPatterns((prev) => [
        ...prev,
        {
          ...suggested,
          id: makePatternId(),
          points: 1,
          priceUsdPerYear: null,
          enabled: true,
        },
      ]);
    },
    [],
  );

  const updatePattern = useCallback((id: string, partial: Partial<Pattern>) => {
    setPatterns((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...partial } : p)),
    );
  }, []);

  const removePattern = useCallback((id: string) => {
    setPatterns((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const processQueue = useCallback(
    async (queue: string[], totalContext: { done: number; total: number }) => {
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
    [],
  );

  const runCheck = useCallback(async () => {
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
  }, [normalizedNames, enabledPatterns, processQueue]);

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

  const forceRecheck = useCallback(async () => {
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
  }, [scored, nameStatusFilter, domainStatusFilter, processQueue]);

  const recheckDomain = useCallback(async (domain: string) => {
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
  }, []);

  const copyMarkdown = useCallback(() => {
    if (scored.length === 0) return;
    const lines: string[] = [];
    lines.push(`| Name | Score | Status |`);
    lines.push(`| --- | --- | --- |`);
    for (const row of scored) {
      const statuses = row.breakdown
        .filter((b) => b.pattern.enabled)
        .map((b) => {
          const r = b.result;
          if (!r) return `${b.domain}: ?`;
          return `${b.domain}: ${r.status}`;
        })
        .join("<br>");
      lines.push(
        `| ${row.name} | ${row.total}/${row.maxPossible} | ${statuses} |`,
      );
    }
    void navigator.clipboard.writeText(lines.join("\n"));
  }, [scored]);

  if (!hydrated) {
    return (
      <main className="mx-auto max-w-6xl p-6">
        <h1 className="text-2xl font-semibold">Domain Checker</h1>
      </main>
    );
  }

  const suggestionsLeft = SUGGESTED_PATTERNS.filter(
    (s) =>
      !patterns.some(
        (p) =>
          p.prefix === s.prefix && p.suffix === s.suffix && p.tld === s.tld,
      ),
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Domain Checker
        </h1>
        <p className="text-muted-foreground text-sm">
          Paste candidate names, configure patterns, check availability via
          RDAP.
        </p>
      </header>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {paused ? (
        <Alert className="border-orange-500/40 bg-orange-500/10 text-orange-200">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>
              RDAP rate-limited.{" "}
              {Math.max(0, Math.ceil((paused.resumeAt - now) / 1000))}s until
              retry · {paused.remaining.length} domain
              {paused.remaining.length === 1 ? "" : "s"} remaining.
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={resumeCheck}
              disabled={running || now < paused.resumeAt}
            >
              Resume now
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setPaused(null)}
              disabled={running}
            >
              Cancel
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          className="cursor-pointer select-none"
          onClick={() =>
            setSettings((s) => ({
              ...s,
              collapsed: { ...s.collapsed, names: !s.collapsed.names },
            }))
          }
        >
          <CardTitle className="flex items-center gap-2">
            {settings.collapsed.names ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
            Names ({normalizedNames.length})
          </CardTitle>
        </CardHeader>
        {settings.collapsed.names ? null : (
          <CardContent className="space-y-2">
            <Textarea
              value={namesText}
              onChange={(e) => setNamesText(e.target.value)}
              placeholder={"eutoria\nlumicor\nyutoria"}
              spellCheck={false}
              rows={8}
              className="max-h-64 resize-y overflow-y-auto font-mono"
            />
            <p className="text-muted-foreground text-xs">
              One per line. Max {NAMES_CAP}. ASCII letters, digits, hyphens
              only.
            </p>
            {nameParse.truncated > 0 ? (
              <p className="text-xs text-amber-300">
                Showing {NAMES_CAP} of {NAMES_CAP + nameParse.truncated} valid
                names — {nameParse.truncated} ignored beyond the cap.
              </p>
            ) : null}
            {nameParse.duplicates > 0 ? (
              <p className="text-muted-foreground text-xs">
                {nameParse.duplicates} duplicate
                {nameParse.duplicates === 1 ? "" : "s"} ignored.
              </p>
            ) : null}
            {nameParse.invalid.length > 0 ? (
              <details className="text-xs">
                <summary className="cursor-pointer text-amber-300 select-none">
                  {nameParse.invalid.length} invalid line
                  {nameParse.invalid.length === 1 ? "" : "s"} ignored
                </summary>
                <ul className="text-muted-foreground mt-1 ml-4 list-disc font-mono">
                  {nameParse.invalid.slice(0, 50).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                  {nameParse.invalid.length > 50 ? (
                    <li className="list-none">
                      …and {nameParse.invalid.length - 50} more
                    </li>
                  ) : null}
                </ul>
              </details>
            ) : null}
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader
          className="cursor-pointer select-none"
          onClick={() =>
            setSettings((s) => ({
              ...s,
              collapsed: { ...s.collapsed, patterns: !s.collapsed.patterns },
            }))
          }
        >
          <CardTitle className="flex items-center gap-2">
            {settings.collapsed.patterns ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
            Patterns ({patterns.length})
          </CardTitle>
        </CardHeader>
        {settings.collapsed.patterns ? null : (
          <CardContent className="space-y-4">
            {patterns.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No patterns yet. Add one or pick a suggestion below.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">On</TableHead>
                    <TableHead>Prefix</TableHead>
                    <TableHead className="w-16">name</TableHead>
                    <TableHead>Suffix</TableHead>
                    <TableHead className="w-24">TLD</TableHead>
                    <TableHead className="w-24">Points</TableHead>
                    <TableHead>Preview</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {patterns.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Checkbox
                          checked={p.enabled}
                          onCheckedChange={(v) =>
                            updatePattern(p.id, { enabled: v === true })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={p.prefix}
                          onChange={(e) =>
                            updatePattern(p.id, { prefix: e.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground italic">
                        name
                      </TableCell>
                      <TableCell>
                        <Input
                          value={p.suffix}
                          onChange={(e) =>
                            updatePattern(p.id, { suffix: e.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={p.tld}
                          onChange={(e) =>
                            updatePattern(p.id, {
                              tld: e.target.value.replace(/^\.+/, ""),
                            })
                          }
                          placeholder="com"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          value={p.points}
                          min={0}
                          onChange={(e) =>
                            updatePattern(p.id, {
                              points: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground font-mono text-xs">
                        {patternLabel(p)}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removePattern(p.id)}
                          aria-label="Remove pattern"
                        >
                          ×
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={addPattern}>+ Add pattern</Button>
            </div>

            {suggestionsLeft.length > 0 ? (
              <details className="group">
                <summary className="text-muted-foreground cursor-pointer text-sm select-none">
                  Suggested patterns
                </summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  {suggestionsLeft.map((s, i) => (
                    <Button
                      key={i}
                      variant="outline"
                      size="sm"
                      onClick={() => addSuggested(s)}
                    >
                      + {patternLabel(s)}
                    </Button>
                  ))}
                </div>
              </details>
            ) : null}
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader
          className="cursor-pointer select-none"
          onClick={() =>
            setSettings((s) => ({
              ...s,
              collapsed: { ...s.collapsed, settings: !s.collapsed.settings },
            }))
          }
        >
          <CardTitle className="flex items-center gap-2">
            {settings.collapsed.settings ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
            Settings
          </CardTitle>
        </CardHeader>
        {settings.collapsed.settings ? null : (
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="threshold">
                  Min-points threshold (max {maxPossiblePoints})
                </Label>
                <Input
                  id="threshold"
                  type="number"
                  value={settings.threshold}
                  min={0}
                  max={maxPossiblePoints > 0 ? maxPossiblePoints : undefined}
                  onChange={(e) => {
                    const raw = Number(e.target.value) || 0;
                    const clamped =
                      maxPossiblePoints > 0
                        ? Math.min(raw, maxPossiblePoints)
                        : raw;
                    setSettings((s) => ({
                      ...s,
                      threshold: Math.max(0, clamped),
                    }));
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="maxPrice">
                  Max price USD/yr (0 = no limit)
                </Label>
                <Input
                  id="maxPrice"
                  type="number"
                  value={settings.maxPriceUsdPerYear}
                  min={0}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      maxPriceUsdPerYear: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader
          className="cursor-pointer select-none"
          onClick={() =>
            setSettings((s) => ({
              ...s,
              collapsed: { ...s.collapsed, actions: !s.collapsed.actions },
            }))
          }
        >
          <CardTitle className="flex items-center gap-2">
            {settings.collapsed.actions ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
            Actions
          </CardTitle>
        </CardHeader>
        {settings.collapsed.actions ? null : (
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={runCheck} disabled={running || paused !== null}>
                {running ? "Checking…" : "Check all"}
              </Button>
              <Button
                variant="outline"
                onClick={copyMarkdown}
                disabled={scored.length === 0}
              >
                Copy as Markdown
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  clearCache();
                  setResults(new Map());
                  setProgress(null);
                }}
              >
                Clear cache
              </Button>
              {progress ? (
                <span className="text-muted-foreground text-xs">
                  {progress.done} / {progress.total} domains
                  {progress.errors > 0
                    ? ` · ${progress.errors} error${progress.errors === 1 ? "" : "s"}`
                    : ""}
                  {progress.current ? ` · ${progress.current}…` : ""}
                </span>
              ) : null}
            </div>

            <div className="border-border/50 flex flex-wrap items-end gap-2 border-t pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="nameStatusFilter" className="text-xs">
                  Name status
                </Label>
                <Select
                  value={nameStatusFilter}
                  onValueChange={(v) =>
                    setNameStatusFilter(v as typeof nameStatusFilter)
                  }
                >
                  <SelectTrigger id="nameStatusFilter" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="passing">Passing</SelectItem>
                    <SelectItem value="not-passing">Not passing</SelectItem>
                    <SelectItem value="all">All</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="domainStatusFilter" className="text-xs">
                  Domain status
                </Label>
                <Select
                  value={domainStatusFilter}
                  onValueChange={(v) =>
                    setDomainStatusFilter(v as typeof domainStatusFilter)
                  }
                >
                  <SelectTrigger id="domainStatusFilter" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="available">Available</SelectItem>
                    <SelectItem value="unavailable">Unavailable</SelectItem>
                    <SelectItem value="all">All</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                variant="secondary"
                onClick={forceRecheck}
                disabled={running || paused !== null || scored.length === 0}
              >
                Force re-check
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Results ({scored.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {scored.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Add names + patterns and click <strong>Check all</strong>.
            </p>
          ) : (
            (() => {
              const passes = scored.filter((r) => r.passes);
              const fails = scored.filter((r) => !r.passes);
              const isUnchecked = (r: ScoredName) =>
                r.breakdown.every(
                  (b) => !b.pattern.enabled || b.result === null,
                );
              const unchecked = scored.filter(isUnchecked).length;
              const nearMiss = fails.filter(
                (r) =>
                  !isUnchecked(r) &&
                  r.total > 0 &&
                  r.total >= effectiveThreshold - 1,
              ).length;
              const hopeless = fails.length - unchecked - nearMiss;
              // Histogram bucketed by exact score 0..maxPossible.
              const maxScore = scored.reduce(
                (m, r) => Math.max(m, r.maxPossible),
                0,
              );
              const buckets = new Array<number>(maxScore + 1).fill(0);
              for (const r of scored) {
                if (isUnchecked(r)) continue;
                const i = Math.min(r.total, maxScore);
                buckets[i] = (buckets[i] ?? 0) + 1;
              }
              const totalChecked = buckets.reduce((s, c) => s + c, 0);
              return (
                <>
                  <div className="border-border/40 bg-muted/20 rounded-md border p-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
                        <span className="text-sm font-medium">
                          {scored.length} name
                          {scored.length === 1 ? "" : "s"}
                        </span>
                        <span className="text-emerald-300">
                          {passes.length} pass (≥ {effectiveThreshold} pt
                          {effectiveThreshold === 1 ? "" : "s"})
                        </span>
                        {nearMiss > 0 ? (
                          <span className="text-amber-300">
                            {nearMiss} near-miss (≥ {effectiveThreshold - 1} pt
                            {effectiveThreshold - 1 === 1 ? "" : "s"})
                          </span>
                        ) : null}
                        {hopeless > 0 ? (
                          <span className="text-muted-foreground">
                            {hopeless} below
                          </span>
                        ) : null}
                        {unchecked > 0 ? (
                          <span className="text-muted-foreground">
                            {unchecked} unchecked
                          </span>
                        ) : null}
                      </div>
                      {maxScore > 0 && totalChecked > 0 ? (
                        <div className="w-full max-w-xs sm:w-64">
                          <ScoreHistogram
                            buckets={buckets}
                            threshold={effectiveThreshold}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <details open className="group">
                    <summary className="cursor-pointer text-sm font-medium text-emerald-300 select-none marker:text-emerald-300">
                      Passes ({passes.length})
                    </summary>
                    <div className="mt-3">
                      {passes.length === 0 ? (
                        <p className="text-muted-foreground text-sm">
                          No names meet the threshold yet.
                        </p>
                      ) : (
                        <Table className="table-fixed">
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-48">Name</TableHead>
                              <TableHead className="w-32">Score</TableHead>
                              <TableHead>Patterns</TableHead>
                              <TableHead className="w-48">Trademark</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {passes.map((row) => (
                              <ResultRow
                                key={row.name}
                                row={row}
                                threshold={effectiveThreshold}
                                onRecheck={recheckDomain}
                                showTmLinks
                              />
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </div>
                  </details>

                  <details className="group">
                    <summary className="text-muted-foreground cursor-pointer text-sm font-medium select-none">
                      Below threshold ({fails.length})
                    </summary>
                    <div className="mt-3">
                      {fails.length === 0 ? (
                        <p className="text-muted-foreground text-sm">
                          Nothing below threshold.
                        </p>
                      ) : (
                        <Table className="table-fixed">
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-48">Name</TableHead>
                              <TableHead className="w-32">Score</TableHead>
                              <TableHead>Patterns</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {fails.map((row) => (
                              <ResultRow
                                key={row.name}
                                row={row}
                                threshold={effectiveThreshold}
                                onRecheck={recheckDomain}
                              />
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </div>
                  </details>
                </>
              );
            })()
          )}
        </CardContent>
      </Card>
    </main>
  );
}

function ResultRow({
  row,
  threshold,
  onRecheck,
  showTmLinks = false,
}: {
  row: ScoredName;
  threshold: number;
  onRecheck: (domain: string) => void;
  showTmLinks?: boolean;
}) {
  return (
    <TableRow>
      <TableCell className="align-top font-semibold">{row.name}</TableCell>
      <TableCell className="align-top">
        <Badge
          variant="outline"
          className={cn(
            "font-mono",
            row.passes
              ? "border-transparent bg-emerald-500/15 text-emerald-300"
              : "text-muted-foreground",
          )}
          title={`max possible: ${row.maxPossible}`}
        >
          {row.total} / {threshold}
        </Badge>
      </TableCell>
      <TableCell>
        <details className="group">
          <summary className="flex cursor-pointer flex-wrap items-center gap-1.5 select-none [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="text-muted-foreground details-open:rotate-90 size-3.5 shrink-0 transition-transform"
              aria-hidden
            />
            {row.breakdown
              .filter((b) => b.pattern.enabled)
              .map((b) => {
                const status: StatusLike =
                  b.skippedReason === "price-over-threshold"
                    ? "too-expensive"
                    : (b.result?.status ?? "?");
                const message =
                  b.result?.status === "error" && b.result.message
                    ? ` — ${b.result.message}`
                    : "";
                return (
                  <Badge
                    key={b.pattern.id}
                    variant="outline"
                    className={cn(
                      "font-mono text-xs",
                      statusBadgeClass(status),
                    )}
                    title={`${b.domain} — ${status}${message}`}
                  >
                    {patternLabel(b.pattern)}
                  </Badge>
                );
              })}
          </summary>
          <Table className="mt-3">
            <TableBody>
              {row.breakdown.map((b) => {
                const cachedAt = getCachedAt(b.domain);
                const status: StatusLike = !b.pattern.enabled
                  ? "disabled"
                  : b.skippedReason === "price-over-threshold"
                    ? "too-expensive"
                    : (b.result?.status ?? "?");
                return (
                  <TableRow key={b.pattern.id}>
                    <TableCell className="font-mono">{b.domain}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn("font-mono", statusBadgeClass(status))}
                      >
                        {b.pattern.enabled
                          ? (b.result?.status ?? "—")
                          : "disabled"}
                      </Badge>
                      {b.result?.status === "error" && b.result.message ? (
                        <span className="text-muted-foreground ml-2 text-xs">
                          {b.result.message}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {b.result?.priceUsdPerYear !== null &&
                      b.result?.priceUsdPerYear !== undefined
                        ? `$${b.result.priceUsdPerYear.toFixed(2)}/yr`
                        : ""}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {cachedAt ? new Date(cachedAt).toLocaleString() : ""}
                    </TableCell>
                    <TableCell>
                      {b.pattern.enabled ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onRecheck(b.domain)}
                        >
                          Re-check
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </details>
      </TableCell>
      {showTmLinks ? (
        <TableCell className="align-top">
          <TrademarkLinks name={row.name} />
        </TableCell>
      ) : null}
    </TableRow>
  );
}

function TrademarkLinks({ name }: { name: string }) {
  const q = encodeURIComponent(name);
  const onClick = (url: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(name).catch(() => {});
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };
  return (
    <div className="flex flex-nowrap gap-1 text-xs font-normal">
      <button
        type="button"
        onClick={() => onClick(`https://tmsearch.uspto.gov/`)}
        className="border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground inline-flex items-center gap-1 rounded border px-1.5 py-0.5"
        title={`Open USPTO TMSearch (name "${name}" copied to clipboard — paste it in the search box)`}
      >
        USPTO
        <ExternalLink className="size-3" />
      </button>
      <button
        type="button"
        onClick={() =>
          onClick(
            `https://www.tmdn.org/tmview/#/tmview/results?page=1&pageSize=30&criteria=C&basicSearch=${q}`,
          )
        }
        className="border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground inline-flex items-center gap-1 rounded border px-1.5 py-0.5"
        title={`Search TMview for "${name}" — covers US + EU + ~80 offices (also copies name to clipboard)`}
      >
        TMview
        <ExternalLink className="size-3" />
      </button>
    </div>
  );
}
