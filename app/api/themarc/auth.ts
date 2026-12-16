/* Google sign-in for /p/themarc. The session is a cookie "email|expiry" signed with HMAC-SHA256 (THEMARC_SECRET);
   Web Crypto only, so the same code runs in the middleware and in the route handlers.
   Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, THEMARC_SECRET, THEMARC_ALLOW (comma-separated emails and/or @domains). */

export const COOKIE = "marc_s";
export const STATE_COOKIE = "marc_st";
export const MAX_AGE = 7 * 24 * 3600;

const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) =>
  btoa(Array.from(new Uint8Array(b), (c) => String.fromCharCode(c)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));

async function hmac(data: string) {
  const secret = process.env.THEMARC_SECRET;
  if (!secret) throw new Error("THEMARC_SECRET is not set");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function sign(email: string) {
  const body = b64u(enc.encode(`${email}|${Math.floor(Date.now() / 1000) + MAX_AGE}`));
  return `${body}.${await hmac(body)}`;
}

/* the signed-in email, or null if the cookie is missing, forged, expired or no longer on the allowlist */
export async function verify(token: string | undefined) {
  if (!token || !process.env.THEMARC_SECRET) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = await hmac(body);
  if (want.length !== mac.length) return null;
  let d = 0;
  for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ mac.charCodeAt(i);
  if (d) return null;
  const [email, exp] = unb64u(body).split("|");
  if (!email || !(+exp > Date.now() / 1000)) return null;
  return allowed(email) ? email : null;
}

export function allowed(email: string) {
  const e = email.toLowerCase();
  return (process.env.THEMARC_ALLOW || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((a) => (a.startsWith("@") ? e.endsWith(a) : e === a));
}

export const randomState = () => b64u(crypto.getRandomValues(new Uint8Array(24)));
export const decodeJwtPayload = (jwt: string) => JSON.parse(unb64u(jwt.split(".")[1] || ""));
