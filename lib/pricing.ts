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

export function pricingMode(): "static" | "namecheap-live" {
  return process.env.NAMECHEAP_API_KEY ? "namecheap-live" : "static";
}
