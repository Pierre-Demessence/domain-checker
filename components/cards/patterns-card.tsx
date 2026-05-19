"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { type Dispatch, type SetStateAction } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Pattern } from "@/lib/patterns";
import type { Settings } from "@/lib/settings";
import { patternLabel } from "@/lib/ui-helpers";

export function PatternsCard({
  patterns,
  settings,
  setSettings,
  addPattern,
  addSuggested,
  updatePattern,
  removePattern,
  suggestionsLeft,
}: {
  patterns: Pattern[];
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  addPattern: () => void;
  addSuggested: (s: Pick<Pattern, "prefix" | "suffix" | "tld">) => void;
  updatePattern: (id: string, patch: Partial<Pattern>) => void;
  removePattern: (id: string) => void;
  suggestionsLeft: Array<Pick<Pattern, "prefix" | "suffix" | "tld">>;
}) {
  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() =>
          setSettings((s) => ({
            ...s,
            collapsed: { ...s.collapsed, patterns: !s.collapsed.patterns },
          }))
        }
      >
        <CardTitle className="flex items-center gap-2">
          {settings.collapsed.patterns ? (
            <ChevronRight className="size-4" />
          ) : (
            <ChevronDown className="size-4" />
          )}
          Patterns ({patterns.length})
        </CardTitle>
      </CardHeader>
      {settings.collapsed.patterns ? null : (
        <CardContent className="space-y-4">
          {patterns.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No patterns yet. Add one or pick a suggestion below.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">On</TableHead>
                  <TableHead>Prefix</TableHead>
                  <TableHead className="w-16">name</TableHead>
                  <TableHead>Suffix</TableHead>
                  <TableHead className="w-24">TLD</TableHead>
                  <TableHead className="w-24">Points</TableHead>
                  <TableHead>Preview</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {patterns.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Checkbox
                        checked={p.enabled}
                        onCheckedChange={(v) =>
                          updatePattern(p.id, { enabled: v === true })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={p.prefix}
                        onChange={(e) =>
                          updatePattern(p.id, { prefix: e.target.value })
                        }
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground italic">
                      name
                    </TableCell>
                    <TableCell>
                      <Input
                        value={p.suffix}
                        onChange={(e) =>
                          updatePattern(p.id, { suffix: e.target.value })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={p.tld}
                        onChange={(e) =>
                          updatePattern(p.id, {
                            tld: e.target.value.replace(/^\.+/, ""),
                          })
                        }
                        placeholder="com"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        value={p.points}
                        min={0}
                        onChange={(e) =>
                          updatePattern(p.id, {
                            points: Number(e.target.value) || 0,
                          })
                        }
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs">
                      {patternLabel(p)}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removePattern(p.id)}
                        aria-label="Remove pattern"
                      >
                        ×
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={addPattern}>+ Add pattern</Button>
          </div>

          {suggestionsLeft.length > 0 ? (
            <details className="group">
              <summary className="text-muted-foreground cursor-pointer text-sm select-none">
                Suggested patterns
              </summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {suggestionsLeft.map((s, i) => (
                  <Button
                    key={i}
                    variant="outline"
                    size="sm"
                    onClick={() => addSuggested(s)}
                  >
                    + {patternLabel(s)}
                  </Button>
                ))}
              </div>
            </details>
          ) : null}
        </CardContent>
      )}
    </Card>
  );
}
