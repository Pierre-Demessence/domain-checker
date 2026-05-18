# Domain Availability Checker — Spec

**Status**: Draft · **Last updated**: 2026-05-18 · **Owner**: Pierre

A small single-user Next.js app that bulk-checks domain-name availability
against a configurable set of TLD patterns, scores each candidate name, and
caches results in `localStorage` to avoid re-querying.

> Not part of the FinanceV3 product. Lives under `tools/` for convenience and
> will be moved to its own repo later. Self-contained Next.js project with its
> own `package.json`.

**Trust model**: single-user, runs on `localhost` only. API keys live in
`.env.local` server-side. Don't deploy this publicly.

---

## 1. Goals

- Paste a list of candidate names → get a ranked table of which ones are
  worth registering.
- Support **patterns** (`[name].com`, `[name].app`, `get[name].com`, …) with
  per-pattern point weights and optional "required" flag.
- Pure client-side: open `index.html` in a browser, no build, no server.
- Cache each `(pattern, name)` result in `localStorage` with a TTL so
  iterative brainstorming doesn't re-hit the network.

## 2. Non-goals

- **Not** a registrar / purchase tool. We display availability only; the user
  registers domains manually elsewhere.
- **Not** a trademark-search tool. We flag this limitation in the UI.
- **Not** a production-grade service. Single-user, localhost-only, no auth.
- **Not multi-tenant**: deploying publicly would leak the embedded API keys.

## 3. Availability sources

All outbound requests happen server-side in Next.js API routes. The browser
talks only to our own API routes, so CORS is a non-issue and registrar API
keys stay in `.env.local`.

### 3.1 Primary: RDAP (authoritative)

- Endpoint: `https://rdap.org/domain/[domain]` (bootstrap redirector to
  authoritative registry RDAP, e.g. Verisign for `.com`, Identity Digital for
  `.app`).
- Server-side `fetch` from a Next.js route handler. CORS irrelevant.
- **Logic**:
  - HTTP `404` → **available**.
  - HTTP `200` + `objectClassName === "domain"` → **registered**.
  - Inspect `status` field for `pending delete`, `redemption period`,
    `client hold` → flag as **dropping / on-hold** for the UI.
  - HTTP `429` → back off, retry once after 1s, then surface `error`.
- **Rate limits**: rdap.org is generous; we self-limit to 8 concurrent
  requests + a 100ms inter-request delay per domain (chunked).
- **Cost**: free, no key.

### 3.2 Pricing (optional)

- Endpoint: Domainr Status API via RapidAPI
  (`https://domainr.p.rapidapi.com/v2/status?domain=…`) — returns
  availability + premium-domain flag, but **not actual price**.
- For real prices: **Porkbun** (free, no auth, no account):
  `POST https://api.porkbun.com/api/json/v3/pricing/get` returns
  registration/renewal/transfer for every TLD they sell. Enabled via
  `PORKBUN_PRICING_ENABLED=1`. Result cached in-process for 12h.
- v1 ships with a **static per-TLD price table** seeded with at-cost pricing
  from Cloudflare Registrar (cheapest in the industry). Used as the fallback
  when Porkbun is disabled or the live fetch fails. User can override
  per-pattern in the UI.
- A `max $/yr` threshold filter operates on whichever pricing is available
  (static table by default, Porkbun-live if `PORKBUN_PRICING_ENABLED=1`).
- Premium-domain detection (`.app` / `.io` / `.ai` short names cost
  $200–$10000/yr): if Domainr is enabled, we use its `premium` flag; without
  it, we display a warning for any short (≤5 char) name on a premium-prone
  TLD.

## 4. Pattern model

A **pattern** is a template that turns a candidate name into a fully-qualified
domain to check.

```ts
interface Pattern {
  id: string;                 // stable key, generated
  prefix?: string;            // e.g. "get", "use", "my"
  suffix?: string;            // e.g. "hq", "app"
  tld: string;                // e.g. "com", "app", "fr"
  points: number;             // contribution to total score when available
  priceUsdPerYear?: number;   // user-supplied, for threshold filtering
  enabled: boolean;           // toggle without deleting
}
```

The fully-qualified domain for name `n` and pattern `p` is:

```
`${p.prefix ?? ""}${n}${p.suffix ?? ""}.${p.tld}`.toLowerCase()
```

### 4.1 No defaults

