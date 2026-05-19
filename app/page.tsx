"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { ActionsCard } from "@/components/cards/actions-card";
import { NamesCard } from "@/components/cards/names-card";
import { PatternsCard } from "@/components/cards/patterns-card";
import { ResultsCard } from "@/components/cards/results-card";
import { SettingsCard } from "@/components/cards/settings-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  clearCache,
  getCachedResult,
  readJson,
  STORAGE_KEYS,
  writeJson,
} from "@/lib/cache";
import {
  useCheckQueue,
  type DomainStatusFilter,
  type NameStatusFilter,
} from "@/lib/check-queue";
import {
  expandDomain,
  isValidName,
  normalizeName,
  type CheckResult,
  type Pattern,
} from "@/lib/patterns";
import { scoreName, sortScored, type ScoredName } from "@/lib/scoring";
import {
  DEFAULT_SETTINGS,
  makePatternId,
  NAMES_CAP,
  SUGGESTED_PATTERNS,
  type Settings,
} from "@/lib/settings";

export default function Page() {
  const [namesText, setNamesText] = useState("");
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [results, setResults] = useState<Map<string, CheckResult>>(new Map());
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [nameStatusFilter, setNameStatusFilter] =
    useState<NameStatusFilter["value"]>("passing");
  const [domainStatusFilter, setDomainStatusFilter] =
    useState<DomainStatusFilter["value"]>("available");

  const {
    running,
    progress,
    paused,
    error,
    setPaused,
    setProgress,
    runCheck,
    resumeCheck,
    forceRecheck,
    recheckDomain,
  } = useCheckQueue(setResults);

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

  const onRunCheck = useCallback(() => {
    void runCheck({ normalizedNames, enabledPatterns });
  }, [runCheck, normalizedNames, enabledPatterns]);

  const onForceRecheck = useCallback(() => {
    void forceRecheck({ scored, nameStatusFilter, domainStatusFilter });
  }, [forceRecheck, scored, nameStatusFilter, domainStatusFilter]);

  const onClearCache = useCallback(() => {
    clearCache();
    setResults(new Map());
    setProgress(null);
  }, [setProgress]);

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
              onClick={() => void resumeCheck()}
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

      <NamesCard
        namesText={namesText}
        setNamesText={setNamesText}
        settings={settings}
        setSettings={setSettings}
        nameParse={nameParse}
        normalizedNamesCount={normalizedNames.length}
      />

      <PatternsCard
        patterns={patterns}
        settings={settings}
        setSettings={setSettings}
        addPattern={addPattern}
        addSuggested={addSuggested}
        updatePattern={updatePattern}
        removePattern={removePattern}
        suggestionsLeft={suggestionsLeft}
      />

      <SettingsCard
        settings={settings}
        setSettings={setSettings}
        maxPossiblePoints={maxPossiblePoints}
      />

      <ActionsCard
        settings={settings}
        setSettings={setSettings}
        running={running}
        paused={paused}
        progress={progress}
        hasResults={scored.length > 0}
        onRunCheck={onRunCheck}
        onCopyMarkdown={copyMarkdown}
        onClearCache={onClearCache}
        nameStatusFilter={nameStatusFilter}
        setNameStatusFilter={setNameStatusFilter}
        domainStatusFilter={domainStatusFilter}
        setDomainStatusFilter={setDomainStatusFilter}
        onForceRecheck={onForceRecheck}
      />

      <ResultsCard
        scored={scored}
        effectiveThreshold={effectiveThreshold}
        onRecheck={(domain) => void recheckDomain(domain)}
      />
    </main>
  );
}
