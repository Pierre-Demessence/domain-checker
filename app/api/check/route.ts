import { NextResponse } from "next/server";

import { checkDomainsBulk } from "@/lib/rdap";
import { isValidDomainLabel } from "@/lib/patterns";

interface CheckRequest {
  domains?: unknown;
}

const MAX_DOMAINS_PER_REQUEST = 500;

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

  if (!Array.isArray(body.domains)) {
    return NextResponse.json(
      { error: "Body must be { domains: string[] }" },
      { status: 400 },
    );
  }

  if (body.domains.length > MAX_DOMAINS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Too many domains (max ${MAX_DOMAINS_PER_REQUEST})` },
      { status: 400 },
    );
  }

  const cleaned: string[] = [];
  for (const candidate of body.domains) {
    const domain = validateDomain(candidate);
    if (domain && !cleaned.includes(domain)) cleaned.push(domain);
  }

  if (cleaned.length === 0) {
    return NextResponse.json({ results: [] });
  }

  const results = await checkDomainsBulk(cleaned);
  return NextResponse.json({ results });
}
