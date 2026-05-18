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

export async function POST(request: Request) {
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
