import { NextResponse } from "next/server";
import { parseBody, readJson, toErrorResponse } from "@/lib/http";
import { assetUpdateSchema } from "@/lib/validation";
import {
  deleteAsset,
  getAssetDetail,
  updateAsset,
} from "@/services/assets";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await getAssetDetail(id));
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const data = parseBody(assetUpdateSchema, await readJson(request));
    return NextResponse.json(await updateAsset(id, data));
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await deleteAsset(id));
  } catch (e) {
    return toErrorResponse(e);
  }
}
