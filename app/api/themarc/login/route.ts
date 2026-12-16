import { NextRequest, NextResponse } from "next/server";
import { STATE_COOKIE, randomState } from "../auth";

export const runtime = "edge";

/* Start Google sign-in; the state cookie carries the CSRF check and where to go afterwards. */
export function GET(req: NextRequest) {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) return new NextResponse("sign-in is not configured", { status: 503 });
  const next = req.nextUrl.searchParams.get("next") || "/p/themarc";
  const state = randomState();
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: id,
    redirect_uri: `${req.nextUrl.origin}/api/themarc/callback`,
    response_type: "code",
    scope: "openid email",
    state,
    prompt: "select_account",
  }).toString();
  const res = NextResponse.redirect(u);
  res.cookies.set(STATE_COOKIE, `${state}|${next.startsWith("/p/themarc") ? next : "/p/themarc"}`, {
    httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/api/themarc", maxAge: 600,
  });
  return res;
}
