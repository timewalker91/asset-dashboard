import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/http";
import { refreshPrices } from "@/services/prices";

export async function POST() {
  try {
    return NextResponse.json(await refreshPrices());
  } catch (e) {
    return toErrorResponse(e);
  }
}
