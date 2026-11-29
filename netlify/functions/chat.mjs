// POST /api/chat  ->  { reply }
// Sends the applicant's conversation to Claude with your handbook as the system prompt.
// Your API key stays here on the server and never reaches the browser.
import { SYSTEM_PROMPT, LANGUAGES } from "./prompt.mjs";
import { readToken, bearer, clientIp, limited } from "./guard.mjs";

const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
const MAX_PER_SESSION = 40; // messages per verified visitor per hour
const MAX_PER_IP = 80;      // messages per IP address per hour (shared wifi allowance)

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  // Only visitors who passed the Turnstile check (see verify.mjs) may use the chat.
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    console.error("Chat guard is not configured: set SESSION_SECRET");
    return json({ error: "Chat is unavailable right now" }, 503);
  }
  const session = readToken(bearer(req), sessionSecret);
  if (!session) return json({ error: "Please verify again" }, 401);
  if (limited("chat:" + session.id, MAX_PER_SESSION, 60 * 60 * 1000) ||
      limited("chat-ip:" + clientIp(req), MAX_PER_IP, 60 * 60 * 1000)) {
    return json({ error: "Busy, try again shortly" }, 429);
  }

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad JSON" }, 400); }

  // Only accept plain user/assistant turns, keep the last 16, cap each at 2000 characters.
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-16)
    .map(m => ({ role: m.role, content: m.content.slice(0, 2000) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return json({ error: "No question to answer" }, 400);
  }

  // The language comes from a fixed list, never from free text the applicant typed.
  const language = LANGUAGES[body.lang] || LANGUAGES.en;
  const system = SYSTEM_PROMPT + "\n\nThe applicant's chosen language: " + language + ".";

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 600, system, messages })
    });

    if (res.status === 429) return json({ error: "Busy, try again shortly" }, 429);
    if (!res.ok) {
      console.error("Claude API error", res.status, await res.text());
      return json({ error: "Chat is unavailable right now" }, 502);
    }

    const data = await res.json();
    const reply = (data.content || [])
      .filter(block => block.type === "text")
      .map(block => block.text)
      .join("\n")
      .trim();

    return json({ reply });
  } catch (err) {
    console.error("Claude API request failed", err);
    return json({ error: "Chat is unavailable right now" }, 502);
  }
};

export const config = { path: "/api/chat" };
