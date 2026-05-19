"use client";

import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

export type ScoreHistogramProps = {
  buckets: number[];
  threshold: number;
};

const chartConfig = {
  count: { label: "Names" },
  pass: { label: "Pass", color: "var(--color-emerald-500)" },
  near: { label: "Near-miss", color: "var(--color-amber-500)" },
  below: { label: "Below", color: "var(--color-zinc-500)" },
} satisfies ChartConfig;

export function ScoreHistogram({ buckets, threshold }: ScoreHistogramProps) {
  const data = buckets.map((count, i) => {
    const isPass = i >= threshold;
    const isNear = !isPass && i >= threshold - 1 && i > 0;
    const band: "pass" | "near" | "below" = isPass
      ? "pass"
      : isNear
        ? "near"
        : "below";
    return { score: String(i), count, band };
  });

  return (
    <ChartContainer
      config={chartConfig}
      className="aspect-auto h-24 w-full"
    >
      <BarChart
        accessibilityLayer
        data={data}
        margin={{ top: 4, right: 4, left: 4, bottom: 0 }}
      >
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="score"
          tickLine={false}
          axisLine={false}
          tickMargin={4}
        />
        <YAxis hide allowDecimals={false} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(value) => `Score ${value}`}
              indicator="dashed"
            />
          }
        />
        <Bar dataKey="count" radius={[3, 3, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.score} fill={`var(--color-${d.band})`} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
