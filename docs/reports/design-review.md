# Design Review

UX and product-feature audit of the domain-checker as of commit `504e044`.
"Design" here covers feature surface, interaction flow, and visual polish —
not pixel-level styling. Items are grouped by area and tagged with rough
effort (S/M/L) and rough impact (low/med/high).

## 1. Pattern authoring

### 1.1 Bulk-import patterns

**Impact: high · Effort: S**

Adding 10 patterns today = 10× (click "Add" → fill 3 inputs → maybe set
points). The data is one-line per pattern. Add a "Paste patterns"
modal that accepts:

```
[name].com
get[name].com   2
[name]app.com
.io             3
```

…and parses to `{prefix, suffix, tld, points}`. Mirrors the existing
free-text `Names` textarea and matches how power users think about
patterns (as a template grammar, not a form).

### 1.2 Per-pattern price override is in the data model but not the UI

**Impact: med · Effort: S**

`Pattern.priceUsdPerYear: number | null` exists in `lib/patterns.ts`
and `lib/scoring.ts` reads it (`effectivePrice = result.priceUsdPerYear
?? pattern.priceUsdPerYear`). The UI never exposes it.

Two options:

- Add an editable "Price override $/yr" column (decision: visible only
  when expanded, to keep the row compact).
- Drop the field entirely if you don't want users overriding.

Right now it's dead code with a confusing fallback path.

### 1.3 First-run friction

**Impact: med · Effort: XS**

When patterns are empty, the "Suggested patterns" `<details>` is
collapsed. Open it by default the first time the user lands with zero
patterns. After the first pattern is added, restore current behavior.

### 1.4 "Add pattern" lands at the bottom

**Impact: low · Effort: XS**

A blank row appears below the existing list. Scroll if the table is
long. Focus the prefix input automatically (`autoFocus` on the freshly-
created row) and scroll it into view.

## 2. Names input

### ✅ 2.1 200 names is the silent cap

**Impact: low · Effort: XS**

`normalizedNames.slice(0, 200)` truncates without telling the user.
Show "showing 200 of 247 — paste fewer or split into batches" inline.

### ✅ 2.2 Invalid lines disappear silently

**Impact: med · Effort: S**

`isValidName` filters out anything with non-ASCII / leading hyphen /
etc. The user sees the line in their textarea but no Results row.
Surface a small counter: "3 lines ignored (invalid: `naïve`,
`-hello`, `foo.bar`)". Click to expand details.

### 2.3 No paste-from-clipboard helpers

**Impact: low · Effort: S**

Common name lists come from spreadsheets (one cell per name) or
comma-separated. Today the user must reformat. On paste, sniff for
commas/tabs/semicolons and offer "Split into lines?".

## 3. Results table

### ✅ 3.1 No score histogram / summary

**Impact: high · Effort: S**

With 200 names you scroll a lot before seeing patterns. Above the
table:

```
198 names checked · 12 pass (≥ 3 pts) · 47 near-miss (≥ 2 pts) · 139 hopeless
[bar chart of score distribution]
```

Lets the user immediately tell "is my threshold reasonable?" without
A/B-ing it manually.

### 3.2 Sorting is opaque

**Impact: med · Effort: S**

`sortScored` runs once; the user can't change it. Add column-header
click-to-sort for:

- Name (alphabetical)
- Score (current default)
- Cheapest available pattern price
- # of available patterns

Persist last-used sort in `settings`.

### 3.3 Tie-breaker: short names should win

**Impact: low · Effort: XS**

When two names tie on score, sort by length ascending (shorter names
are usually better brands). Today the order is whatever insertion-
order `Map` gives, which surprises.

### 3.4 No row-level diff after re-check

**Impact: med · Effort: M**

If a domain flips `registered → available` between runs, today the row
looks the same. Briefly highlight rows whose status changed (yellow
flash, or a 🆕 badge that fades over the next minute) so the user
notices catches.

