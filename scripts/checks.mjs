import { strict as assert } from "node:assert";
import { sampleAudits, urlOf } from "../lib/model.ts";
import { localAnswer, geminiAnswer } from "../lib/analyst.ts";
import { parseReport, pageSpeed } from "../lib/inspect.ts";

const history = sampleAudits(Date.now()).filter((r) => r.device === "Mobile");
const other = sampleAudits(Date.now())[0];
for (const [q, test] of [
  ["What should I fix first?", /1\. Improve image/],
  ["What changed since last week?", /Performance 86 \(\+4\)/],
  [
    "How can I improve accessibility?",
    /Accessibility scored 94.*(\n|.)*contrast/,
  ],
  ["What is my SEO score?", /SEO scored 98/],
  ["Show me my metrics", /Largest Contentful Paint/],
  ["Compare desktop and mobile", /Desktop/],
  ["How do I fix unused JavaScript?", /Coverage/],
  ["What is the best practices score?", /Best practices scored 90/],
])
  assert.match(localAnswer(q, history, other), test);
assert.throws(() => urlOf("http://localhost"));
assert.throws(() => urlOf("http://127.0.0.1/"));
assert.throws(() => urlOf("https://example.com:1234"));
assert.throws(() => parseReport({}));
const cat = { score: 0.95, auditRefs: [] };
const report = {
  requestedUrl: "https://example.com",
  configSettings: { formFactor: "mobile" },
  categories: {
    performance: { score: 0.8, auditRefs: [{ id: "unused-javascript" }] },
    accessibility: cat,
    "best-practices": cat,
    seo: cat,
  },
  audits: {
    "unused-javascript": {
      score: 0,
      title: "Reduce unused JavaScript",
      details: { overallSavingsMs: 250 },
    },
    "first-contentful-paint": { displayValue: "1.5 s" },
  },
};
const audit = parseReport(report);
assert.equal(audit.scores[0], 80);
assert.equal(audit.metrics["First Contentful Paint"], "1.5 s");
assert.equal(audit.issues[0].saving, "250 ms");
let calls = 0;
globalThis.fetch = async (url, options) => {
  if (String(url).includes("pagespeedonline")) {
    assert.equal(
      new URL(String(url)).searchParams.getAll("category").length,
      4,
    );
    return Response.json({ lighthouseResult: report });
  }
  assert.ok(String(url).endsWith("gemini-3.5-flash:generateContent"));
  assert.equal(new Headers(options?.headers).get("x-goog-api-key"), "mock");
  const body = JSON.parse(String(options?.body));
  const prompt = JSON.parse(body.contents[0].parts[0].text);
  assert.equal(prompt.evidence.latest.scores[0], 86);
  assert.equal(prompt.evidence.otherDevice.device, "Desktop");
  assert.equal(prompt.question, "What changed?");
  calls++;
  if (calls === 1) return new Response(null, { status: 503 });
  return Response.json({
    candidates: [{ content: { parts: [{ text: "answer" }] } }],
  });
};
assert.equal(
  (await pageSpeed("https://example.com/", "Mobile", "mock")).scores[0],
  80,
);
assert.equal(
  await geminiAnswer(
    "mock",
    "gemini-3.5-flash",
    "What changed?",
    history,
    other,
    [],
  ),
  "answer",
);
assert.equal(calls, 2);
console.log(
  "Passed 8 analyst questions, URL and Lighthouse checks, mocked PageSpeed and Gemini integrations including retry.",
);
