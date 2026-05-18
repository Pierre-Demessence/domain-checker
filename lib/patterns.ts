export type DomainStatus =
  | "available"
  | "registered"
  | "dropping"
  | "premium"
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

export interface CheckResult {
  domain: string;
  status: DomainStatus;
  priceUsdPerYear: number | null;
  message?: string;
  /** When status is "rate-limited", seconds the server asked us to wait. */
  retryAfterSeconds?: number;
}

export interface CacheEntry extends CheckResult {
  checkedAt: number;
}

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
