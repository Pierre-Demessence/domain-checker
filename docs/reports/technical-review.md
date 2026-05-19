# Technical Review

Audit of the domain-checker codebase as of commit `504e044`. Findings are
ordered roughly by impact-vs-effort. Each item is actionable on its own;
nothing here is "rewrite the world".

## 1. Code organization

### ✅ 1.1 `app/page.tsx` is 1196 lines

The single file holds:

- top-level state (`useState` × ~10)
- localStorage hydration / persistence (`useEffect` × 4)
- the queue runner (`processQueue`, `runCheck`, `resumeCheck`,
  `forceRecheck`, `recheckDomain`) — ~250 lines of async logic
- four collapsible cards (Names / Patterns / Settings / Actions)
- the Results table + nested `ResultRow` + `TrademarkLinks`
- pure helpers (`statusBadgeClass`, `patternLabel`, `extractTld`, `sleep`,
  `makePatternId`)

Suggested split:

```
app/(components)/NamesCard.tsx
app/(components)/PatternsCard.tsx
app/(components)/SettingsCard.tsx
app/(components)/ActionsCard.tsx
app/(components)/ResultsTable.tsx
app/(components)/ResultRow.tsx
app/(components)/TrademarkLinks.tsx
lib/check-queue.ts    -- the processQueue cluster, framework-agnostic
lib/ui-helpers.ts     -- statusBadgeClass, patternLabel, StatusLike
```

`page.tsx` should end up under 250 lines, mostly wiring.

### 1.2 `setProgress((prev) => prev ? { ...prev, ... } : prev)` is a smell

The pattern appears 5× in `processQueue`. The progress object plus
`paused` plus `running` plus `error` form a tiny state machine. Convert
to `useReducer` with explicit actions
(`START`, `TICK`, `PAUSE`, `RESUME`, `FINISH`, `ERROR`). Side benefit:
the reducer is testable without React.

### 1.3 `useState<Map<string, CheckResult>>`

Mutating via `new Map(prev)` works but obscures intent. Either:

- swap to `Record<string, CheckResult>` and `{ ...prev, [d]: r }` (simpler,
  serializes for debugging), or
- extract `useMap<K, V>()` returning `{ map, set, delete, clear }` so the
  call sites read like state, not Map gymnastics.

## 2. Types

### ✅ 2.1 Unused `"premium"` variant

`lib/patterns.ts` `DomainStatus` includes `"premium"` but `lib/rdap.ts`
never returns it (Domainr integration was never wired up — removed in
`504e044`). Drop the variant. Every exhaustive `switch`/`Record` benefits.

### 2.2 `StatusLike` should live in `lib/`

Defined in `page.tsx`, used by `statusBadgeClass` and `ResultRow`. Move
to `lib/ui-helpers.ts` so future status badges import it without pulling
the page module.

### ✅ 2.3 `CheckResult` should be a discriminated union

`retryAfterSeconds?: number` is only meaningful when
`status === "rate-limited"`. Today every call site re-checks the status
defensively. Replace with:

```ts
type CheckResult =
  | { domain: string; status: "available"; priceUsdPerYear: number | null }
  | { domain: string; status: "registered" | "dropping"; priceUsdPerYear: null }
  | {
      domain: string;
      status: "rate-limited";
      priceUsdPerYear: null;
      retryAfterSeconds: number;
      message: string;
    }
  | { domain: string; status: "error"; priceUsdPerYear: null; message: string };
```

TypeScript will then enforce that you can only read `retryAfterSeconds`
inside a `status === "rate-limited"` branch.

### 2.4 `PatternBreakdown.skippedReason` not enforced by type

`page.tsx` checks `b.skippedReason === "price-over-threshold"` to render
the "too-expensive" badge. The type allows that value for any pattern,
including disabled ones. Tighten with conditional types or a `kind`
discriminator on `PatternBreakdown`.

## 3. Tooling & quality gates

### ✅ 3.1 No linter, no formatter, no tests

`package.json` exposes only `dev`, `build`, `start`, `typecheck`. CI
(if any) cannot catch:

- unused imports
- accidental `any`
- React hook rule violations
- formatting drift
- regressions in `lib/scoring.ts` (pure function, trivially testable)

**Minimum kit**:

- `eslint` with `eslint-config-next` (flat config, ESLint 9 compatible)
- `prettier` + `prettier-plugin-tailwindcss`
- one test runner — `vitest` is the lightest for a Next app
- a script `"check": "pnpm typecheck && pnpm lint && pnpm test"`

### ✅ 3.2 README / SPEC out of sync with code

- README: "8x concurrency" — code is serial (single `for` loop in
  `processQueue`)
- README: "default 24h TTL" — code TTLs are 7d / 30d / 0 in
  `lib/cache.ts`
- README: `cd tools/domain-checker` — repo lives at the root

Either implement concurrency (bounded pool, see §4.1) or fix the docs.

### 3.3 No `.gitattributes`

PowerShell + cross-platform = CRLF surprises. Add at minimum:

```
* text=auto eol=lf
*.ps1 eol=crlf
```

## 4. Networking & throttling

### 4.1 `processQueue` is serial