The app ships with an **empty pattern list**. The user adds patterns via the
UI before the first check. The pattern list is persisted to `localStorage`
so it survives reloads.

A "Suggested patterns" expandable section in the UI offers one-click adds
for common combinations (`[name].com`, `[name].app`, `get[name].com`,
`[name].fr`) but doesn't enable them by default.

### 4.2 Scoring (points-only)

For each candidate name:

1. Resolve every enabled pattern → fetch availability.
2. Total = sum of `points` for every **available** pattern.
3. If a pattern's `priceUsdPerYear > maxPriceThreshold`, that pattern
   contributes 0 points (but the UI still shows the price for transparency).

The user sets a **minimum-points threshold**. Names at or above the threshold
are highlighted as "good candidates"; names below are shown greyed out.

There is no required-pattern concept. To express "`.com` must be available",
give `[name].com` a high weight (e.g. 4) and set threshold to 4.

### 4.3 Worked example

User-configured patterns: `[name].com` = 3, `[name].app` = 2,
`get[name].com` = 1, `use[name].com` = 1, `[name].fr` = 1.
Threshold = 4.

```
eutoria:
  eutoria.com    → available (3 pts)
  eutoria.app    → available (2 pts)
  geteutoria.com → taken     (0 pts)
  useeutoria.com → available (1 pt)
  eutoria.fr     → available (1 pt)
  TOTAL: 7 pts  →  PASS (≥4)

bilancor:
  bilancor.com    → taken     (0 pts)
  bilancor.app    → available (2 pts)
  getbilancor.com → available (1 pt)
  usebilancor.com → available (1 pt)
  bilancor.fr     → available (1 pt)
  TOTAL: 5 pts  →  PASS (≥4)

mintpulse:
  mintpulse.com    → taken (0 pts)
  mintpulse.app    → taken (0 pts)
  …
  TOTAL: 0–1 pts  →  FAIL (greyed)
```

## 5. Caching

- **Store**: `localStorage` key `domain-checker:cache:v1`.
- **Shape**:
  ```ts
  type CacheEntry = {
    domain: string;       // fully-qualified, lowercased
    status: "available" | "registered" | "parked" | "error";
    checkedAt: number;    // epoch ms
  };
  type Cache = Record<string, CacheEntry>;
  ```
- **Key**: the fully-qualified domain (not name + pattern), so toggling
  patterns reuses cache entries.
- **TTL**: 24 hours by default, user-configurable (1h / 6h / 24h / 7d).
- **Eviction**: on read, any entry older than TTL is treated as missing and
  re-fetched. No background cleanup; the cache grows but is bounded by the
  number of unique domains ever checked (cheap).
- **Manual purge**: "Clear cache" button in the UI.
- **Bypass**: Shift-click on the "Check" button = force re-fetch (skip cache
  read, write fresh entry).

## 6. UI layout

Single-page, three vertical sections, top to bottom:

### 6.1 Inputs (collapsible)

- **Names** — `<textarea>`, one name per line, trimmed, lowercased,
  deduplicated. Empty lines ignored. Max 200 names per run (safety cap).
- **Patterns** — editable table:
  - Starts empty. "Add pattern" button → empty row.
  - Columns: enabled · prefix · name placeholder · suffix · tld · points ·
    price/yr override · delete.
  - "Suggested patterns" expandable section with one-click adds for common
    combinations (none enabled by default).
- **Settings**:
  - Min-points threshold (number).
  - Max-price-per-year USD (number; `0` = no limit).
  - Cache TTL (select: 1h / 6h / 24h / 7d).
  - "Clear cache" button.

### 6.2 Run

- Big **"Check all"** button.
- Live progress: `42 / 120 domains checked` + per-domain spinner.
- Concurrency: max 8 parallel RDAP requests server-side. Browser issues a
  single `POST /api/check` with the full list; server streams results back
  as they resolve (or batches in chunks of 8 — simpler, fine for v1).

### 6.3 Results

- Sortable table. Default sort: score descending, then name ascending.
- Columns:
  - **Name** (the candidate stem)
  - **Score** (e.g. `7 / 8 max`)
  - **Status badges** per pattern, each colored:
    - 🟢 available
    - 🔴 taken
    - 🟡 dropping / redemption-period (registered but possibly recoverable)
    - ⚪ skipped (price over threshold)
  - **Notes** — flag premium-priced domains; flag any cache hit older than
    1h with the timestamp.
