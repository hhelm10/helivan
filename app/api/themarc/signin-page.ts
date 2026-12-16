import { NextResponse } from "next/server";

/* The MARC sign-in page: served at /p/themarc (and any panel page) when nobody is signed in, and for sign-in errors.
   The button starts Google sign-in (/api/themarc/login), which comes back to `next`. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function signinPage(opts: { next?: string; msg?: string; tone?: "error" | "info"; status?: number } = {}) {
  const next = opts.next && opts.next.startsWith("/p/themarc") ? opts.next : "/p/themarc";
  const href = `/api/themarc/login?next=${encodeURIComponent(next)}`;
  const note = opts.msg ? `<p class="msg ${opts.tone || "error"}" role="${opts.tone === "info" ? "status" : "alert"}">${esc(opts.msg)}</p>` : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in · The MARC</title><meta name="robots" content="noindex">
<link rel="icon" href="/p/themarc/brand/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/p/themarc/brand/favicon-32.png"><link rel="apple-touch-icon" href="/p/themarc/brand/favicon-180.png">
<style>
:root { --night: #0f2321; --night2: #18332f; --line: #2f4743; --mint: #8fd1c8; --soft: #9fb3b0; --ink: #ffffff; --teal: #0e7c74; --alarm: #ff8a80; }
* { box-sizing: border-box; }
html, body { height: 100%; }
body { margin: 0; background: var(--night); color: var(--ink); font: 15px/1.5 Arial, "Helvetica Neue", Helvetica, "Liberation Sans", sans-serif; display: grid; grid-template-rows: 1fr auto; }
main { display: grid; place-items: center; padding: 40px 16px; }
.card { width: min(400px, 100%); background: var(--night2); border-radius: 12px; padding: 36px 32px 30px; display: grid; gap: 22px; }
.lockup { display: block; width: 132px; height: auto; }
h1 { font: 700 26px/1.2 Cambria, Caladea, Georgia, serif; margin: 0 0 6px; }
.lede { margin: 0; color: var(--soft); font-size: 14.5px; }
.g { display: flex; align-items: center; justify-content: center; gap: 12px; min-height: 46px; padding: 0 18px; border-radius: 8px; background: #ffffff; color: #1f1f1f; text-decoration: none; font-weight: 700; font-size: 15px; border: 1px solid #dadce0; }
.g:hover { background: #f2f6f5; }
.g:focus-visible { outline: 2px solid var(--mint); outline-offset: 3px; }
.g svg { width: 18px; height: 18px; flex: none; }
.msg { margin: 0; padding: 10px 12px; border-radius: 8px; font-size: 13.5px; background: rgba(255, 138, 128, 0.12); color: var(--alarm); }
.msg.info { background: rgba(143, 209, 200, 0.12); color: var(--mint); }
.fine { margin: 0; color: var(--soft); font-size: 12.5px; border-top: 1px solid var(--line); padding-top: 16px; }
footer { padding: 18px 16px 22px; text-align: center; color: var(--soft); font-size: 12.5px; }
footer a { color: var(--soft); }
</style></head><body>
<main><div class="card">
  <img class="lockup" src="/p/themarc/brand/marc-lockup-mint.svg" alt="The MARC" width="132" height="53">
  <div><h1>Control panel</h1><p class="lede">Monitor and steer swarms of agents, and the public assets they use.</p></div>
  ${note}
  <a class="g" href="${esc(href)}"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>Sign in with Google</a>
  <p class="fine">Access is by invitation. Use the Google account Helivan added; if you need access, ask your Helivan contact.</p>
</div></main>
<script>/* the server never sees #/…, so add it to where sign-in returns */ (function () { var a = document.querySelector("a.g"); if (location.hash.length > 1 && a) { var u = new URL(a.href); u.searchParams.set("next", (u.searchParams.get("next") || "/p/themarc") + location.hash); a.href = u.toString(); } })();</script>
<footer>The MARC · <a href="https://www.helivan.io">Helivan</a></footer>
</body></html>`;
  return new NextResponse(html, { status: opts.status || 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
