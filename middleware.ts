import { NextRequest, NextResponse } from "next/server";

/* /p/themarc (the MARC control panel) is for partners: HTTP basic auth against THEMARC_PASSWORD (any user name).
   Fails closed: if the variable is not set, the page is not served. */
export const config = { matcher: ["/p/themarc", "/p/themarc/:path*"] };

const ask = () =>
  new NextResponse("password required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="the marc", charset="UTF-8"' } });

export function middleware(req: NextRequest) {
  const want = process.env.THEMARC_PASSWORD;
  if (!want) return new NextResponse("not available", { status: 503 });
  const h = req.headers.get("authorization") || "";
  if (!h.startsWith("Basic ")) return ask();
  let pass = "";
  try {
    const s = atob(h.slice(6));
    pass = s.slice(s.indexOf(":") + 1);
  } catch {
    return ask();
  }
  if (pass.length !== want.length) return ask();
  let d = 0;
  for (let i = 0; i < want.length; i++) d |= pass.charCodeAt(i) ^ want.charCodeAt(i);
  return d === 0 ? NextResponse.next() : ask();
}