- Click a name row → expand to show full per-pattern breakdown with the
  fully-qualified domain, fetch timestamp, and a "Re-check" button per row.
- Export: "Copy as Markdown table" button.

## 7. Architecture

Self-contained Next.js 15 app under `tools/domain-checker/`. Independent
`package.json`, runs on its own port (3001 by default). Move-ready: `git mv`
the folder to a new repo and it works unchanged.

```
tools/domain-checker/
├── SPEC.md                    ← this file
├── README.md                  ← user-facing usage
├── package.json               ← own deps (next, react, typescript)
├── tsconfig.json
├── next.config.ts
├── .env.local.example         ← documents PORKBUN_PRICING_ENABLED etc.
├── .gitignore
├── app/
│   ├── layout.tsx
│   ├── page.tsx               ← UI (client component)
│   ├── globals.css
│   └── api/
│       └── check/
│           └── route.ts       ← POST { domains: [] } → RDAP results
└── lib/
    ├── rdap.ts                ← server-side RDAP client
    ├── pricing.ts             ← static table + optional Porkbun fetch
    ├── patterns.ts            ← Pattern type, expansion helpers
    ├── scoring.ts             ← pure scoring functions
    └── cache.ts               ← localStorage read/write with TTL
```

- **TypeScript** throughout (matches FinanceV3 conventions).
- **No DB**; state lives in `localStorage` on the client.
- **API surface**: one route. `POST /api/check` with body
  `{ domains: string[] }` returns `{ results: { domain, status, price? }[] }`.
  Cache lookups happen client-side before calling the API.
- **Concurrency**: API route processes domains with `p-limit`-style
  bounded parallelism (8 concurrent RDAP requests).
- **Env vars** (all optional):
  - `PORKBUN_PRICING_ENABLED=1` — enable free live pricing via Porkbun
    (no key required). Without it, the static price table is used.
  - `RAPIDAPI_KEY` — enable Domainr premium-flag detection.

## 8. Edge cases & failure modes

| Case                                            | Handling                                                                |
|-------------------------------------------------|-------------------------------------------------------------------------|
| RDAP request fails (network, 5xx)               | Status `error`, displayed as ⚠️ in UI, **not cached** (so retry works)  |
| RDAP rate-limited (429)                         | One retry after 1s; if still 429, `error` and inform user               |
| Domain has emoji / IDN characters               | v1: reject in name validation (ASCII a-z0-9- only)                      |
| Name starts/ends with hyphen                    | Reject; show inline validation error                                    |
| Pattern produces invalid domain (>63 chars)     | Skip pattern for that name, show "too long" badge                       |
| Cache disabled (private window quota = 0)       | Tool still works, just no caching; warn in UI                           |
| `localStorage` cache corrupted (bad JSON)       | Reset cache, log to console, no user-facing error                       |
| User pastes domains with TLDs (`eutoria.com`)   | Strip TLD, use the stem; show normalized name back to them              |
| Pricing API unavailable / no key                | Fall back to static price table; show "static price" badge in UI        |

## 9. Trademark disclaimer

Persistent banner in the UI:

> Availability ≠ legal clearance. Before registering, search the USPTO TESS,
> EUIPO eSearch, and Google for `"[name]" finance` to check for prior use.

Static links to those resources in the footer.

## 10. Out of scope (v2+)

- Bulk USPTO/EUIPO TM lookup (their APIs are heavyweight and inconsistent).
- Suggestion engine (give me 50 names like *Eutoria*) — that's an LLM job,
  not a registry-API job.
- Persistent server-side store / sharing lists between devices.
- Watchlist / drop alerts.
- Public deployment with auth (current trust model is single-user localhost).

## 11. Acceptance criteria

The tool ships when:

- [ ] Can paste 20 names and check them against 5 user-configured patterns
      in <30s.
- [ ] Scoring matches the worked example in §4.3 exactly.
- [ ] Closing the tab and reopening replays cached results without network.
- [ ] Editing patterns + threshold + price cap updates the results table
      without re-fetching cached entries.
- [ ] Works in Firefox and Chrome via `pnpm dev` from `tools/domain-checker/`.
- [ ] RDAP results agree with manual `curl https://rdap.org/domain/X.com`
      on a 5-name spot check.
