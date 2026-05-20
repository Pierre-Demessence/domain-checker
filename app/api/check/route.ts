import { NextResponse } from "next/server";

import { isValidDomainLabel } from "@/lib/patterns";
import { fetchRdap } from "@/lib/rdap";

interface CheckRequest {
  domain?: unknown;
}

function validateDomain(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > 253) return null;
  const labels = trimmed.split(".");
  if (labels.length < 2) return null;
  for (const label of labels) {
    if (!isValidDomainLabel(label)) return null;
  }
  return trimmed;
}

function isLocalHost(host: string): boolean {
  // host may include a port, e.g. "localhost:3001" or "[::1]:3001"
  const bare = host.replace(/:\d+$/, "");
  // RFC 6761: `localhost` and any `*.localhost` subdomain are loopback-only,
  // so they're safe to allow (covers reverse-proxy setups like Traefik).
  return (
    bare === "localhost" ||
    bare === "127.0.0.1" ||
    bare === "[::1]" ||
    bare.endsWith(".localhost")
  );
}

export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (!isLocalHost(host)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: CheckRequest;
  try {
    body = (await request.json()) as CheckRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const domain = validateDomain(body.domain);
  if (!domain) {
    return NextResponse.json(
      { error: "Body must be { domain: string }" },
      { status: 400 },
    );
  }

  const result = await fetchRdap(domain);
  return NextResponse.json({ result });
}
