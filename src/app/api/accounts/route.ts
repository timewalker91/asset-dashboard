import { NextResponse } from "next/server";
import { parseBody, readJson, toErrorResponse } from "@/lib/http";
import { accountCreateSchema } from "@/lib/validation";
import { createAccount, listAccounts } from "@/services/accounts";

export async function GET() {
  try {
    return NextResponse.json(await listAccounts());
  } catch (e) {
    return toErrorResponse(e);
  }
}

export async function POST(request: Request) {
  try {
    const data = parseBody(accountCreateSchema, await readJson(request));
    return NextResponse.json(await createAccount(data), { status: 201 });
  } catch (e) {
    return toErrorResponse(e);
  }
}
