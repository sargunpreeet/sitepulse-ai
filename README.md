# SitePulse AI

A private website quality dashboard built with React, TypeScript, Recharts, Vinext, Cloudflare Workers, Drizzle and D1 (SQLite). The overview starts with a labeled sample. Select **Run audit** to analyze a public page or import a Lighthouse report. Compare audits, update the action plan, ask the analyst questions, and export printable HTML reports.

## Local development

Use Node.js 22.13 or newer, npm and a terminal in the extracted project directory.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_premium_rhino.sql
npm run dev -- --hostname 127.0.0.1
```

Apply the database migration only once per new local database. Open the local address printed by the dev server, typically http://127.0.0.1:5173. On subsequent runs, use the last command. The development server uses a local workspace. Production expects Sites identity headers supplied by the authenticated hosting gateway. Keep development bound to loopback.

## Data and AI

- **Page checks** fetches the initial public HTML and runs 17 structural checks. Each score equals the percentage of checks passed in its category. The device selection changes the request user agent. JavaScript-heavy sites may need Lighthouse for representative results.
- **PageSpeed** requests four Lighthouse categories for the chosen device. To use your own quota, enter a [PageSpeed key](https://developers.google.com/speed/docs/insights/v5/get-started) in Settings. JSON import accepts Lighthouse reports and PageSpeed responses up to 17 MB with all four categories. Stored reports include extracted scores, metrics and findings.
- **Built-in analyst** uses a multinomial logistic regression classifier trained on labeled question examples plus issue matching and deterministic comparisons across saved runs. It supports common questions about priorities, metrics, score changes, devices and audit categories.
- **Gemini** handles free-form questions. Enter a [Gemini key](https://aistudio.google.com/apikey) and an available model in Settings. The server sends the selected audit, recent history, the other device when present and recent chat turns to Google when you ask a question with Gemini enabled. Keys entered in Settings are kept in tab memory and cleared on reload. For local server defaults, set GEMINI_API_KEY, GEMINI_MODEL and PAGESPEED_API_KEY in an ignored .dev.vars file. On Sites use private runtime environment variables.
- Audit history and action status live in D1, scoped to the signed-in user. Views use the latest 180 real audits. Sample records stay separate. Monitoring schedules run while the tab is open and stop on refresh. Reports download as HTML and support printing to PDF.

## Project map

- `app/dashboard.tsx` handles workspace selections, navigation, monitoring and audit actions.
- `app/visuals.tsx` and `app/panels.tsx` contain charts, the analyst, comparisons, settings and exports.
- `app/api/workspace/route.ts` handles authenticated data access and audit and chat requests.
- `lib/inspect.ts` runs page checks, extracts Lighthouse results and calls PageSpeed.
- `lib/analyst.ts` implements local intent inference and the server-side Gemini integration.
- `db/schema.ts` and `drizzle/` define persistence and schema migrations.

Run `npx tsc --noEmit` and `npm run build` to check the project. The app uses the bundled Inter font under the SIL Open Font License in `public/LICENSE`.

Run npm test to check analyst questions, Lighthouse parsing, and simulated provider requests without using API quota.
