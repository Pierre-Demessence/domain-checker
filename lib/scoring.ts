import type { CheckResult, Pattern } from "./patterns";
import { expandDomain } from "./patterns";

export interface PatternBreakdown {
  pattern: Pattern;
  domain: string;
  result: CheckResult | null;
  pointsAwarded: number;
  skippedReason: "price-over-threshold" | "disabled" | "unavailable" | null;
}

export interface ScoredName {
  name: string;
  total: number;
  maxPossible: number;
  passes: boolean;
  breakdown: PatternBreakdown[];
}

export interface ScoringOptions {
  threshold: number;
  maxPriceUsdPerYear: number;
}

export function scoreName(
  name: string,
  patterns: Pattern[],
  resultsByDomain: Map<string, CheckResult>,
  options: ScoringOptions,
): ScoredName {
  const breakdown: PatternBreakdown[] = [];
  let total = 0;
  let maxPossible = 0;

  for (const pattern of patterns) {
    if (!pattern.enabled) {
      const domain = expandDomain(name, pattern);
      breakdown.push({
        pattern,
        domain,
        result: null,
        pointsAwarded: 0,
        skippedReason: "disabled",
      });
      continue;
    }

    const domain = expandDomain(name, pattern);
    const result = resultsByDomain.get(domain) ?? null;
    maxPossible += pattern.points;

    if (!result || result.status !== "available") {
      breakdown.push({
        pattern,
        domain,
        result,
        pointsAwarded: 0,
        skippedReason: "unavailable",
      });
      continue;
    }

    const effectivePrice = result.priceUsdPerYear ?? pattern.priceUsdPerYear;
    if (
      options.maxPriceUsdPerYear > 0 &&
      effectivePrice !== null &&
      effectivePrice > options.maxPriceUsdPerYear
    ) {
      breakdown.push({
        pattern,
        domain,
        result,
        pointsAwarded: 0,
        skippedReason: "price-over-threshold",
      });
      continue;
    }

    total += pattern.points;
    breakdown.push({
      pattern,
      domain,
      result,
      pointsAwarded: pattern.points,
      skippedReason: null,
    });
  }

  return {
    name,
    total,
    maxPossible,
    passes: total >= options.threshold,
    breakdown,
  };
}

export function sortScored(scored: ScoredName[]): ScoredName[] {
  return [...scored].sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    return a.name.localeCompare(b.name);
  });
}
