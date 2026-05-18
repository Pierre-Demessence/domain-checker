# Domain Checker

Local single-user tool for vetting candidate brand names across user-defined
domain patterns. Server-side RDAP lookups, browser-side caching.

See [SPEC.md](./SPEC.md) for the full spec.

## Run

```pwsh
cd tools/domain-checker
pnpm install
pnpm dev
# open http://localhost:3001
```

## How it works

- Paste names (one per line) in the textarea.
- Configure patterns: prefix + `name` + suffix + tld + points.
- Click **Check all** → browser sends domains in batches to `/api/check`,
  which performs RDAP lookups via `https://rdap.org/domain/{domain}` with 8x
  concurrency.
- Results cached in `localStorage` (default 24h TTL).

## Optional live pricing

Copy `.env.local.example` to `.env.local` and set `PORKBUN_PRICING_ENABLED=1`
to fetch current renewal prices from Porkbun's free, unauthenticated pricing
endpoint (cached in-process for 12h). Without it, the tool falls back to the
static price table in `lib/pricing.ts`.

## Trust model

**Localhost / single-user only.** Do not expose the dev server to the
network. RDAP results are public; pricing API keys (if set) stay on the
server.
