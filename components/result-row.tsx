"use client";

import { ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { TrademarkLinks } from "@/components/trademark-links";
import { getCachedAt } from "@/lib/cache";
import type { ScoredName } from "@/lib/scoring";
import {
  patternLabel,
  statusBadgeClass,
  type StatusLike,
} from "@/lib/ui-helpers";
import { cn } from "@/lib/utils";

export function ResultRow({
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
