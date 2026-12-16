import { NextRequest, NextResponse } from "next/server";
import { COOKIE, verify } from "./app/api/themarc/auth";
import { signinPage } from "./app/api/themarc/signin-page";

/* /p/themarc (the MARC control panel) is for partners: Google sign-in, then an email allowlist (app/api/themarc/auth.ts).
   Without a valid session, pages show The MARC sign-in page (same URL) and the panel's own files get a 401. */
export const config = { matcher: ["/p/themarc", "/p/themarc/:path*"] };

export async function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/p/themarc/brand/")) return NextResponse.next();   // logo and favicons, for the sign-in pages
  if (await verify(req.cookies.get(COOKIE)?.value)) {
    const res = NextResponse.next();
    res.headers.set("cache-control", "private, no-store");
    return res;
  }
  const p = req.nextUrl.pathname;
  if (p !== "/p/themarc" && p !== "/p/themarc/" && !p.endsWith(".html")) return new NextResponse("sign in required", { status: 401 });
  const q = new URLSearchParams(req.nextUrl.search), out = q.has("signedout");
  q.delete("signedout");
  return signinPage({ next: p + (q.toString() ? `?${q}` : ""), msg: out ? "You are signed out." : undefined, tone: "info" });
}
