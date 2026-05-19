"use client";

import { ExternalLink } from "lucide-react";

export function TrademarkLinks({ name }: { name: string }) {
  const q = encodeURIComponent(name);
  const onClick = (url: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(name).catch(() => {});
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };
  return (
    <div className="flex flex-nowrap gap-1 text-xs font-normal">
      <button
        type="button"
        onClick={() => onClick(`https://tmsearch.uspto.gov/`)}
        className="border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground inline-flex items-center gap-1 rounded border px-1.5 py-0.5"
        title={`Open USPTO TMSearch (name "${name}" copied to clipboard — paste it in the search box)`}
      >
        USPTO
        <ExternalLink className="size-3" />
      </button>
      <button
        type="button"
        onClick={() =>
          onClick(
            `https://www.tmdn.org/tmview/#/tmview/results?page=1&pageSize=30&criteria=C&basicSearch=${q}`,
          )
        }
        className="border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground inline-flex items-center gap-1 rounded border px-1.5 py-0.5"
        title={`Search TMview for "${name}" — covers US + EU + ~80 offices (also copies name to clipboard)`}
      >
        TMview
        <ExternalLink className="size-3" />
      </button>
    </div>
  );
}
