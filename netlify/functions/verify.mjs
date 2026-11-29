// POST /api/verify  { turnstile }  ->  { token, expiresIn }
// Checks a Cloudflare Turnstile result on the server, then hands back a signed session token
// that /api/chat requires. Needs TURNSTILE_SECRET_KEY and SESSION_SECRET.
import { issueToken, clientIp, limited } from "./guard.mjs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY, sessionSecret = process.env.SESSION_SECRET;
  if (!turnstileSecret || !sessionSecret) {
    console.error("Chat guard is not configured: set TURNSTILE_SECRET_KEY and SESSION_SECRET");
    return json({ error: "Chat is unavailable right now" }, 503);
  }

  const ip = clientIp(req);
  if (limited("verify:" + ip, 10, 60 * 60 * 1000)) return json({ error: "Busy, try again shortly" }, 429);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad JSON" }, 400); }
  if (typeof body.turnstile !== "string" || !body.turnstile) return json({ error: "Check missing" }, 400);

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: turnstileSecret, response: body.turnstile, remoteip: ip })
    });
    const result = await res.json();
    if (!result.success) {
      console.error("Turnstile rejected", result["error-codes"]);
      return json({ error: "Check failed" }, 403);
    }
  } catch (err) {
    console.error("Turnstile request failed", err);
    return json({ error: "Chat is unavailable right now" }, 502);
  }

  return json(issueToken(sessionSecret));
};

export const config = { path: "/api/verify" };
