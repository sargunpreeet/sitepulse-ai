![SitePulse AI — Website audits](./docs/header.svg)

**[Open the live demo ↗](https://sargunpreeet.github.io/sitepulse-ai/)** · [Run locally](#local-development) · [Explore the code](#project-map) · [Tests](#validation)

SitePulse helps developers find out which website checks failed, what changed between releases and what to fix first. Run a public page check or import a Lighthouse report, then track fixes across audits.

[![Sample mobile audit over 30 days. The latest scores are 86 for performance, 94 for accessibility, 90 for best practices and 98 for SEO.](./docs/mobile-audit.svg)](https://sargunpreeet.github.io/sitepulse-ai/)

The chart shows [sample audits](./lib/model.ts) on mobile. Each line uses its own scale to show how that score changed over 30 days.

## Try it without signing in

1. Open the dashboard and switch between **Mobile** and **Desktop**.
2. Select **Ask AI analyst** and ask “What should I fix first?”
3. Open a finding, track it in **Action plan** and export a printable report.
4. Select **Run audit** to check your own page. Run a second audit with the same device and source to compare results.

## Choose an audit

| Source | Input | Best for |
| --- | --- | --- |
| Page checks | A public URL | A quick check of 17 properties in the initial HTML |
| PageSpeed | A public URL and available API quota | Lighthouse measurements for a mobile or desktop page |
| Report import | Lighthouse or PageSpeed JSON | Reviewing a previous run without another network test |

The React and TypeScript dashboard uses Recharts. A Cloudflare Worker handles audits and Gemini requests. Drizzle stores audit history and action plans in D1.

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

## Validation

```sh
npm test
npx tsc --noEmit
npm run build
```

The test suite covers analyst questions, Lighthouse parsing and simulated provider requests without using API quota.

The bundled Inter font is distributed under the [SIL Open Font License](./public/LICENSE).
