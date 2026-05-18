# Porkbun live pricing

**Status**: in progress · **Date**: 2026-05-18

Replace the hardcoded static price table fallback path with an optional live
fetch from Porkbun's free, unauthenticated pricing endpoint. Static table
stays as the fallback when the live fetch is disabled or fails.

## Endpoint

`POST https://api.porkbun.com/api/json/v3/pricing/get` — no auth, no body.
Returns `{ status: "SUCCESS", pricing: { [tld]: { registration, renewal, transfer } } }`.

We use `renewal` (recurring per-year cost) rather than `registration` (often
a first-year promo).

## Design

- New env flag `PORKBUN_PRICING_ENABLED=1` (opt-in to match the existing
  "no env → static" pattern in SPEC §3.2).
- `lib/pricing.ts` exposes `getPriceUsdPerYear(tld): Promise<number | null>`
  that returns live price when enabled, else static.
- Module-level in-memory cache of the Porkbun response with a 12h TTL.
  Single fetch covers every TLD; no per-tld request.
- On Porkbun fetch failure: log once, fall back to static silently.

## Tasks

- [x] Plan
- [x] `lib/pricing.ts`: add `fetchPorkbunPricing()` + `getPriceUsdPerYear()`; keep `getStaticPrice` for callers that want the sync table; update `pricingMode()`.
- [x] `lib/rdap.ts`: switch to `await getPriceUsdPerYear(tld)`.
- [x] `.env.local.example`: document `PORKBUN_PRICING_ENABLED`.
- [x] `README.md` + `SPEC.md` §3.2: document Porkbun source.
- [x] Typecheck.
- [x] Peer review.
