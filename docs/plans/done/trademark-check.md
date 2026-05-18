# Trademark check feature — research + plan

**Status**: research · **Date**: 2026-05-19

## Goal (per Pierre)

For every passing name (and only those), surface a "trademark risk"
signal — count of live marks matching the name, ideally per
jurisdiction (US + EU). Long cache TTL (≥30 days) since TM status
moves slowly. Recheck button still available.

---

## Research: what's actually available

### USPTO — ⚠️ no public text-search API

What I *thought* existed (a free, beta, text-search TM API on USPTO ODP)
**does not exist** in practice. Verified by walking the current portals:

- `developer.uspto.gov` (legacy Developer Hub) — being decommissioned
  **May 29, 2026**. Its remaining APIs are all patent-side (Office
  Actions, Citations, PTAB). The only TM endpoint there is the
  **TSDR Data API**, which is a *per-serial-number lookup* (you give
  it `78787878`, it returns that one mark's file wrapper). Not a text
  search.
- `data.uspto.gov` (new ODP, live now) — same story. The listed APIs
  are Patent File Wrapper, Bulk Datasets, PTAB, Office Actions,
  Citations, Enriched Citations. **No trademark text-search API.**
- Text search lives in the **TESS / TMSearch web UIs**, which are
  HTML interfaces with login/captcha for heavier use. Not API-fronted.
- USPTO does publish a quarterly **trademark XML bulk dataset** for
  download (gigabytes) — not useful for an interactive checker.

**Conclusion:** there is no first-party USPTO REST endpoint we can hit
with `?q=eutoria` and get back a JSON list of live marks. My earlier
claim was wrong; I shouldn't have presented it as fact.

### EUIPO — exists but gated

- EUIPO operates an **API Gateway** (`https://euipo.europa.eu/copla/`
  and `euipo.europa.eu/ohimportal/...` references it). The
  "Trade Marks Search Service" is one of the offered APIs.
- Requires **registration**, acceptance of T&Cs, and (for some
  endpoints) signing a data-licensing agreement.
- Rate limits exist; specifics depend on the access tier granted.
- Once credentials are obtained, this *is* a real text-search API
  returning JSON.

### TMview (EUIPN) — best free-ish option

- `tmdn.org/tmview` is the **EUIPN cross-jurisdiction TM search**:
  140M+ marks across ~80 offices including US (USPTO), EU (EUIPO),
  UK, AU, JP, KR, WIPO/Madrid, etc.
- The web UI calls an internal backend API. There is no officially
  documented public-API endpoint at the URLs I checked
  (`tmdn.org/network/web/web-services` → 404). The TMview backend
  *can* be hit directly (its XHRs are visible in DevTools), but doing
  so is unsupported and likely violates the ToS for non-UI usage.
- **Risk**: relying on undocumented endpoints means the feature can
  break silently on any frontend update, and Pierre's IP could be
  blocked.

### Third-party APIs (commercial)

- Trademarkia, Markify, Corsearch, etc. — all paid. Out of scope
  unless Pierre wants to budget for it.

### Pragmatic fallback options

If we don't get a real API, the alternatives are:

1. **Manual link-out per name**: render a small "Search USPTO ↗" /
   "Search TMview ↗" link next to each passing name that opens the
   official search UI prefilled with the term. Zero risk, zero cost,
   one extra click per name. Honest about what it is (not automated).
2. **Heuristic-only**: skip TM check entirely; rely on Pierre running
   the manual searches once a candidate shortlist is final.
3. **Pay for a commercial API**.
4. **EUIPO Gateway registration** (free but bureaucratic, EU-only
   coverage initially).

---

## Recommendation

Given the research, my honest recommendation is to **start with
option 1 (link-out)** because:

- It ships today, no API keys, no fragile scraping.
- It gives Pierre exactly the workflow he described ("check TM on
  passing names") with one extra click per name.
- We can layer a real API later if/when he registers with EUIPO
  Gateway or a paid service appears.

If Pierre still wants automation now, the least bad path is to
**register with EUIPO API Gateway** (EU-only, ~few days for
approval) and document the USPTO gap as a known limitation
(link-out for US).

---

## Implementation: link-out version (if chosen)

### UI

- For each row in the **Passes** section of Results, add a small
  "TM ↗" cluster next to the name. Hover/click reveals two
  external links opening in a new tab:
  - `https://tmsearch.uspto.gov/search/search-information?searchType=basic&searchText={name}`
    (USPTO basic search, prefilled)
  - `https://www.tmdn.org/tmview/#/tmview/results?text={name}`
    (TMview prefilled — covers US + EU + ~80 offices)
- No new API routes, no new lib code, no cache. Pure markup.

### Optional UX polish

- Single icon button → dropdown menu with both links (avoids
  cluttering the row).
- Add a tooltip explaining "Not a legal clearance — opens official
  search UI prefilled".

---

## Implementation: EUIPO Gateway version (if chosen later)

### Prerequisites (Pierre does these)

- Register an account at `euipo.europa.eu/eSearch/`.
- Apply for API Gateway access; accept ToS.
- Receive a `client_id` / `client_secret` (OAuth2 client_credentials).
- Confirm rate-limit allocation per quota tier.

### Module shape

- `lib/trademark.ts`:
  - `fetchEuipoToken()` — OAuth2 client_credentials, cache in-memory
    until expiry.
  - `searchTrademark(name)` → `{ liveCount, marks: [{office, status,
    niceClasses, applicationNumber}] }`.
  - 429 handling identical to `fetchRdap`.
- `app/api/trademark/route.ts`: POST `{ name }` → `{ result }`.

### Cache extension

- Extend `lib/cache.ts` with a second namespace, or a tagged entry
  shape: `tm:{name}` keyed entries. TTL: **90 days** for found
  marks, **30 days** for empty (because new applications appear).
- Add `CACHE_TTL_MS.tm = 90 * 24 * 60 * 60 * 1000`.

### UI integration

- Only run TM check for names where `row.passes === true`.
- Add a "Check trademarks" button in the Actions panel (separate
  from Force re-check). Runs through `processQueue`-style serial
  loop over passing names.
- New column in the Passes table: `TM` badge:
  - 0 marks → green "TM: 0"
  - 1–2 marks → amber "TM: 2"
  - 3+ marks → red "TM: 5+"
- Click badge → expandable list with office, status, application #,
  link to official record.

### Caveats banner

- Show a one-time dismissible note: "TM data via EUIPO Gateway.
  EU coverage only. Not a legal clearance — consult a TM attorney
  before adopting any name."

---

## Tasks

- [x] Research USPTO ODP TM API (found: doesn't exist)
- [x] Research EUIPO API options
- [x] Research TMview API options
- [x] Write this plan
- [x] Pierre picks: link-out / EUIPO Gateway / defer / commercial
- [x] Implementation (depends on choice above)
- [x] Commit
