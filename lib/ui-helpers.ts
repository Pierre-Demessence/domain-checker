import type { CheckResult, Pattern } from "./patterns";

export type StatusLike =
  | CheckResult["status"]
  | "skipped"
  | "too-expensive"
  | "disabled"
  | "?";

export function statusBadgeClass(status: StatusLike): string {
  switch (status) {
    case "available":
      return "border-transparent bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20";
    case "registered":
      return "border-transparent bg-red-500/20 text-red-300";
    case "too-expensive":
      return "border-transparent bg-orange-500/20 text-orange-300";
    case "dropping":
      return "border-transparent bg-amber-500/15 text-amber-300";
    case "rate-limited":
      return "border-transparent bg-orange-500/25 text-orange-200";
    case "error":
      return "border-transparent bg-rose-600/30 text-rose-200";
    case "skipped":
    case "disabled":
    case "?":
    default:
      return "border-transparent bg-zinc-700/40 text-zinc-400";
  }
}

export function patternLabel(
  p: Pick<Pattern, "prefix" | "suffix" | "tld">,
): string {
  return p.prefix || p.suffix
    ? `${p.prefix}[name]${p.suffix}.${p.tld}`
    : `.${p.tld}`;
}