### 3.5 "Available domains" needs a one-click next step

**Impact: high · Effort: S**

When a domain is `available`, the user's next action is *register it
somewhere*. Today: copy-paste into a registrar. Add an "Open in
registrar" link per available row, configurable in Settings (default:
Porkbun search URL). Or a "Copy all available domains" button that
puts the list on the clipboard.

## 4. Filters & re-check

### 4.1 Two filter dropdowns + "Force re-check" is confusing

**Impact: med · Effort: M**

The two `Select`s ("Name status", "Domain status") govern *only* the
Force re-check button, not the visible Results. New users assume
they filter the table.

Either:

- Make filters apply to the table view too (preferred), with the
  Force re-check button operating on the visible set, or
- Label the filter group "Re-check filters" inline and move it next to
  the button.

### 4.2 No "re-check anything cached > N days"

**Impact: med · Effort: S**

Common workflow: "I last ran this 2 weeks ago, refresh stale entries."
Today the user must clear cache (nukes everything) or trigger Force
re-check on filters that don't align with staleness. Add a "Re-check
stale" button parameterized by an age slider.

### 4.3 Pause/resume affordance

**Impact: low · Effort: S**

Today the only pause is the rate-limit auto-pause. Add a manual Pause
button next to "Checking…" so the user can free up bandwidth without
losing progress.

## 5. Scoring model

### 5.1 Penalty for `registered .com`

**Impact: med · Effort: M**

Currently every pattern is "+points if available". But a name where
`.com` is registered (especially by a competitor) is meaningfully
worse than one where `.com` is available. Add an optional "if
registered: penalize N points" per pattern, or a global toggle
"penalize registered `.com` by 2 pts".

### 5.2 "Available .com" multiplier

**Impact: low · Effort: S**

Most users care about `.com` disproportionately. A built-in "x2
points if the .com pattern resolves to available" toggle skips a lot
of hand-tuning. Compose-able with §5.1.

### 5.3 Visual score / threshold relationship

**Impact: low · Effort: XS**

Today the badge reads `3 / 1` (total / threshold). The "max possible"
is only in the `title=` tooltip. A small grey `/ 4` after the total
(showing max possible) makes the ceiling visible without hover.

## 6. Trademark workflow

### 6.1 USPTO link doesn't deep-link

**Impact: med · Effort: S**

`https://tmsearch.uspto.gov/` is the bare landing; the user must paste
the (already-copied) name. The clipboard copy is a clever workaround
but discoverability suffers — users miss the "ctrl+v" cue. Either:

- show a brief "📋 copied — paste in search box" toast, or
- find the actual TMSearch deep-link URL pattern (TMview already
  works as a deep link)

### 6.2 Built-in deny-list pre-filter

**Impact: high · Effort: S**

A short static list of well-known trademark stems (`apple`, `meta`,
`google`, `nike`, `amazon`, …) catches the worst names before any
RDAP fires. Render them with a 🚫 badge in Results and skip the
RDAP call entirely. ~30 entries gets 80% of the value.

### 6.3 Pronounceability / dictionary collisions

**Impact: low · Effort: M**

Flag names that are common English words (CMU/CELEX dictionary
lookup, ~5MB) — usually they're harder to trademark and `.com` is
gone. A simple `is_dictionary_word: boolean` per name shown as a
small icon.

## 7. Pricing

### 7.1 Cheapest-registrar column

**Impact: high · Effort: M**

Porkbun renewal is one signal; Cloudflare ($9.15 .com), Spaceship,
Namecheap differ a lot — especially on `.ai`/`.io`. A static
per-TLD per-registrar table (manually maintained) displayed as
"cheapest: Cloudflare $9.15 / 12mo" is more useful than the single
Porkbun number.

### 7.2 Multi-year pricing

**Impact: low · Effort: S**

