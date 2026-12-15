import { NextResponse } from "next/server";
import { parseBody, readJson, toErrorResponse } from "@/lib/http";
import { tradeCreateSchema } from "@/lib/validation";
import { createTrade, listTrades } from "@/services/trades";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    return NextResponse.json(
      await listTrades({
        accountId: searchParams.get("accountId") ?? undefined,
        assetId: searchParams.get("assetId") ?? undefined,
      }),
    );
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function POST(request: Request) {
  try {
    const data = parseBody(tradeCreateSchema, await readJson(request));
    return NextResponse.json(await createTrade(data), { status: 201 });
  } catch (e) {
    return toErrorResponse(e);
  }
}
