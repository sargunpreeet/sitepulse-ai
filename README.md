# SitePulse AI

**[Open the live demo](https://sargunpreeet.github.io/sitepulse-ai/)** · No sign-in required

SitePulse helps developers check a website, understand changes between releases and prioritize fixes. It uses React, TypeScript, Recharts, Vinext, Cloudflare Workers, Drizzle and D1 (SQLite).

### Try it

1. Open the sample dashboard and switch between mobile and desktop.
2. Ask the analyst “What changed since the previous audit?”
3. Select **Run audit** to check a public page or import a Lighthouse report.
4. Open a finding, track it in **Action plan** and export a printable report.

## Local development

Use Node.js 22.13 or newer, npm and a terminal in the extracted project directory.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_premium_rhino.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_cynical_chat.sql
npm run dev -- --hostname 127.0.0.1
```

Apply each migration once in order. Open the local address printed by the dev server, typically http://127.0.0.1:5173. On subsequent runs, use the last command. The development server uses a local workspace. Keep development bound to loopback. Database bindings are defined in `config/hosting.json`.

## GitHub Pages demo

The Pages build serves the same React dashboard from `/sitepulse-ai/`. The server handles website checks, stored workspaces and Gemini requests. Set `VITE_SITEPULSE_API` to the full public HTTPS endpoint ending in `/api/workspace`, then run `npm run build:pages`. Publish the contents of `out/` to the `gh-pages` branch with a `.nojekyll` file. Keep API keys on the server. For a different deployment, update the allowed demo origin in `app/api/workspace/route.ts` and the base path in `vite.pages.config.ts`.

## Data and AI

- **Page checks** fetches the initial public HTML and runs 17 structural checks. Each score equals the percentage of checks passed in its category. The device selection changes the request user agent. JavaScript-heavy sites may need Lighthouse for representative results.
- **PageSpeed** requests four Lighthouse categories for the chosen device. To use your own quota, enter a [PageSpeed key](https://developers.google.com/speed/docs/insights/v5/get-started) in Settings. JSON import accepts Lighthouse reports and PageSpeed responses up to 17 MB with all four categories. Stored reports include extracted scores, metrics and findings.
- **Built-in analyst** uses a multinomial logistic regression classifier trained on labeled question examples plus issue matching and deterministic comparisons across saved runs. It supports common questions about priorities, metrics, score changes, devices and audit categories.
- **Gemini** handles free-form questions. Enter a [Gemini key](https://aistudio.google.com/apikey) and an available model in Settings. The server sends the selected audit, recent history, the other device when present and recent chat turns to Google when you ask a question with Gemini enabled. Keys entered in Settings are kept in tab memory and cleared on reload. For local server defaults, set GEMINI_API_KEY, GEMINI_MODEL and PAGESPEED_API_KEY in an ignored .dev.vars file. On Sites use private runtime environment variables.
- **Guest access** keeps audits and action plans separate. The Pages demo stores a random guest token in browser storage for 30 days. The server-hosted dashboard uses a secure cookie and supports signed-in workspaces through verified gateway headers. When self-hosting, strip untrusted identity headers at the gateway.
- **Usage limits** allow 12 shared-key Gemini questions per workspace per hour and 120 across the demo per UTC day. Further questions use the built-in analyst.
- Audit history and action status live in D1. Views use the latest 180 real audits. Sample records stay separate. Monitoring runs while the tab is open and stops on refresh. Reports download as HTML and support printing to PDF.

## Project map

- `app/dashboard.tsx` handles workspace selections, navigation, monitoring and audit actions.
- `app/visuals.tsx` and `app/panels.tsx` contain charts, the analyst, comparisons, settings and exports.
- `app/api/workspace/route.ts` handles authenticated data access and audit and chat requests.
- `lib/inspect.ts` runs page checks, extracts Lighthouse results and calls PageSpeed.
- `lib/analyst.ts` implements local intent inference and the server-side Gemini integration.
- `db/schema.ts` and `drizzle/` define persistence and schema migrations.

Run `npx tsc --noEmit` and `npm run build` to check the project. The app uses the bundled Inter font under the SIL Open Font License in `public/LICENSE`.

Run npm test to check analyst questions, Lighthouse parsing, and simulated provider requests without using API quota.
