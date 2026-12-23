import { env } from "cloudflare:workers";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { audits, plans } from "@/db/schema";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { inspectPage, pageSpeed, parseReport } from "@/lib/inspect";
import { sampleAudits, urlOf, series, type Audit } from "@/lib/model";
import { localAnswer, geminiAnswer } from "@/lib/analyst";

export const dynamic = "force-dynamic";
const response = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function identity() {
  const user = await getChatGPTUser();
  if (user) return { owner: user.userId, name: user.displayName };
  if (import.meta.env.DEV) return { owner: "local", name: "Local workspace" };
  return null;
}
const config = env as Cloudflare.Env & {
  GEMINI_API_KEY?: string;
  PAGESPEED_API_KEY?: string;
  GEMINI_MODEL?: string;
};
const records = async (owner: string) =>
  (
    await getDb()
      .select({ data: audits.data })
      .from(audits)
      .where(eq(audits.owner, owner))
      .orderBy(desc(audits.time))
      .limit(180)
  ).map((a) => a.data);
export async function GET() {
  const me = await identity();
  if (!me) return response({ error: "Sign in to load your audits." }, 401);
  const [data, plan] = await Promise.all([
    records(me.owner),
    getDb().select().from(plans).where(eq(plans.owner, me.owner)).get(),
  ]);
  return response({
    data,
    plan: plan?.items || {},
    name: me.name,
    gemini: !!config.GEMINI_API_KEY,
    psi: !!config.PAGESPEED_API_KEY,
    model: config.GEMINI_MODEL || "gemini-3.5-flash",
  });
}
const payload = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("audit"),
    url: z.string(),
    device: z.enum(["Desktop", "Mobile"]),
    engine: z.enum(["Page checks", "PageSpeed"]),
    key: z.string().max(250).optional(),
  }),
  z.object({ type: z.literal("import"), report: z.unknown() }),
  z.object({
    type: z.literal("plan"),
    items: z.record(
      z.string().max(2200),
      z.enum(["Open", "In progress", "Done"]),
    ),
  }),
  z.object({
    type: z.literal("ask"),
    question: z.string().trim().min(1).max(2000),
    id: z.string().max(60),
    key: z.string().max(250).optional(),
    model: z.string().regex(/^gemini-[\w.-]{1,60}$/),
    useGemini: z.boolean(),
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "model"]),
          text: z.string().max(10000),
        }),
      )
      .max(8),
  }),
]);
export async function POST(req: Request) {
  const me = await identity();
  if (!me) return response({ error: "Sign in to continue." }, 401);
  if (
    !req.headers.get("content-type")?.includes("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return response({ error: "Invalid request." }, 403);
  if (Number(req.headers.get("content-length")) > 18000000)
    return response({ error: "Maximum report size is 17 MB." }, 413);
  const parsed = payload.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return response({ error: "Check the request fields and model name." }, 400);
  const body = parsed.data;
  const db = getDb();
  if (body.type === "plan") {
    await db
      .insert(plans)
      .values({ owner: me.owner, items: body.items })
      .onConflictDoUpdate({ target: plans.owner, set: { items: body.items } });
    return response({ ok: true });
  }
  let audit: Audit;
  try {
    if (body.type === "ask") {
      const all = body.id.startsWith("demo-")
        ? sampleAudits(Date.now())
        : await records(me.owner);
      const a = all.find((item) => item.id === body.id);
      if (!a) return response({ error: "Please select a saved audit." }, 404);
      const history = all.filter(
        (item) => series(a, item) && item.time <= a.time,
      );
      const other = all.find(
        (item) =>
          item.url === a.url &&
          item.device !== a.device &&
          item.source === a.source,
      );
      const key = body.key || config.GEMINI_API_KEY;
      if (body.useGemini && key) {
        const answer = await geminiAnswer(
          key,
          body.model,
          body.question,
          history,
          other,
          body.messages,
        );
        return response({ text: answer, role: "model", engine: "Gemini" });
      }
      return response({
        text: localAnswer(body.question, history, other, body.messages),
        role: "model",
        engine: "Built-in analyst",
      });
    }
    if (body.type === "import") {
      const data = body.report as { lighthouseResult?: unknown };
      audit = parseReport(data?.lighthouseResult || data);
    } else {
      const url = urlOf(body.url.trim());
      audit =
        body.engine === "PageSpeed"
          ? await pageSpeed(
              url,
              body.device,
              body.key || config.PAGESPEED_API_KEY || "",
            )
          : await inspectPage(url, body.device);
    }
  } catch (e) {
    let message = "The service could not complete this request. Try again.";
    if (e instanceof Error) {
      if (e.name === "TimeoutError")
        message = "The request timed out. Please try again.";
      else if (
        e.name === "Error" &&
        /^(Enter |Use |PageSpeed|Gemini |Website |The hostname|HTML exceeds|Too many|Could not verify)/.test(
          e.message,
        )
      )
        message = e.message;
    }
    return response({ error: message }, 422);
  }
  await db
    .insert(audits)
    .values({
      owner: me.owner,
      id: audit.id,
      time: audit.time,
      url: audit.url,
      data: audit,
    });
  return response(audit);
}
