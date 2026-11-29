# Farm Assistant hiring page, with Leslie the AI chatbot

A hiring page for a seasonal dairy farm assistant role on my family's dairy farm near Rotorua, New Zealand. Applicants see the farm, the season and the farm rules. They can ask **Leslie**, an AI chatbot, anything about the job in seven languages, fill in a questionnaire and book a call.

Dairy farms in New Zealand often hire seasonal staff from overseas. Many applicants are more comfortable in their own language, and the same questions come up every season: pay, hours, accommodation, visas. Leslie answers them any time of day, in the applicant's language, using only what the farm has written down.

## Features

- **Leslie, the AI chatbot (Claude):** answers questions about the job, the farm and the area. She only answers from the farm handbook (`netlify/functions/handbook.mjs`). If something isn't covered, she says she'll check with the manager instead of guessing.
- **Seven languages:** English, Tagalog, Spanish, Te Reo Māori, Czech, Punjabi and Hindi, for both the page and the chat. English is the official version.
- **Questionnaire:** availability, work experience, right to work in NZ, a driver's licence and vehicle, and a farm visit request. Submissions are emailed to the farm through Netlify Forms, along with the applicant's chat transcript.
- **Call booking:** applicants pick a time between milkings. Bookings can be forwarded to an n8n workflow.

## How it fits together

```
public/index.html            the page applicants see (plain HTML, CSS, JS)
public/i18n.js               every piece of page text, in 7 languages
public/images/               photos
        |
        |  fetch("/api/verify")    fetch("/api/chat")         fetch("/api/book")      form post
        v                          v                          v                       v
verify.mjs                   chat.mjs                     book.mjs                Netlify Forms
  Turnstile check, then        adds the handbook and        forwards to n8n          emails each
  a signed session token       system prompt, calls         (optional)               questionnaire
                               the Claude API
```

## Keeping the AI safe and the costs down

- **Answers only from the handbook.** The system prompt (`netlify/functions/prompt.mjs`) tells Leslie to use only facts from the handbook and never to guess pay or start dates. She can never promise a job, and when asked she says plainly that she is an AI.
- **Fair hiring.** Leslie never asks about age, health, family plans, relationship status, religion or ethnicity. The handbook tells her not to give immigration advice and to refer visa questions to Immigration New Zealand.
- **The API key stays on the server.** The browser only talks to my own Netlify Functions.
- **Bot protection.** A visitor must pass a Cloudflare Turnstile check before the chat works. They get a short-lived token signed with HMAC and checked in constant time (`netlify/functions/guard.mjs`).
- **Rate limits and size limits.** Requests are rate limited per IP address. Each chat sends at most the last 16 messages, each cut to 2,000 characters, and replies are capped at 600 tokens.
- **Security headers** (`netlify.toml`): `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy, and camera, microphone and location turned off.

## Tech stack

- Front end: plain HTML, CSS and JavaScript (no framework)
- Back end: Netlify Functions (Node)
- AI: Anthropic Claude API (model set by `CLAUDE_MODEL`)
- Bot protection: Cloudflare Turnstile
- Forms and email: Netlify Forms
- Optional automation: n8n webhook

## Run it locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill in the values. The file explains each one. Never commit `.env`.
3. `npm run dev` (runs `netlify dev`), then open the localhost link it prints.

The questionnaire only sends once the site is deployed on Netlify.

## Deploy to Netlify

1. Import the repo into Netlify. Build settings come from `netlify.toml`.
2. Add the environment variables from `.env.example` under Site configuration > Environment variables.
3. Turn on form detection, and add an email notification for the `applicant-questionnaire` form.

## What I'd do next

- Have a fluent speaker check each translation. The page text was translated with AI.
- Store bookings in a database instead of only forwarding them.
- Add automated tests for the chat function: refusing without a token, rate limiting, and staying within the handbook.

## Customising it for another farm

- `netlify/functions/handbook.mjs`: everything Leslie knows
- `netlify/functions/prompt.mjs`: Leslie's personality, language rules and limits
- `public/i18n.js`: all page text
- `public/images/`: photos
