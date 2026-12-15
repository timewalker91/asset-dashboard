import { NextResponse } from "next/server";
import { parseBody, readJson, toErrorResponse } from "@/lib/http";
import { assetCreateSchema } from "@/lib/validation";
import { createAsset, listAssets } from "@/services/assets";

export async function GET() {
  try {
    return NextResponse.json(await listAssets());
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function POST(request: Request) {
  try {
    const data = parseBody(assetCreateSchema, await readJson(request));
    return NextResponse.json(await createAsset(data), { status: 201 });
  } catch (e) {
    return toErrorResponse(e);
  }
}
