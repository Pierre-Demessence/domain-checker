import type { CheckResult, DomainStatus } from "./patterns";

const RDAP_BASE = "https://rdap.org/domain/";
const RDAP_TIMEOUT_MS = 8000;
const DEFAULT_RETRY_AFTER_S = 60;
// rdap.org sits behind Cloudflare, which answers 403 to requests without a User-Agent.
const USER_AGENT = "domain-checker/1.0 (+https://github.com/PierreDemessence)";

interface RdapResponse {
  objectClassName?: string;
  status?: string[];
}

const DROPPING_STATUSES = new Set([
  "pending delete",
  "redemption period",
  "client hold",
  "server hold",
  "pending restore",
]);

function parseRetryAfter(header: string | null): number {
  if (!header) return DEFAULT_RETRY_AFTER_S;
  const asInt = Number.parseInt(header, 10);
  if (Number.isFinite(asInt) && asInt > 0) return asInt;
  const asDate = Date.parse(header);
  if (Number.isFinite(asDate)) {
    return Math.max(1, Math.ceil((asDate - Date.now()) / 1000));
  }
  return DEFAULT_RETRY_AFTER_S;
}

/**
 * Single-domain RDAP probe. Returns `rate-limited` on HTTP 429 so the
 * caller (client pipeline) can decide whether to back off or pause.
 * Pricing is NOT attached here — it's resolved client-side via /api/pricing.
 */
export async function fetchRdap(domain: string): Promise<CheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RDAP_TIMEOUT_MS);
  try {
    const response = await fetch(`${RDAP_BASE}${encodeURIComponent(domain)}`, {
      headers: { Accept: "application/rdap+json", "User-Agent": USER_AGENT },
      signal: controller.signal,
      cache: "no-store",
    });

    if (response.status === 404) {
      return { domain, status: "available", priceUsdPerYear: null };
    }

    if (response.status === 429) {
      const retryAfterSeconds = parseRetryAfter(
        response.headers.get("Retry-After"),
      );
      return {
        domain,
        status: "rate-limited",
        priceUsdPerYear: null,
        retryAfterSeconds,
        message: `RDAP rate-limited, retry in ${retryAfterSeconds}s`,
      };
    }

    if (!response.ok) {
      return {
        domain,
        status: "error",
        priceUsdPerYear: null,
        message: `RDAP HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as RdapResponse;
    let status: DomainStatus = "registered";

    if (Array.isArray(data.status)) {
      const lowered = data.status.map((s) => s.toLowerCase());
      if (lowered.some((s) => DROPPING_STATUSES.has(s))) {
        status = "dropping";
      }
    }

    return { domain, status, priceUsdPerYear: null };
  } catch (error) {
    return {
      domain,
      status: "error",
      priceUsdPerYear: null,
      message: error instanceof Error ? error.message : "Unknown fetch error",
    };
  } finally {
    clearTimeout(timer);
  }
}