Each `await fetch("/api/check", …)` waits for the previous to finish.
With 50 domains and an average 400ms RDAP roundtrip that's 20s wall-time
even on a fast connection. A bounded promise pool of 4–6 in-flight
requests would cut that 4–6×, with no extra rate-limit risk because the
RDAP gateway already enforces per-IP limits.

Sketch:

```ts
async function runPool<T>(
  items: T[],
  n: number,
  fn: (item: T) => Promise<void>,
) {
  const queue = items.slice();
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}
```

Caveat: the 429 pause-and-resume flow must coordinate across workers —
easiest is to flip a shared "paused" flag that all workers check before
firing.

### ✅ 4.2 Unauthenticated `/api/check`

Anyone who reaches the port can drive arbitrary RDAP traffic _through_
your server. README says "localhost only", but nothing enforces it.

Cheap hardening:

```ts
const host = request.headers.get("host") ?? "";
if (!host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}
```

Plus an in-process token bucket (10 req/s) so even on localhost an
errant `for` loop in a browser tab can't melt the public RDAP gateway.

### 4.3 RDAP error categories

`fetchRdap` collapses timeout, DNS failure, and 5xx into a single
`status: "error"` with a free-text `message`. A `kind` field
(`"timeout" | "network" | "http" | "parse"`) lets the UI render
appropriate icons and the cache layer decide whether to retry sooner.

### 4.4 RDAP bootstrap

`rdap.org` is a public redirector. For higher throughput, fetch the
IANA bootstrap registry
(`https://data.iana.org/rdap/dns.json`) once, cache it, and call the
authoritative server per TLD directly. Not urgent for personal use but
documented for future scale.

## 5. Persistence

### 5.1 Storage keys are `:v1` but no migrator

`STORAGE_KEYS.names`, `:patterns`, `:settings`, `:cache` are all `:v1`.
Bumping any to `:v2` silently drops the user's data with no notice.
Add a single `migrate()` pass on hydration that reads the previous
version and rewrites under the new key (or at least `console.warn`s
with a recovery snippet).

### 5.2 `clearCache()` label vs. behavior

Button reads "Clear cache" — accurate; it only nukes
`domain-checker:cache:v1`. Names, patterns, and settings survive.
Consider adding a second destructive action "Reset all" for cases
where the user wants a clean slate.

### 5.3 Cache TTL bound to `status` only

`available` is 7d — fine. But for a name the user is actively watching
(threshold-passing rows) the staleness window is too long. Add a
"watched" flag on a row → TTL drops to 6h, only for that row.

## 6. Security (OWASP top-10 sanity)

- **A01 broken access control**: §4.2 above.
- **A03 injection**: `validateDomain` is solid — strict label regex,
  length cap, no shell-out.
- **A04 insecure design**: API route does not log; on its own that's
  fine for a personal tool. Don't add logging without ensuring no
  full domain lists hit a third-party logger.
- **A05 misconfiguration**: `next.config.ts` likely defaults. Confirm
  `poweredByHeader: false` and `reactStrictMode: true`.
- **A07 ident & auth**: deliberately none — single-user localhost. The
  trust model is in the README; ensure it stays accurate after §4.2.
- **A08 supply chain**: `pnpm audit --prod` should be in the `check`
  script.

## 7. Build & deploy hygiene

- No `output: "standalone"` in `next.config.ts`. Add it if you ever
  want a tiny container.
- Confirm `.gitignore` covers `.next/`, `node_modules/`,
  `tsconfig.tsbuildinfo`, `.env.local`. (Spot-checked .env.local — OK.)
- `pnpm-lock.yaml` committed — good.

## 8. Accessibility (technical, not visual)

- Card headers (`<div>` with `onClick`) collapse on mouse but ignore
  keyboard. Either:
  - swap to `<button>`, or
  - add `role="button" tabIndex={0}` and an `onKeyDown` that handles
    Enter/Space.
- `<details>` + `<summary>` is correct semantic for the per-row
  Patterns collapsible — keep that.
- `ChevronRight` has `aria-hidden` which is right; the `<details>`
  element conveys expanded state to AT.
- `TrademarkLinks` silently writes to clipboard. Announce via an
  `aria-live="polite"` toast after the copy succeeds.

## Priority matrix

| Priority | Effort | Item                                                       |
| -------- | ------ | ---------------------------------------------------------- |
| P0       | XS     | Drop unused `"premium"` status (§2.1)                      |
| P0       | S      | Add ESLint + Prettier + Vitest baseline (§3.1)             |
| P0       | S      | Fix README/SPEC vs. code drift (§3.2)                      |
| P1       | M      | ✅ Split `page.tsx` into components + `lib/check-queue.ts` |
| P1       | S      | ✅ Discriminated-union `CheckResult` (§2.3)                |
| P1       | M      | Bounded concurrency in `processQueue` (§4.1)               |
| P1       | XS     | ✅ Localhost-only guard on API routes (§4.2)               |
| P2       | S      | RDAP error category enum (§4.3)                            |
| P2       | S      | Storage migration shim (§5.1)                              |
| P2       | XS     | Keyboard support on card headers (§8)                      |
| P3       | M      | RDAP bootstrap registry caching (§4.4)                     |
