// POST /api/book  ->  { ok: true }
// Receives a booking from the chat. If N8N_WEBHOOK_URL is set, it forwards the booking
// (with the chat transcript) to your n8n workflow, which can email or text you.
// Otherwise it just logs it in the Netlify function logs.

import { readToken, bearer, clientIp, limited } from "./guard.mjs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  // Same session token as the chat, so bots can't spam bookings.
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    console.error("Booking guard is not configured: set SESSION_SECRET");
    return json({ error: "Booking is unavailable right now" }, 503);
  }
  if (!readToken(bearer(req), sessionSecret)) return json({ error: "Please verify again" }, 401);
  if (limited("book:" + clientIp(req), 10, 60 * 60 * 1000)) return json({ error: "Busy, try again shortly" }, 429);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad JSON" }, 400); }

  const booking = {
    slot: clean(body.slot, 80),
    name: clean(body.name, 100),
    phone: clean(body.phone, 40),
    language: clean(body.language, 60),
    transcript: (Array.isArray(body.transcript) ? body.transcript : [])
      .slice(-20)
      .map(m => ({ role: clean(m.role, 10), content: clean(m.content, 2000) })),
    bookedAt: new Date().toISOString()
  };
  if (!booking.slot || !booking.name || !booking.phone) {
    return json({ error: "Slot, name and phone are needed" }, 400);
  }

  const hook = process.env.N8N_WEBHOOK_URL;
  if (hook) {
    const res = await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(booking)
    });
    if (!res.ok) {
      console.error("n8n webhook failed", res.status);
      return json({ error: "Booking could not be saved" }, 502);
    }
  } else {
    console.log("New booking:", JSON.stringify(booking, null, 2));
  }

  return json({ ok: true });
};

export const config = { path: "/api/book" };
