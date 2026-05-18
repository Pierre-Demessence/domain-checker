import { NextResponse } from "next/server";

import { getAllPrices, pricingMode } from "@/lib/pricing";

export async function GET() {
  const prices = await getAllPrices();
  return NextResponse.json({ mode: pricingMode(), prices });
}
