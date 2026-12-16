import { NextRequest, NextResponse } from "next/server";
import { COOKIE, MAX_AGE, STATE_COOKIE, allowed, decodeJwtPayload, sign } from "../auth";

export const runtime = "edge";

const page = (msg: string, status: number) =>
  new NextResponse(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>the marc · helivan</title>` +
      `<body style="font:15px/1.5 Inter,system-ui,sans-serif;max-width:480px;margin:18vh auto;padding:0 16px;color:#263c5c;background:#f4f7fc">` +
      `<h1 style="font-size:20px;color:#0a1638">the marc</h1><p>${msg}</p><p><a href="/api/themarc/login">sign in with another account</a> · <a href="/">helivan.io</a></p>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } },
  );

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
  if (!allowed(email)) return page(`${email.replace(/[<>&"]/g, "")} does not have access. Ask Helivan to add you.`, 403);

  const res = NextResponse.redirect(new URL(next || "/p/themarc", req.nextUrl.origin));
  res.cookies.set(COOKIE, await sign(email), { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: MAX_AGE });
  res.cookies.delete({ name: STATE_COOKIE, path: "/api/themarc" });
  return res;
}
