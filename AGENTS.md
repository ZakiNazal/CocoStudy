# CocoStudy

One codebase, two sites:

- **cocostudy.space**: no account. The AI is the person's own Gemini key, called from the browser. There is no server.
- **app.cocostudy.space**: the version listed on publik, built with `VITE_PUBLIK=1`. It opens with Sign in with publik, and its AI runs on publik API through the routes in `api/`.

`VITE_PUBLIK` is the only switch. Without it the routes in `api/` answer 404 and the sign-in is not in the bundle. Keep it that way: a change for one site must not show up on the other.

- `npm run dev:publik` runs the publik version on http://localhost:5174 against a stand-in for publik (`scripts/mock-publik.mjs`). No account or credit is needed.
- Tests: `npm test`. Types and build: `npm run build`.
- `docs/mark.png` is the picture on the publik listing. publik takes the first picture in `README.md`, so keep it first there, keep the file name, and keep it 16:9. The logo is `docs/logo.png`.
- `vercel.json` gives the publik version its own Content-Security-Policy, chosen by host name.

## publik API
- Base URL: https://publikhq.com/api/v1 (OpenAI Chat Completions, Responses, Anthropic Messages)
- Models: publik-fast, publik-balanced, publik-smart or a vendor/model name from GET /models; never a bare model name
- Sign in with publik: `src/components/publik/PublikGate.tsx` runs before the first screen. The sign-in runs inside the app (embed_url), never in a browser tab
- Module: `lib/publik.server.ts`, on the server only. Usage telemetry comes with it
- Bug button: `src/components/publik/BugButton.tsx`, on the sign-in and at the end of both page bars. publik holds a version without it. `publik-report.js` next to it is publik's own file (https://publikhq.com/sdk/publik-report.js.md): replace it whole, keep its name and `APP_SLUG`. Reports go from the browser to publik, never through `api/`. Try it with `npm run dev:publik` only: a real report goes to people
- Key: one per-person `pk_`, kept in Redis on the server (`lib/redisStore.ts`). It never reaches the browser
- App token: PUBLIK_APP_TOKEN in the server's environment. Not committed: this is a hosted web app
- Other server settings: PUBLIK_INSTALL_SECRET (32 or more random characters; keep it the same across deploys), KV_REST_API_URL and KV_REST_API_TOKEN
- 402: show error.message; Get a plan shows error.plan_embed_url (else error.embed_url) inside the app; error.top_up_url only when neither is there
- Show use: GET /wallet used_percent or prepaid_remaining_percent, never money
- Never print or log a key
- Docs: https://publikhq.com/llms.txt, https://publikhq.com/developers, https://publikhq.com/skills/api.md
