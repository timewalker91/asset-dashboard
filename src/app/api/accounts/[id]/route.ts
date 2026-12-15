import { NextResponse } from "next/server";
import { parseBody, readJson, toErrorResponse } from "@/lib/http";
import { accountUpdateSchema } from "@/lib/validation";
import {
  deleteAccount,
  getAccountDetail,
  updateAccount,
} from "@/services/accounts";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await getAccountDetail(id));
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const data = parseBody(accountUpdateSchema, await readJson(request));
    return NextResponse.json(await updateAccount(id, data));
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await deleteAccount(id));
  } catch (e) {
    return toErrorResponse(e);
  }
}
