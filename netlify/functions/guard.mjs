// Shared bot protection for the chat: signed session tokens and a simple rate limit.
// A visitor passes a Cloudflare Turnstile check once (/api/verify) and gets a short-lived
// token. /api/chat refuses requests without a valid token.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_SECONDS = 2 * 60 * 60; // a token lasts 2 hours

const b64 = buf => Buffer.from(buf).toString("base64url");
const sign = (payload, secret) => createHmac("sha256", secret).update(payload).digest("base64url");

export function issueToken(secret, seconds = SESSION_SECONDS) {
  const payload = b64(JSON.stringify({ id: randomBytes(8).toString("hex"), exp: Math.floor(Date.now() / 1000) + seconds }));
  return { token: payload + "." + sign(payload, secret), expiresIn: seconds };
}

// Returns { id } for a valid, unexpired token, otherwise null.
export function readToken(token, secret) {
  if (typeof token !== "string" || !secret) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(sign(payload, secret)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const { id, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return exp > Date.now() / 1000 ? { id } : null;
  } catch { return null; }
}

export const bearer = req => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");

export const clientIp = req =>
  req.headers.get("x-nf-client-connection-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";

// In-memory counter. Netlify may run several function instances, each with its own memory,
// so this is a best-effort brake and not a hard limit.
const hits = new Map();
export function limited(key, max, windowMs) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (recent.length >= max) { hits.set(key, recent); return true; }
  recent.push(now); hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k);
  return false;
}
