# Migrate UI to shadcn/ui + Tailwind v4

**Status**: in progress · **Date**: 2026-05-18

Replace the 248-line custom `globals.css` and the 631-line `app/page.tsx`
with shadcn/ui primitives on top of Tailwind v4. Goal: drop both files by
~60% by deleting reinvented Button/Card/Table/Badge/Input/Select markup.

## Setup

- Tailwind v4 + PostCSS configured by `shadcn init`.
- Base color: `zinc` (matches the current dark-grey palette).
- Style: default.

## Component map (old → new)

| Old                                       | New                                                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `.panel` div                              | `Card` + `CardHeader` + `CardTitle` + `CardContent`                                                   |
| `button` (primary/secondary/danger/ghost) | `Button` with `variant="default" \| "outline" \| "destructive" \| "ghost"`                            |
| `.badge.available/.registered/...`        | `Badge` with `variant="default" \| "destructive" \| "outline" \| "secondary"` + a small custom mapper |
| `<input type="text/number"/>`             | `Input`                                                                                               |
| `<textarea>`                              | `Textarea`                                                                                            |
| `<select>`                                | `Select` (`SelectTrigger`, `SelectContent`, `SelectItem`)                                             |
| `<input type="checkbox"/>`                | `Checkbox`                                                                                            |
| `.pattern-table` / `.results-table`       | `Table` (`TableHeader`, `TableRow`, `TableCell`)                                                      |
| `.error-banner`                           | `Alert` with `variant="destructive"`                                                                  |
| `.score-pill`                             | `Badge` (`variant="outline"` for fail, default for pass)                                              |

## Tasks

- [x] Plan
- [x] Install Tailwind v4 + shadcn deps
- [x] `pnpm dlx shadcn@latest init` (zinc, default)
- [x] Add components: button, card, input, textarea, select, checkbox, table, badge, alert, label
- [x] Refactor `app/layout.tsx` (Tailwind body class)
- [x] Refactor `app/page.tsx` end-to-end
- [x] Slim `app/globals.css` to Tailwind directives + theme tokens
- [x] Typecheck
- [x] E2E in browser
- [x] Peer review
