import type { CheckResult, DomainStatus } from "./patterns";
import { getPriceUsdPerYear } from "./pricing";

const RDAP_BASE = "https://rdap.org/domain/";
const RDAP_TIMEOUT_MS = 8000;
const RETRY_DELAY_MS = 1000;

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

async function fetchRdap(domain: string, attempt = 0): Promise<CheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RDAP_TIMEOUT_MS);
  try {
    const response = await fetch(`${RDAP_BASE}${encodeURIComponent(domain)}`, {
      headers: { Accept: "application/rdap+json" },
      signal: controller.signal,
      // Server-side fetch; no CORS concerns.
      cache: "no-store",
    });

    const tld = domain.slice(domain.lastIndexOf(".") + 1);
    const priceUsdPerYear = await getPriceUsdPerYear(tld);

    if (response.status === 404) {
      return { domain, status: "available", priceUsdPerYear };
    }

    if (response.status === 429 && attempt === 0) {
      await sleep(RETRY_DELAY_MS);
      return fetchRdap(domain, attempt + 1);
    }

    if (!response.ok) {
      return {
        domain,
        status: "error",
        priceUsdPerYear,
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

    return { domain, status, priceUsdPerYear };
  } catch (error) {
    const tld = domain.slice(domain.lastIndexOf(".") + 1);
    const priceUsdPerYear = await getPriceUsdPerYear(tld);
    return {
      domain,
      status: "error",
      priceUsdPerYear,
      message: error instanceof Error ? error.message : "Unknown fetch error",
    };
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const CONCURRENCY = 8;

export async function checkDomainsBulk(
  domains: string[],
): Promise<CheckResult[]> {
  const results: CheckResult[] = new Array(domains.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < domains.length) {
      const i = cursor++;
      const domain = domains[i]!;
      results[i] = await fetchRdap(domain);
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, domains.length) }, worker);
  await Promise.all(workers);
  return results;
}
