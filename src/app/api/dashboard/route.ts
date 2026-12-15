import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/http";
import { getDashboard } from "@/services/dashboard";

export async function GET() {
  try {
    return NextResponse.json(await getDashboard());
  } catch (e) {
    return toErrorResponse(e);
  }
}
