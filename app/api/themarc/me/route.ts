import { NextRequest, NextResponse } from "next/server";
import { COOKIE, verify } from "../auth";

export const runtime = "edge";

/* who is signed in (the panel's audit log records actions under this email); ?out signs out */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.has("out")) {
    const res = NextResponse.redirect(new URL("/p/themarc?signedout", req.nextUrl.origin));
    res.cookies.delete(COOKIE);
    return res;
  }
  const email = await verify(req.cookies.get(COOKIE)?.value);
  return NextResponse.json({ email }, { status: email ? 200 : 401, headers: { "cache-control": "no-store" } });
}
