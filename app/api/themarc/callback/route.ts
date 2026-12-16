import { NextRequest, NextResponse } from "next/server";
import { COOKIE, MAX_AGE, STATE_COOKIE, allowed, decodeJwtPayload, sign } from "../auth";
import { signinPage } from "../signin-page";

export const runtime = "edge";

const page = (msg: string, status: number) => signinPage({ msg, status });

/* Google redirects here: check state, swap the code for an ID token, check the email, set the session. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const [state, next] = (req.cookies.get(STATE_COOKIE)?.value || "").split("|");
  if (!state || q.get("state") !== state || !q.get("code")) return page("Sign-in expired. Please try again.", 400);

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: q.get("code")!,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: `${req.nextUrl.origin}/api/themarc/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!r.ok) return page("Google did not accept the sign-in. Please try again.", 502);
  // the ID token comes straight from Google's token endpoint over TLS, so its claims can be read without re-verifying the signature
  const c = decodeJwtPayload((await r.json()).id_token || "");
  const email = String(c.email || "");
  if (c.aud !== process.env.GOOGLE_CLIENT_ID || !c.email_verified || !email) return page("Could not read a verified email from Google.", 400);
  if (!allowed(email)) return page(`${email} does not have access to The MARC. Email hayden@helivan.io to request access, or sign in with another account.`, 403);

  const res = NextResponse.redirect(new URL(next || "/p/themarc", req.nextUrl.origin));
  res.cookies.set(COOKIE, await sign(email), { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: MAX_AGE });
  res.cookies.delete({ name: STATE_COOKIE, path: "/api/themarc" });
  return res;
}
