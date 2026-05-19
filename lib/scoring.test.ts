import { describe, expect, it } from "vitest";
import type { CheckResult, Pattern } from "./patterns";
import { scoreName, sortScored } from "./scoring";

function makePattern(over: Partial<Pattern> = {}): Pattern {
  return {
    id: "p",
    prefix: "",
    suffix: "",
    tld: "com",
    points: 1,
    priceUsdPerYear: 10,
    enabled: true,
    ...over,
  };
}

function makeResult(over: {
  domain: string;
  status?: CheckResult["status"];
  priceUsdPerYear?: number | null;
}): CheckResult {
  const status = over.status ?? "available";
  const price = over.priceUsdPerYear ?? null;
  switch (status) {
    case "available":
      return { domain: over.domain, status, priceUsdPerYear: price };
    case "registered":
    case "dropping":
      return { domain: over.domain, status, priceUsdPerYear: null };
    case "rate-limited":
      return {
        domain: over.domain,
        status,
        priceUsdPerYear: null,
        retryAfterSeconds: 60,
        message: "rate-limited",
      };
    case "error":
      return {
        domain: over.domain,
        status,
        priceUsdPerYear: null,
        message: "error",
      };
  }
}

describe("scoreName", () => {
  it("awards points only for available domains", () => {
    const patterns = [
      makePattern({ id: "a", tld: "com", points: 3 }),
      makePattern({ id: "b", tld: "io", points: 2 }),
    ];
    const results = new Map<string, CheckResult>([
      ["foo.com", makeResult({ domain: "foo.com", status: "available" })],
      ["foo.io", makeResult({ domain: "foo.io", status: "registered" })],
    ]);

    const scored = scoreName("foo", patterns, results, {
      threshold: 3,
      maxPriceUsdPerYear: 0,
    });

    expect(scored.total).toBe(3);
    expect(scored.maxPossible).toBe(5);
    expect(scored.passes).toBe(true);
    expect(scored.breakdown[1].skippedReason).toBe("unavailable");
  });

  it("skips disabled patterns without counting them toward maxPossible", () => {
    const patterns = [
      makePattern({ id: "a", tld: "com", points: 3 }),
      makePattern({ id: "b", tld: "io", points: 2, enabled: false }),
    ];
    const results = new Map<string, CheckResult>([
      ["foo.com", makeResult({ domain: "foo.com", status: "available" })],
    ]);

    const scored = scoreName("foo", patterns, results, {
      threshold: 1,
      maxPriceUsdPerYear: 0,
    });

    expect(scored.total).toBe(3);
    expect(scored.maxPossible).toBe(3);
    expect(scored.breakdown[1].skippedReason).toBe("disabled");
  });

  it("skips patterns whose effective price exceeds the threshold", () => {
    const patterns = [
      makePattern({ tld: "com", points: 5, priceUsdPerYear: 200 }),
    ];
    const results = new Map<string, CheckResult>([
      [
        "foo.com",
        makeResult({
          domain: "foo.com",
          status: "available",
          priceUsdPerYear: 150,
        }),
      ],
    ]);

    const scored = scoreName("foo", patterns, results, {
      threshold: 1,
      maxPriceUsdPerYear: 100,
    });

    expect(scored.total).toBe(0);
    expect(scored.passes).toBe(false);
    expect(scored.breakdown[0].skippedReason).toBe("price-over-threshold");
  });

  it("treats maxPriceUsdPerYear=0 as unlimited", () => {
    const patterns = [
      makePattern({ tld: "com", points: 5, priceUsdPerYear: 9999 }),
    ];
    const results = new Map<string, CheckResult>([
      ["foo.com", makeResult({ domain: "foo.com", status: "available" })],
    ]);

    const scored = scoreName("foo", patterns, results, {
      threshold: 1,
      maxPriceUsdPerYear: 0,
    });

    expect(scored.total).toBe(5);
    expect(scored.breakdown[0].skippedReason).toBeNull();
  });

  it("passes only when total >= threshold", () => {
    const patterns = [makePattern({ tld: "com", points: 2 })];
    const results = new Map<string, CheckResult>([
      ["foo.com", makeResult({ domain: "foo.com", status: "available" })],
    ]);

    const below = scoreName("foo", patterns, results, {
      threshold: 3,
      maxPriceUsdPerYear: 0,
    });
    expect(below.passes).toBe(false);

    const meets = scoreName("foo", patterns, results, {
      threshold: 2,
      maxPriceUsdPerYear: 0,
    });
    expect(meets.passes).toBe(true);
  });
});

describe("sortScored", () => {
  it("sorts by total desc, then name asc", () => {
    const rows = [
      { name: "bravo", total: 3, maxPossible: 5, passes: true, breakdown: [] },
      { name: "alpha", total: 5, maxPossible: 5, passes: true, breakdown: [] },
      {
        name: "charlie",
        total: 3,
        maxPossible: 5,
        passes: true,
        breakdown: [],
      },
    ];
    const sorted = sortScored(rows);
    expect(sorted.map((r) => r.name)).toEqual(["alpha", "bravo", "charlie"]);
  });
});
