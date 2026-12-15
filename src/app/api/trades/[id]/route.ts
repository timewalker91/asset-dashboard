import { NextResponse } from "next/server";
import { parseBody, toErrorResponse } from "@/lib/http";
import { tradeUpdateSchema } from "@/lib/validation";
import { deleteTrade, updateTrade } from "@/services/trades";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const data = parseBody(tradeUpdateSchema, await request.json());
    return NextResponse.json(await updateTrade(id, data));
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await deleteTrade(id));
  } catch (e) {
    return toErrorResponse(e);
  }
}
