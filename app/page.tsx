"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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

interface Settings {
  threshold: number;
  maxPriceUsdPerYear: number;
  cacheTtlHours: number;
}

const DEFAULT_SETTINGS: Settings = {
  threshold: 1,
  maxPriceUsdPerYear: 0,
  cacheTtlHours: 24,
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

function makePatternId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setNamesText(readJson(STORAGE_KEYS.names, ""));
    setPatterns(readJson<Pattern[]>(STORAGE_KEYS.patterns, []));
    setSettings(readJson<Settings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS));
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

  const normalizedNames = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of namesText.split("\n")) {
      const n = normalizeName(raw);
      if (n.length === 0) continue;
      if (!isValidName(n)) continue;
      if (seen.has(n)) continue;
      seen.add(n);
      out.push(n);
    }
    return out.slice(0, 200);
  }, [namesText]);

  const enabledPatterns = useMemo(() => patterns.filter((p) => p.enabled), [patterns]);

  const maxPossiblePoints = useMemo(
    () => enabledPatterns.reduce((sum, p) => sum + (Number.isFinite(p.points) ? p.points : 0), 0),
    [enabledPatterns],
  );

  // Auto-lower threshold if max possible drops below it (e.g. user reduced
  // a pattern's points or disabled a pattern). Increases never bump threshold.
  useEffect(() => {
    if (!hydrated) return;
    if (maxPossiblePoints < settings.threshold) {
      setSettings((s) => ({ ...s, threshold: maxPossiblePoints }));
    }
  }, [maxPossiblePoints, settings.threshold, hydrated]);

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
  }, [normalizedNames, patterns, results, effectiveThreshold, settings.maxPriceUsdPerYear]);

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

  const addSuggested = useCallback((suggested: Pick<Pattern, "prefix" | "suffix" | "tld">) => {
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
  }, []);

  const updatePattern = useCallback((id: string, partial: Partial<Pattern>) => {
    setPatterns((prev) => prev.map((p) => (p.id === id ? { ...p, ...partial } : p)));
  }, []);

  const removePattern = useCallback((id: string) => {
    setPatterns((prev) => prev.filter((p) => p.id !== id));
  }, []);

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

    const ttlMs = settings.cacheTtlHours * 60 * 60 * 1000;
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
      const hit = getCachedResult(domain, ttlMs);
      if (hit) cached.set(domain, hit);
      else toFetch.push(domain);
    }

    setResults((prev) => {
      const next = new Map(prev);
      for (const [domain, result] of cached) next.set(domain, result);
      return next;
    });

    if (toFetch.length === 0) {
      setProgress({ done: allDomains.length, total: allDomains.length, errors: 0, current: null });
      return;
    }

    setRunning(true);
    setProgress({ done: cached.size, total: allDomains.length, errors: 0, current: null });

    // Client-side worker pool: 8 in-flight single-domain requests.
    // Each completion updates progress + results immediately, so the UI ticks.
    const CONCURRENCY = 8;
    let cursor = 0;
    let errorCount = 0;

    const fetchOne = async (domain: string): Promise<void> => {
      setProgress((prev) => (prev ? { ...prev, current: domain } : prev));
      try {
        const response = await fetch("/api/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ domains: [domain] }),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const json = (await response.json()) as { results: CheckResult[] };
        const result = json.results[0];
        if (!result) throw new Error("empty response");
        if (result.status === "error") errorCount++;
        setResults((prev) => {
          const next = new Map(prev);
          next.set(result.domain, result);
          setCachedResult(result);
          return next;
        });
      } catch (e) {
        errorCount++;
        const message = e instanceof Error ? e.message : "fetch failed";
        const fallback: CheckResult = { domain, status: "error", priceUsdPerYear: null, message };
        setResults((prev) => {
          const next = new Map(prev);
          next.set(domain, fallback);
          return next;
        });
      } finally {
        setProgress((prev) =>
          prev ? { ...prev, done: prev.done + 1, errors: errorCount, current: null } : prev,
        );
      }
    };

    const worker = async (): Promise<void> => {
      while (cursor < toFetch.length) {
        const i = cursor++;
        await fetchOne(toFetch[i]!);
      }
    };

    try {
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, toFetch.length) }, worker),
      );
    } finally {
      setRunning(false);
    }
  }, [normalizedNames, enabledPatterns, settings.cacheTtlHours]);

  const recheckDomain = useCallback(async (domain: string) => {
    setError(null);
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domains: [domain] }),
      });
      if (!response.ok) throw new Error(`API HTTP ${response.status}`);
      const json = (await response.json()) as { results: CheckResult[] };
      setResults((prev) => {
        const next = new Map(prev);
        for (const r of json.results) {
          next.set(r.domain, r);
          setCachedResult(r);
        }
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
      lines.push(`| ${row.name} | ${row.total}/${row.maxPossible} | ${statuses} |`);
    }
    void navigator.clipboard.writeText(lines.join("\n"));
  }, [scored]);

  if (!hydrated) {
    return (
      <main>
        <h1>Domain Checker</h1>
      </main>
    );
  }

  return (
    <main>
      <header style={{ marginBottom: 24 }}>
        <h1>Domain Checker</h1>
        <p className="muted">
          Paste candidate names, configure patterns, check availability via RDAP.
        </p>
      </header>

      {error ? <div className="error-banner">{error}</div> : null}

      <section className="panel">
        <h2>Names ({normalizedNames.length})</h2>
        <textarea
          value={namesText}
          onChange={(e) => setNamesText(e.target.value)}
          placeholder="eutoria&#10;lumicor&#10;yutoria"
          spellCheck={false}
        />
        <p className="muted" style={{ marginTop: 4 }}>
          One per line. Max 200. ASCII letters, digits, hyphens only.
        </p>
      </section>

      <section className="panel">
        <h2>Patterns ({patterns.length})</h2>
        {patterns.length === 0 ? (
          <p className="muted">No patterns yet. Add one or pick a suggestion below.</p>
        ) : (
          <table className="pattern-table">
            <thead>
              <tr>
                <th>On</th>
                <th>Prefix</th>
                <th>name</th>
                <th>Suffix</th>
                <th>TLD</th>
                <th>Points</th>
                <th>Preview</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {patterns.map((p) => (
                <tr key={p.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) => updatePattern(p.id, { enabled: e.target.checked })}
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      value={p.prefix}
                      onChange={(e) => updatePattern(p.id, { prefix: e.target.value })}
                      placeholder=""
                    />
                  </td>
                  <td style={{ color: "var(--muted)", fontStyle: "italic" }}>name</td>
                  <td>
                    <input
                      type="text"
                      value={p.suffix}
                      onChange={(e) => updatePattern(p.id, { suffix: e.target.value })}
                      placeholder=""
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      value={p.tld}
                      onChange={(e) => updatePattern(p.id, { tld: e.target.value.replace(/^\.+/, "") })}
                      placeholder="com"
                      style={{ width: 60 }}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      value={p.points}
                      min={0}
                      onChange={(e) => updatePattern(p.id, { points: Number(e.target.value) || 0 })}
                    />
                  </td>
                  <td style={{ color: "var(--muted)", fontFamily: "ui-monospace, monospace", fontSize: 12 }}>
                    {p.prefix || p.suffix ? `${p.prefix}[name]${p.suffix}.${p.tld}` : `.${p.tld}`}
                  </td>
                  <td>
                    <button className="ghost" onClick={() => removePattern(p.id)}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="toolbar">
          <button onClick={addPattern}>+ Add pattern</button>
        </div>

        <details className="suggested-patterns" style={{ marginTop: 16 }}>
          <summary className="muted">Suggested patterns</summary>
          <div style={{ marginTop: 8 }}>
            {SUGGESTED_PATTERNS.filter(
              (s) =>
                !patterns.some(
                  (p) => p.prefix === s.prefix && p.suffix === s.suffix && p.tld === s.tld,
                ),
            ).map((s, i) => {
              const label = s.prefix || s.suffix ? `${s.prefix}[name]${s.suffix}.${s.tld}` : `.${s.tld}`;
              return (
                <button key={i} onClick={() => addSuggested(s)}>
                  + {label}
                </button>
              );
            })}
          </div>
        </details>
      </section>

      <section className="panel">
        <h2>Settings</h2>
        <div className="row">
          <div>
            <label>Min-points threshold (max {maxPossiblePoints})</label>
            <input
              type="number"
              value={settings.threshold}
              min={0}
              max={maxPossiblePoints > 0 ? maxPossiblePoints : undefined}
              onChange={(e) => {
                const raw = Number(e.target.value) || 0;
                const clamped = maxPossiblePoints > 0 ? Math.min(raw, maxPossiblePoints) : raw;
                setSettings((s) => ({ ...s, threshold: Math.max(0, clamped) }));
              }}
            />
          </div>
          <div>
            <label>Max price USD/yr (0 = no limit)</label>
            <input
              type="number"
              value={settings.maxPriceUsdPerYear}
              min={0}
              onChange={(e) => setSettings((s) => ({ ...s, maxPriceUsdPerYear: Number(e.target.value) || 0 }))}
            />
          </div>
          <div>
            <label>Cache TTL</label>
            <select
              value={settings.cacheTtlHours}
              onChange={(e) => setSettings((s) => ({ ...s, cacheTtlHours: Number(e.target.value) }))}
            >
              <option value={1}>1 hour</option>
              <option value={6}>6 hours</option>
              <option value={24}>24 hours</option>
              <option value={168}>7 days</option>
            </select>
          </div>
        </div>
        <div className="toolbar">
          <button onClick={runCheck} disabled={running}>
            {running ? "Checking…" : "Check all"}
          </button>
          <button className="secondary" onClick={copyMarkdown} disabled={scored.length === 0}>
            Copy as Markdown
          </button>
          <button
            className="danger"
            onClick={() => {
              clearCache();
              setResults(new Map());
              setProgress(null);
            }}
          >
            Clear cache
          </button>
          {progress ? (
            <span className="progress">
              {progress.done} / {progress.total} domains
              {progress.errors > 0 ? ` · ${progress.errors} error${progress.errors === 1 ? "" : "s"}` : ""}
              {progress.current ? ` · ${progress.current}…` : ""}
            </span>
          ) : null}
        </div>
      </section>

      <section className="panel">
        <h2>Results ({scored.length})</h2>
        {scored.length === 0 ? (
          <p className="muted">Add names + patterns and click <strong>Check all</strong>.</p>
        ) : (
          <table className="results-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Score</th>
                <th>Patterns</th>
              </tr>
            </thead>
            <tbody>
              {scored.map((row) => (
                <ResultRow
                  key={row.name}
                  row={row}
                  threshold={effectiveThreshold}
                  onRecheck={recheckDomain}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function ResultRow({
  row,
  threshold,
  onRecheck,
}: {
  row: ScoredName;
  threshold: number;
  onRecheck: (domain: string) => void;
}) {
  return (
    <tr>
      <td style={{ fontWeight: 600 }}>{row.name}</td>
      <td>
        <span className={`score-pill ${row.passes ? "passes" : "fails"}`} title={`max possible: ${row.maxPossible}`}>
          {row.total} / {threshold}
        </span>
      </td>
      <td>
        <details>
          <summary>
            {row.breakdown.filter((b) => b.pattern.enabled).map((b) => {
              const status = b.skippedReason === "price-over-threshold"
                ? "skipped"
                : b.result?.status ?? "?";
              const cls =
                status === "available" ? "available"
                : status === "registered" ? "registered"
                : status === "dropping" ? "dropping"
                : status === "error" ? "error"
                : "skipped";
              const message =
                b.result?.status === "error" && b.result.message ? ` — ${b.result.message}` : "";
              const hasAffix = b.pattern.prefix.length > 0 || b.pattern.suffix.length > 0;
              return (
                <span
                  key={b.pattern.id}
                  className={`badge ${cls}`}
                  title={`${b.domain} — ${status}${message}`}
                >
                  {hasAffix ? `${b.pattern.prefix}[name]${b.pattern.suffix}.${b.pattern.tld}` : `.${b.pattern.tld}`}
                </span>
              );
            })}
          </summary>
          <table className="results-table" style={{ marginTop: 8 }}>
            <tbody>
              {row.breakdown.map((b) => {
                const cachedAt = getCachedAt(b.domain);
                const status = b.result?.status ?? "—";
                const cls =
                  status === "available" ? "available"
                  : status === "registered" ? "registered"
                  : status === "dropping" ? "dropping"
                  : status === "error" ? "error"
                  : "skipped";
                return (
                  <tr key={b.pattern.id}>
                    <td style={{ fontFamily: "ui-monospace, monospace" }}>{b.domain}</td>
                    <td>
                      {b.pattern.enabled ? (
                        <span className={`badge ${cls}`}>{status}</span>
                      ) : (
                        <span className="badge skipped">disabled</span>
                      )}
                      {b.result?.status === "error" && b.result.message ? (
                        <span className="muted" style={{ marginLeft: 6, fontSize: 11 }}>
                          {b.result.message}
                        </span>
                      ) : null}
                    </td>
                    <td className="muted">
                      {b.result?.priceUsdPerYear !== null && b.result?.priceUsdPerYear !== undefined
                        ? `$${b.result.priceUsdPerYear.toFixed(2)}/yr`
                        : ""}
                    </td>
                    <td className="muted" style={{ fontSize: 11 }}>
                      {cachedAt ? new Date(cachedAt).toLocaleString() : ""}
                    </td>
                    <td>
                      {b.pattern.enabled ? (
                        <button className="ghost" onClick={() => onRecheck(b.domain)}>
                          Re-check
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      </td>
    </tr>
  );
}
