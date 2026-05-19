export type DomainStatus =
  | "available"
  | "registered"
  | "dropping"
  | "rate-limited"
  | "error";

export interface Pattern {
  id: string;
  prefix: string;
  suffix: string;
  tld: string;
  points: number;
  priceUsdPerYear: number | null;
  enabled: boolean;
}

/**
 * Per-domain probe result. Discriminated on `status` so that fields only
 * meaningful for one variant (`retryAfterSeconds`, `message`) are not
 * accidentally read on the others.
 */
export type CheckResult =
  | {
      domain: string;
      status: "available";
      priceUsdPerYear: number | null;
    }
  | {
      domain: string;
      status: "registered" | "dropping";
      priceUsdPerYear: null;
    }
  | {
      domain: string;
      status: "rate-limited";
      priceUsdPerYear: null;
      retryAfterSeconds: number;
      message: string;
    }
  | {
      domain: string;
      status: "error";
      priceUsdPerYear: null;
      message: string;
    };

export type CacheEntry = CheckResult & { checkedAt: number };

export function expandDomain(name: string, pattern: Pattern): string {
  return `${pattern.prefix}${name}${pattern.suffix}.${pattern.tld}`.toLowerCase();
}

export function isValidDomainLabel(label: string): boolean {
  if (label.length === 0 || label.length > 63) return false;
  if (label.startsWith("-") || label.endsWith("-")) return false;
  return /^[a-z0-9-]+$/.test(label);
}

export function isValidName(name: string): boolean {
  return isValidDomainLabel(name);
}

export function normalizeName(input: string): string {
  let n = input.trim().toLowerCase();
  // Strip a trailing .tld if user pasted a full domain
  const dot = n.indexOf(".");
  if (dot > 0) n = n.slice(0, dot);
  return n;
}