Premium TLDs amortize differently. A toggle "1y / 5y / 10y" recomputes
the displayed prices and the `maxPriceUsdPerYear` filter accordingly.

### 7.3 Pricing-source indicator

**Impact: low · Effort: XS**

Today the user has no clue whether prices are static or live. Tiny
footer note: "Prices: Porkbun renewal, fetched 11 minutes ago" or
"Prices: static fallback table". Lets the user trust (or distrust)
the numbers.

## 8. Sharing & exports

### 8.1 Shareable URL

**Impact: med · Effort: S**

Encode `{names, patterns, settings}` to base64url in the URL hash.
"Copy share link" button. Lets the user snapshot a session, send it
to themselves on another machine, or paste it in a doc.

### 8.2 Export to CSV / JSON

**Impact: med · Effort: S**

Today only "Copy as Markdown". Add CSV (one row per domain) and JSON
(structured) — both common for follow-up analysis in a spreadsheet
or script.

### 8.3 Saved sessions

**Impact: med · Effort: M**

`localStorage` could hold N named slots: "Sprint 12 candidates",
"Pet project names". A dropdown to switch. Each slot stores
`{names, patterns, settings, cache}`. Useful when comparing distinct
projects without losing state.

## 9. Visual polish

### 9.1 Light mode is broken

**Impact: med · Effort: M**

`statusBadgeClass` hard-codes dark-mode-only colors
(`text-emerald-300`, `bg-emerald-500/15`). `:root` defines the
light-mode palette, so the host page is fine, but the badges look
washed out. Either:

- commit to dark mode only (drop the `:root` light tokens), or
- add light-mode variants
  (`light:text-emerald-700 light:bg-emerald-100`).

### 9.2 Card headers click-to-collapse is non-obvious

**Impact: low · Effort: XS**

The chevron is small and grey. Add a faint hover background
(`hover:bg-muted/30`) on the `CardHeader` to signal interactivity.

### 9.3 Trademark column on narrow viewports

**Impact: low · Effort: S**

`w-48` for Trademark plus `w-48` Name plus `w-32` Score eats a lot of
horizontal space. On <900px viewports, collapse Trademark to a single
icon-button that opens a popover with both links.

## 10. Empty / error states

### 10.1 Empty Results state is bland

**Impact: low · Effort: XS**

"Add names + patterns and click Check all" is fine but anonymous.
A small illustration or example screenshot reduces blank-page anxiety
for first-time users.

### 10.2 Rate-limit alert wording

**Impact: low · Effort: XS**

"RDAP rate-limited" is accurate but jargon-y. Suggest: "Slow down —
the public lookup service is throttling us. Resuming in 47s." More
human; less alarming.

### 10.3 No global undo

**Impact: low · Effort: L**

Clearing all patterns or deleting a row is permanent. A 5-second
"Undo" toast on destructive actions (clear cache, remove pattern,
clear names) is a cheap safety net.

## Priority matrix

| Priority | Effort | Item                                                      |
| -------- | ------ | --------------------------------------------------------- |
| P0       | S      | Score-distribution summary above results (§3.1)           |
| P0       | S      | Bulk-import patterns (§1.1)                               |
| P0       | S      | Filters apply to table, not just re-check (§4.1)          |
| P0       | S      | "Open in registrar" for available rows (§3.5)             |
| P0       | S      | Built-in trademark deny-list pre-filter (§6.2)            |
| P1       | S      | Cheapest-registrar column (§7.1)                          |
| P1       | S      | Sortable result columns (§3.2)                            |
| P1       | S      | Pricing-source indicator (§7.3)                           |
| P1       | M      | Penalty for registered .com (§5.1)                        |
| P2       | M      | Light-mode badges (§9.1)                                  |
| P2       | M      | Saved sessions (§8.3)                                     |
| P2       | M      | Row-level diff after re-check (§3.4)                      |
| P3       | M      | Pronounceability / dictionary check (§6.3)                |
