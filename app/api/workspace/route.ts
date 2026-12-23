import { env } from "cloudflare:workers";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { audits, plans, usage } from "@/db/schema";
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
const guestCookie = "__Host-sitepulse";
const demoOrigin = "https://sargunpreeet.github.io";
const demoHeaders = {
  "Access-Control-Allow-Origin": demoOrigin,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-SitePulse-Guest",
  "Access-Control-Max-Age": "600",
  Vary: "Origin",
};

function fromDemo(req: Request) {
  return req.headers.get("origin") === demoOrigin;
}

export function OPTIONS(req: Request) {
  return fromDemo(req)
    ? new Response(null, { status: 204, headers: demoHeaders })
    : new Response(null, {
        status: 204,
        headers: { Allow: "GET, HEAD, OPTIONS, POST" },
      });
}

async function guestId(token: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function identity(req: Request) {
  const user = await getChatGPTUser();
  if (user) return { owner: user.userId, name: user.displayName };
  if (import.meta.env.DEV) return { owner: "local", name: "Local workspace" };
  const cookie = req.headers
    .get("cookie")
    ?.split(";")
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(guestCookie + "="));
  const existing = z
    .string()
    .uuid()
    .safeParse(cookie?.slice(guestCookie.length + 1));
  const token = existing.success ? existing.data : crypto.randomUUID();
  // Keep the browser's bearer token out of database rows.
  const id = await guestId(token);
  return {
    owner: "guest:" + id,
    name: "Guest",
    newCookie: existing.success
      ? undefined
      : guestCookie +
        "=" +
        token +
        "; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax",
  };
}

// A single atomic update also covers simultaneous requests from separate workers.
async function takeQuota(scope: string, windowMs: number, limit: number) {
  const period = Math.floor(Date.now() / windowMs);
  const result = await getDb()
    .insert(usage)
    .values({ scope, period, requests: 1 })
    .onConflictDoUpdate({
      target: usage.scope,
      set: {
        period,
        requests: sql`CASE WHEN ${usage.period} = ${period} THEN ${usage.requests} + 1 ELSE 1 END`,
      },
      setWhere: sql`${usage.period} < ${period} OR (${usage.period} = ${period} AND ${usage.requests} < ${limit})`,
    })
    .returning({ requests: usage.requests });
  return result.length > 0;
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
type WorkspaceUser = { owner: string; name: string; newCookie?: string };
async function workspaceRequest(
  req: Request,
  handle: (me: WorkspaceUser) => Promise<Response>,
) {
  if (!fromDemo(req)) return handle(await identity(req));

  // Pages uses a separate guest namespace. Never expose a signed-in workspace
  // to a cross-origin client, even when the browser sends a session cookie.
  const guest = z
    .string()
    .uuid()
    .safeParse(req.headers.get("x-sitepulse-guest"));
  const result = guest.success
    ? await handle({
        owner: "guest:pages:" + (await guestId(guest.data)),
        name: "Guest",
      })
    : response({ error: "Invalid demo session. Reload the dashboard." }, 400);
  for (const [name, value] of Object.entries(demoHeaders))
    result.headers.set(name, value);
  return result;
}

export function GET(req: Request) {
  return workspaceRequest(req, loadWorkspace);
}

async function loadWorkspace(me: WorkspaceUser) {
  const [data, plan] = await Promise.all([
    records(me.owner),
    getDb().select().from(plans).where(eq(plans.owner, me.owner)).get(),
  ]);
  const result = response({
    data,
    plan: plan?.items || {},
    name: me.name,
    gemini: !!config.GEMINI_API_KEY,
    psi: !!config.PAGESPEED_API_KEY,
    model: config.GEMINI_MODEL || "gemini-3.5-flash",
  });
  if (me.newCookie) result.headers.append("Set-Cookie", me.newCookie);
  return result;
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
export function POST(req: Request) {
  return workspaceRequest(req, (me) => updateWorkspace(req, me));
}

async function updateWorkspace(req: Request, me: WorkspaceUser) {
  if (me.newCookie)
    return response(
      {
        error:
          "Refresh the page to start a guest session. Allow cookies for this site to keep your audits together.",
      },
      401,
    );
  if (
    !req.headers.get("content-type")?.includes("application/json") ||
    (req.headers.get("sec-fetch-site") === "cross-site" && !fromDemo(req))
  )
    return response({ error: "Invalid request." }, 403);
  if (Number(req.headers.get("content-length")) > 18000000)
    return response({ error: "Maximum report size is 17 MB." }, 413);
  const parsed = payload.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return response({ error: "Check the request fields and model name." }, 400);
  const body = parsed.data;
  const db = getDb();
  if (
    me.owner.startsWith("guest:") &&
    !(await takeQuota("requests:" + me.owner, 60000, 30))
  )
    return response(
      { error: "Please wait a minute before sending another request." },
      429,
    );
  if (body.type === "plan") {
    if (JSON.stringify(body.items).length > 120000)
      return response(
        { error: "This action plan exceeds the storage limit." },
        413,
      );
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
        const useSharedKey = !body.key;
        if (
          useSharedKey &&
          (!(await takeQuota("gemini:" + me.owner, 3600000, 12)) ||
            !(await takeQuota("gemini:all", 86400000, 120)))
        ) {
          return response({
            text: localAnswer(body.question, history, other, body.messages),
            role: "model",
            engine: "Built-in analyst · Shared Gemini limit reached",
          });
        }
        const answer = await geminiAnswer(
          key,
          useSharedKey ? config.GEMINI_MODEL || "gemini-3.5-flash" : body.model,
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
  await db.insert(audits).values({
    owner: me.owner,
    id: audit.id,
    time: audit.time,
    url: audit.url,
    data: audit,
  });
  return response(audit);
}
