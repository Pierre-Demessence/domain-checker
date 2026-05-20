"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { NAMES_CAP, type Settings } from "@/lib/settings";

export interface NameParse {
  names: string[];
  invalid: string[];
  duplicates: number;
  truncated: number;
}

// Delay before pushing the textarea value up to the parent so that heavy
// derivations (parse, score, cache hydration, localStorage write) don't run
// on every keystroke.
const COMMIT_DELAY_MS = 200;

export function NamesCard({
  namesText,
  setNamesText,
  settings,
  setSettings,
  nameParse,
  normalizedNamesCount,
}: {
  namesText: string;
  setNamesText: Dispatch<SetStateAction<string>>;
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  nameParse: NameParse;
  normalizedNamesCount: number;
}) {
  const [localText, setLocalText] = useState(namesText);
  // Tracks the last value we pushed to the parent so we can distinguish
  // external updates (hydration, clear) from echoes of our own commits.
  const lastPushedRef = useRef(namesText);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (namesText !== lastPushedRef.current) {
      lastPushedRef.current = namesText;
      setLocalText(namesText);
    }
  }, [namesText]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() =>
          setSettings((s) => ({
            ...s,
            collapsed: { ...s.collapsed, names: !s.collapsed.names },
          }))
        }
      >
        <CardTitle className="flex items-center gap-2">
          {settings.collapsed.names ? (
            <ChevronRight className="size-4" />
          ) : (
            <ChevronDown className="size-4" />
          )}
          Names ({normalizedNamesCount})
        </CardTitle>
      </CardHeader>
      {settings.collapsed.names ? null : (
        <CardContent className="space-y-2">
          <Textarea
            value={localText}
            onChange={(e) => {
              const v = e.target.value;
              setLocalText(v);
              if (timerRef.current) clearTimeout(timerRef.current);
              timerRef.current = setTimeout(() => {
                lastPushedRef.current = v;
                setNamesText(v);
              }, COMMIT_DELAY_MS);
            }}
            onBlur={() => {
              if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
              }
              if (localText !== lastPushedRef.current) {
                lastPushedRef.current = localText;
                setNamesText(localText);
              }
            }}
            placeholder={"eutoria\nlumicor\nyutoria"}
            spellCheck={false}
            rows={8}
            className="max-h-64 resize-y overflow-y-auto font-mono"
          />
          <p className="text-muted-foreground text-xs">
            One per line. Max {NAMES_CAP}. ASCII letters, digits, hyphens only.
          </p>
          {nameParse.truncated > 0 ? (
            <p className="text-xs text-amber-300">
              Showing {NAMES_CAP} of {NAMES_CAP + nameParse.truncated} valid
              names — {nameParse.truncated} ignored beyond the cap.
            </p>
          ) : null}
          {nameParse.duplicates > 0 ? (
            <p className="text-muted-foreground text-xs">
              {nameParse.duplicates} duplicate
              {nameParse.duplicates === 1 ? "" : "s"} ignored.
            </p>
          ) : null}
          {nameParse.invalid.length > 0 ? (
            <details className="text-xs">
              <summary className="cursor-pointer text-amber-300 select-none">
                {nameParse.invalid.length} invalid line
                {nameParse.invalid.length === 1 ? "" : "s"} ignored
              </summary>
              <ul className="text-muted-foreground mt-1 ml-4 list-disc font-mono">
                {nameParse.invalid.slice(0, 50).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
                {nameParse.invalid.length > 50 ? (
                  <li className="list-none">
                    …and {nameParse.invalid.length - 50} more
                  </li>
                ) : null}
              </ul>
            </details>
          ) : null}
        </CardContent>
      )}
    </Card>
  );
}
