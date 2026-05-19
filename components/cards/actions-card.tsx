"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { type Dispatch, type SetStateAction } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  DomainStatusFilter,
  NameStatusFilter,
  PausedState,
  ProgressState,
} from "@/lib/check-queue";
import type { Settings } from "@/lib/settings";

export function ActionsCard({
  settings,
  setSettings,
  running,
  paused,
  progress,
  hasResults,
  onRunCheck,
  onCopyMarkdown,
  onClearCache,
  nameStatusFilter,
  setNameStatusFilter,
  domainStatusFilter,
  setDomainStatusFilter,
  onForceRecheck,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  running: boolean;
  paused: PausedState | null;
  progress: ProgressState | null;
  hasResults: boolean;
  onRunCheck: () => void;
  onCopyMarkdown: () => void;
  onClearCache: () => void;
  nameStatusFilter: NameStatusFilter["value"];
  setNameStatusFilter: Dispatch<SetStateAction<NameStatusFilter["value"]>>;
  domainStatusFilter: DomainStatusFilter["value"];
  setDomainStatusFilter: Dispatch<SetStateAction<DomainStatusFilter["value"]>>;
  onForceRecheck: () => void;
}) {
  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() =>
          setSettings((s) => ({
            ...s,
            collapsed: { ...s.collapsed, actions: !s.collapsed.actions },
          }))
        }
      >
        <CardTitle className="flex items-center gap-2">
          {settings.collapsed.actions ? (
            <ChevronRight className="size-4" />
          ) : (
            <ChevronDown className="size-4" />
          )}
          Actions
        </CardTitle>
      </CardHeader>
      {settings.collapsed.actions ? null : (
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={onRunCheck} disabled={running || paused !== null}>
              {running ? "Checking…" : "Check all"}
            </Button>
            <Button
              variant="outline"
              onClick={onCopyMarkdown}
              disabled={!hasResults}
            >
              Copy as Markdown
            </Button>
            <Button variant="destructive" onClick={onClearCache}>
              Clear cache
            </Button>
            {progress ? (
              <span className="text-muted-foreground text-xs">
                {progress.done} / {progress.total} domains
                {progress.errors > 0
                  ? ` · ${progress.errors} error${progress.errors === 1 ? "" : "s"}`
                  : ""}
                {progress.current ? ` · ${progress.current}…` : ""}
              </span>
            ) : null}
          </div>

          <div className="border-border/50 flex flex-wrap items-end gap-2 border-t pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="nameStatusFilter" className="text-xs">
                Name status
              </Label>
              <Select
                value={nameStatusFilter}
                onValueChange={(v) =>
                  setNameStatusFilter(v as NameStatusFilter["value"])
                }
              >
                <SelectTrigger id="nameStatusFilter" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="passing">Passing</SelectItem>
                  <SelectItem value="not-passing">Not passing</SelectItem>
                  <SelectItem value="all">All</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="domainStatusFilter" className="text-xs">
                Domain status
              </Label>
              <Select
                value={domainStatusFilter}
                onValueChange={(v) =>
                  setDomainStatusFilter(v as DomainStatusFilter["value"])
                }
              >
                <SelectTrigger id="domainStatusFilter" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="available">Available</SelectItem>
                  <SelectItem value="unavailable">Unavailable</SelectItem>
                  <SelectItem value="all">All</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="secondary"
              onClick={onForceRecheck}
              disabled={running || paused !== null || !hasResults}
            >
              Force re-check
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
