"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { type Dispatch, type SetStateAction } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Settings } from "@/lib/settings";

export function SettingsCard({
  settings,
  setSettings,
  maxPossiblePoints,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  maxPossiblePoints: number;
}) {
  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() =>
          setSettings((s) => ({
            ...s,
            collapsed: { ...s.collapsed, settings: !s.collapsed.settings },
          }))
        }
      >
        <CardTitle className="flex items-center gap-2">
          {settings.collapsed.settings ? (
            <ChevronRight className="size-4" />
          ) : (
            <ChevronDown className="size-4" />
          )}
          Settings
        </CardTitle>
      </CardHeader>
      {settings.collapsed.settings ? null : (
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="threshold">
                Min-points threshold (max {maxPossiblePoints})
              </Label>
              <Input
                id="threshold"
                type="number"
                value={settings.threshold}
                min={0}
                max={maxPossiblePoints > 0 ? maxPossiblePoints : undefined}
                onChange={(e) => {
                  const raw = Number(e.target.value) || 0;
                  const clamped =
                    maxPossiblePoints > 0
                      ? Math.min(raw, maxPossiblePoints)
                      : raw;
                  setSettings((s) => ({
                    ...s,
                    threshold: Math.max(0, clamped),
                  }));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="maxPrice">Max price USD/yr (0 = no limit)</Label>
              <Input
                id="maxPrice"
                type="number"
                value={settings.maxPriceUsdPerYear}
                min={0}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    maxPriceUsdPerYear: Number(e.target.value) || 0,
                  }))
                }
              />
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
