import type { Pattern } from "./patterns";

export interface Settings {
  threshold: number;
  maxPriceUsdPerYear: number;
  collapsed: {
    names: boolean;
    patterns: boolean;
    settings: boolean;
    actions: boolean;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  threshold: 1,
  maxPriceUsdPerYear: 0,
  collapsed: {
    names: false,
    patterns: false,
    settings: false,
    actions: false,
  },
};

export const SUGGESTED_PATTERNS: Array<
  Pick<Pattern, "prefix" | "suffix" | "tld">
> = [
  { prefix: "", suffix: "", tld: "com" },
  { prefix: "", suffix: "", tld: "app" },
  { prefix: "", suffix: "", tld: "io" },
  { prefix: "", suffix: "", tld: "dev" },
  { prefix: "", suffix: "", tld: "ai" },
  { prefix: "get", suffix: "", tld: "com" },
  { prefix: "", suffix: "app", tld: "com" },
  { prefix: "use", suffix: "", tld: "com" },
];

export const NAMES_CAP = 1000;

export function makePatternId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
