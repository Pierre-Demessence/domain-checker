# Pipeline rework: serial RDAP + parallel pricing + 429 handling

**Status**: in progress · **Date**: 2026-05-19

Current pipeline runs 8 RDAP fetches in parallel per request, with pricing
folded into each RDAP call. With 131 names × 3 patterns (393 domains), that
trips rate limits without graceful recovery.

## Goals

1. RDAP serially (1 in-flight).
2. Pricing fetched once at start, in parallel to RDAP, attached to
   `available` results as soon as both are ready.
3. RDAP `429`: read `Retry-After`. If `≤ 30 s`, sleep + retry same domain.
   If `> 30 s`, stop the loop, surface countdown + Resume button, keep
   cached so far.
4. On Resume: pick up from where we stopped (the 429'd domain + everything
   after).

## Changes

### `lib/patterns.ts`

- `DomainStatus`: add `"rate-limited"`.
- `CheckResult.retryAfterSeconds?: number`.

### `lib/rdap.ts`

- `fetchRdap(domain)`: drop the pricing call. On `429` return
  `{ status: "rate-limited", retryAfterSeconds, priceUsdPerYear: null }`
  parsed from `Retry-After` header (default 60 s).
- Drop `checkDomainsBulk` (caller is now always one-at-a-time).

### `lib/pricing.ts`

- Export `getAllPrices(): Promise<Record<string, number>>` returning the
  full map (Porkbun if enabled, else static).

### `app/api/check/route.ts`

- Accept `{ domain: string }` (singular). Return single
  `{ result: CheckResult }`.

### `app/api/pricing/route.ts` (new)

- `GET` → `{ mode, prices }`.

### `app/page.tsx`

- `runCheck()`:
  - Fire `GET /api/pricing` → `pricingPromise`.
  - Build `toFetch` queue (cache misses), sequential loop.
  - Per domain: `POST /api/check { domain }`; on `rate-limited`:
    - if `retryAfterSeconds ≤ 30`: `sleep(retryAfterSeconds * 1000)`,
      retry once.
    - else: set `paused = { resumeAt, remaining }`, break.
  - On `available`: `await pricingPromise`, attach price, save cache.
- New state `paused: { resumeAt, remaining } | null`.
- Add a banner with countdown + Resume button when paused.

## Tasks

- [x] Plan
- [x] Patterns: rate-limited status, retryAfterSeconds field
- [x] lib/rdap.ts: drop pricing call, return rate-limited on 429
- [x] lib/pricing.ts: getAllPrices
- [x] /api/check: singular { domain }
- [x] /api/pricing: GET endpoint
- [x] page.tsx: rewrite runCheck + paused state + banner
- [x] Typecheck + build
- [x] Commit
