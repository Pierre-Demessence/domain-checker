"use client";

import { ResultRow } from "@/components/result-row";
import { ScoreHistogram } from "@/components/score-histogram";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ScoredName } from "@/lib/scoring";

export function ResultsCard({
  scored,
  effectiveThreshold,
  onRecheck,
}: {
  scored: ScoredName[];
  effectiveThreshold: number;
  onRecheck: (domain: string) => void;
}) {
  return (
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
          <ResultsContent
            scored={scored}
            effectiveThreshold={effectiveThreshold}
            onRecheck={onRecheck}
          />
        )}
      </CardContent>
    </Card>
  );
}

function ResultsContent({
  scored,
  effectiveThreshold,
  onRecheck,
}: {
  scored: ScoredName[];
  effectiveThreshold: number;
  onRecheck: (domain: string) => void;
}) {
  const passes = scored.filter((r) => r.passes);
  const fails = scored.filter((r) => !r.passes);
  const isUnchecked = (r: ScoredName) =>
    r.breakdown.every((b) => !b.pattern.enabled || b.result === null);
  const unchecked = scored.filter(isUnchecked).length;
  const nearMiss = fails.filter(
    (r) => !isUnchecked(r) && r.total > 0 && r.total >= effectiveThreshold - 1,
  ).length;
  const hopeless = fails.length - unchecked - nearMiss;
  const maxScore = scored.reduce((m, r) => Math.max(m, r.maxPossible), 0);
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
              {scored.length} name{scored.length === 1 ? "" : "s"}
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
              <span className="text-muted-foreground">{hopeless} below</span>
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
                    onRecheck={onRecheck}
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
                    onRecheck={onRecheck}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </details>
    </>
  );
}
