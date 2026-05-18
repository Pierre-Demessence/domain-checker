const STATIC_PRICES_USD_PER_YEAR: Record<string, number> = {
  com: 10.44,
  net: 12.18,
  org: 10.44,
  app: 14.18,
  dev: 11.27,
  io: 32.92,
  ai: 70.0,
  fr: 8.5,
  eu: 5.0,
  co: 25.0,
  so: 30.0,
  xyz: 10.0,
  me: 18.0,
  tv: 30.0,
  cc: 20.0,
};

export function getStaticPrice(tld: string): number | null {
  const lower = tld.toLowerCase();
  return STATIC_PRICES_USD_PER_YEAR[lower] ?? null;
}

type PricingMode = "static" | "porkbun-live";

export function pricingMode(): PricingMode {
  if (process.env.PORKBUN_PRICING_ENABLED === "1") return "porkbun-live";
  return "static";
}

const PORKBUN_PRICING_URL =
  "https://api.porkbun.com/api/json/v3/pricing/get";
const PORKBUN_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const PORKBUN_FETCH_TIMEOUT_MS = 8000;

interface PorkbunPricingEntry {
  registration?: string;
  renewal?: string;
  transfer?: string;
}

interface PorkbunPricingResponse {
  status?: string;
  pricing?: Record<string, PorkbunPricingEntry>;
}

let porkbunCache: { prices: Map<string, number>; fetchedAt: number } | null =
  null;
let porkbunInFlight: Promise<Map<string, number> | null> | null = null;
let porkbunWarned = false;

async function fetchPorkbunPricing(): Promise<Map<string, number> | null> {
  const now = Date.now();
  if (porkbunCache && now - porkbunCache.fetchedAt < PORKBUN_CACHE_TTL_MS) {
    return porkbunCache.prices;
  }
  if (porkbunInFlight) return porkbunInFlight;

  porkbunInFlight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      PORKBUN_FETCH_TIMEOUT_MS,
    );
    try {
      const response = await fetch(PORKBUN_PRICING_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as PorkbunPricingResponse;
      if (data.status !== "SUCCESS" || !data.pricing) {
        throw new Error(`Unexpected payload: status=${data.status}`);
      }
      const prices = new Map<string, number>();
      for (const [tld, entry] of Object.entries(data.pricing)) {
        // Renewal is the recurring per-year cost; registration may be a promo.
        const raw = entry.renewal ?? entry.registration;
        if (!raw) continue;
        const parsed = Number.parseFloat(raw);
        if (Number.isFinite(parsed) && parsed >= 0) {
          prices.set(tld.toLowerCase(), parsed);
        }
      }
      porkbunCache = { prices, fetchedAt: Date.now() };
      return prices;
    } catch (error) {
      if (!porkbunWarned) {
        porkbunWarned = true;
        console.warn(
          "[pricing] Porkbun fetch failed, falling back to static table:",
          error instanceof Error ? error.message : error,
        );
      }
      return null;
    } finally {
      clearTimeout(timer);
      porkbunInFlight = null;
    }
  })();

  return porkbunInFlight;
}

export async function getPriceUsdPerYear(
  tld: string,
): Promise<number | null> {
  const lower = tld.toLowerCase();
  if (process.env.PORKBUN_PRICING_ENABLED === "1") {
    const live = await fetchPorkbunPricing();
    const livePrice = live?.get(lower);
    if (livePrice !== undefined) return livePrice;
  }
  return getStaticPrice(lower);
}

/**
 * Full TLD → USD/year map for the active pricing source.
 * One bulk Porkbun fetch (12h cached) merged over the static fallback table,
 * or just the static table when Porkbun is disabled.
 */
export async function getAllPrices(): Promise<Record<string, number>> {
  const merged: Record<string, number> = { ...STATIC_PRICES_USD_PER_YEAR };
  if (process.env.PORKBUN_PRICING_ENABLED === "1") {
    const live = await fetchPorkbunPricing();
    if (live) {
      for (const [tld, price] of live) merged[tld] = price;
    }
  }
  return merged;
}
