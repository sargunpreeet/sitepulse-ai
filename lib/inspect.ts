import {
  categories,
  severityOrder,
  urlOf,
  type Audit,
  type Category,
  type Device,
  type Issue,
} from "./model";
import { z } from "zod";

const testSchema = z.object({
  title: z.string().optional(),
  description: z.string().optional(),
  score: z.number().nullable().optional(),
  scoreDisplayMode: z.string().optional(),
  displayValue: z.string().optional(),
  details: z
    .object({
      overallSavingsMs: z.number().optional(),
      overallSavingsBytes: z.number().optional(),
    })
    .nullable()
    .optional(),
});
const reportSchema = z.object({
  finalDisplayedUrl: z.string().optional(),
  finalUrl: z.string().optional(),
  requestedUrl: z.string().optional(),
  fetchTime: z.string().optional(),
  configSettings: z.object({ formFactor: z.string().optional() }).optional(),
  categories: z.record(
    z.object({
      score: z.number().min(0).max(1),
      auditRefs: z.array(z.object({ id: z.string() })),
    }),
  ),
  audits: z.record(testSchema),
});
const metricNames = {
  "largest-contentful-paint": "Largest Contentful Paint",
  "first-contentful-paint": "First Contentful Paint",
  "total-blocking-time": "Total Blocking Time",
  "cumulative-layout-shift": "Cumulative Layout Shift",
  "speed-index": "Speed Index",
};
export function parseReport(data: unknown, device: Device = "Mobile"): Audit {
  const parsed = reportSchema.safeParse(data);
  const keys = ["performance", "accessibility", "best-practices", "seo"];
  if (!parsed.success || keys.some((k) => !parsed.data.categories[k]))
    throw new Error(
      "Use a successful Lighthouse JSON report with all four categories enabled.",
    );
  const report = parsed.data;
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const scores = keys.map((key, i) => {
    const cat = report.categories[key];
    for (const { id } of cat.auditRefs) {
      const t = report.audits[id];
      if (
        !t ||
        t.score == null ||
        t.score >= 0.9 ||
        id in metricNames ||
        seen.has(id) ||
        ["informative", "manual", "notApplicable", "error"].includes(
          t.scoreDisplayMode || "",
        )
      )
        continue;
      seen.add(id);
      const ms = t.details?.overallSavingsMs;
      const bytes = t.details?.overallSavingsBytes;
      issues.push({
        id: id.slice(0, 100),
        category: categories[i],
        title: (t.title || id).slice(0, 180),
        severity: t.score < 0.5 ? "High" : t.score < 0.75 ? "Medium" : "Low",
        detail: (
          t.displayValue ||
          "Lighthouse check scored " +
            Math.round(t.score * 100) +
            " out of 100."
        ).slice(0, 250),
        action: (t.description || "Review this failed check in Lighthouse.")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .slice(0, 550),
        saving: ms
          ? Math.round(ms) + " ms"
          : bytes
            ? Math.round(bytes / 1024) + " KB"
            : undefined,
      });
    }
    return Math.round(cat.score * 100);
  });
  const metrics: Record<string, string> = {};
  for (const [id, name] of Object.entries(metricNames)) {
    const value = report.audits[id]?.displayValue;
    if (value) metrics[name] = value.slice(0, 50);
  }
  const time = Date.parse(report.fetchTime || "");
  const form = report.configSettings?.formFactor;
  return {
    id: crypto.randomUUID(),
    url: urlOf(
      report.requestedUrl || report.finalDisplayedUrl || report.finalUrl || "",
    ),
    source: "Lighthouse",
    scores,
    device: form ? (form === "desktop" ? "Desktop" : "Mobile") : device,
    time: Number.isFinite(time) ? Math.min(time, Date.now()) : Date.now(),
    metrics,
    issues: severityOrder(issues).slice(0, 80),
  };
}

export async function pageSpeed(url: string, device: Device, key: string) {
  const query = new URLSearchParams({ url, strategy: device.toLowerCase() });
  for (const category of [
    "performance",
    "seo",
    "accessibility",
    "best-practices",
  ])
    query.append("category", category);
  if (key) query.set("key", key);
  const res = await fetch(
    "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?" + query,
    { signal: AbortSignal.timeout(85000) },
  );
  if (!res.ok)
    throw new Error(
      res.status === 429
        ? "PageSpeed quota is exhausted. Use page checks, import Lighthouse JSON or connect your own key in Settings."
        : "PageSpeed failed (" +
          res.status +
          "). Check the URL and your PageSpeed key in Settings.",
    );
  const body = (await res.json()) as { lighthouseResult: unknown };
  return parseReport(body.lighthouseResult, device);
}

function publicAddress(ip: string) {
  if (ip.includes(":"))
    return /^[23][a-f0-9]{3}:/i.test(ip) && !/^200[12]:/i.test(ip);
  const [a, b] = ip.split(".").map(Number);
  return (
    a > 0 &&
    a < 224 &&
    ![10, 127].includes(a) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || b === 0)) &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 198 && [18, 19].includes(b))
  );
}
async function publicPage(input: string, device: Device) {
  let url = input;
  const signal = AbortSignal.timeout(20000);
  for (let hop = 0; hop < 5; hop++) {
    const hostname = new URL(url).hostname;
    const records = await Promise.all(
      ["A", "AAAA"].map(async (type) => {
        const answer = await fetch(
          "https://dns.google/resolve?name=" + hostname + "&type=" + type,
          { signal },
        );
        if (!answer.ok)
          throw new Error("Could not verify the public hostname.");
        const body = (await answer.json()) as {
          Answer?: { type: number; data: string }[];
        };
        return (body.Answer || []).filter((r) => r.type === 1 || r.type === 28);
      }),
    );
    if (
      !records.flat().length ||
      records.flat().some((r) => !publicAddress(r.data))
    )
      throw new Error("The hostname must resolve to a public website.");
    const response = await fetch(url, {
      signal,
      redirect: "manual",
      headers: {
        Accept: "text/html",
        "User-Agent":
          device === "Mobile"
            ? "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Mobile SitePulse/1.0"
            : "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 SitePulse/1.0",
      },
    });
    const next = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel();
      url = urlOf(new URL(next, url).href);
      continue;
    }
    if (!response.ok)
      throw new Error(
        "Website returned HTTP " +
          response.status +
          ". Try another page or import its Lighthouse report.",
      );
    if (!response.headers.get("content-type")?.includes("text/html"))
      throw new Error("Use a public HTML page.");
    return { response, url };
  }
  throw new Error("Too many redirects. Try entering the final URL.");
}

// Structural scores use equal-weight checks on the original HTML. They never estimate browser timings.
export async function inspectPage(
  input: string,
  device: Device,
): Promise<Audit> {
  const { response, url } = await publicPage(input, device);
  let title = "",
    description = "",
    heading = 0,
    images = 0,
    alt = 0,
    sized = 0,
    responsive = 0,
    insecure = 0,
    blocking = 0,
    scripts = 0;
  let canonical = false,
    viewport = false,
    lang = false,
    charset = false,
    main = false,
    noindex = false,
    icon = false;
  const rewriter = new HTMLRewriter()
    .on("html", {
      element(e) {
        lang = !!e.getAttribute("lang")?.trim();
      },
    })
    .on("title", {
      text(t) {
        title += t.text;
      },
    })
    .on("h1", {
      element() {
        heading++;
      },
    })
    .on("main, [role=main]", {
      element() {
        main = true;
      },
    })
    .on("meta", {
      element(e) {
        const name = e.getAttribute("name")?.toLowerCase();
        const content = e.getAttribute("content") || "";
        if (name === "description") description = content.trim();
        if (name === "robots" && /noindex|none/i.test(content)) noindex = true;
        if (name === "viewport" && content.includes("device-width"))
          viewport = true;
        if (e.hasAttribute("charset") || /charset=/i.test(content))
          charset = true;
      },
    })
    .on("link", {
      element(e) {
        const rel = e.getAttribute("rel") || "";
        if (rel.includes("canonical") && e.getAttribute("href"))
          canonical = true;
        if (rel.includes("icon")) icon = true;
      },
    })
    .on("img", {
      element(e) {
        images++;
        if (e.hasAttribute("alt")) alt++;
        if (e.hasAttribute("width") && e.hasAttribute("height")) sized++;
        if (e.hasAttribute("srcset")) responsive++;
      },
    })
    .on("script[src]", {
      element(e) {
        scripts++;
        if (
          !e.hasAttribute("defer") &&
          !e.hasAttribute("async") &&
          e.getAttribute("type") !== "module"
        )
          blocking++;
      },
    })
    .on("[src]", {
      element(e) {
        if (e.getAttribute("src")?.startsWith("http://")) insecure++;
      },
    });
  let bytes = 0;
  const reader = rewriter.transform(response).body!.getReader();
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.byteLength;
    if (bytes > 4 * 1024 * 1024) {
      await reader.cancel();
      throw new Error(
        "HTML exceeds 4 MB. Import a Lighthouse report for this URL.",
      );
    }
  }
  const issues: Issue[] = [];
  const totals = [0, 0, 0, 0];
  const check = (
    category: Category,
    passes: boolean,
    severity: Issue["severity"],
    id: string,
    title: string,
    detail: string,
    action: string,
  ) => {
    totals[categories.indexOf(category)]++;
    if (!passes) issues.push({ id, category, severity, title, detail, action });
  };
  check(
    "Performance",
    blocking === 0,
    "High",
    "scripts",
    "Defer synchronous JavaScript",
    blocking +
      (blocking === 1 ? " external script lacks" : " external scripts lack") +
      " async or defer and may delay parsing.",
    "Check each script's dependencies. Defer nonessential scripts and use async only for independent scripts.",
  );
  check(
    "Performance",
    bytes < 250000,
    "Medium",
    "size",
    "Reduce HTML size",
    Math.round(bytes / 1024) +
      " KB of uncompressed HTML exceeds the 250 KB check.",
    "Remove unused inline data and split long sections into separate pages.",
  );
  check(
    "Performance",
    sized === images,
    "Medium",
    "dimensions",
    "Reserve space for images",
    images - sized + " images lack explicit dimensions.",
    "Provide intrinsic width and height attributes or verify that CSS reserves the correct aspect ratio.",
  );
  check(
    "Performance",
    images < 2 || responsive > 0,
    "Medium",
    "srcset",
    "Serve responsive images",
    "None of the image tags include srcset.",
    "For large content images provide several widths with srcset and sizes. Check existing picture sources first.",
  );
  check(
    "Accessibility",
    lang,
    "High",
    "language",
    "Declare the document language",
    "The html element has no language.",
    "Set the lang attribute to the page language so screen readers use the correct pronunciation.",
  );
  check(
    "Accessibility",
    images === alt,
    "High",
    "alt",
    "Add alternative text",
    images - alt + " images lack an alt attribute.",
    "Describe informative images. Use an empty alt attribute on decorative images.",
  );
  check(
    "Accessibility",
    main,
    "Medium",
    "main",
    "Identify the main content",
    "No main landmark was found.",
    "Wrap primary page content in a single main element for assistive navigation.",
  );
  check(
    "Accessibility",
    heading > 0,
    "Medium",
    "heading",
    "Provide a top-level heading",
    "No h1 was found in the HTML.",
    "Use a descriptive h1 that names the purpose of the page.",
  );
  check(
    "Best practices",
    url.startsWith("https:"),
    "High",
    "https",
    "Use HTTPS",
    "The final page uses HTTP.",
    "Serve the page over HTTPS and redirect old links.",
  );
  check(
    "Best practices",
    insecure === 0,
    "High",
    "mixed",
    "Update insecure asset URLs",
    insecure + " resources use HTTP URLs.",
    "Use HTTPS URLs for images, scripts and embedded resources.",
  );
  check(
    "Best practices",
    charset || /charset=/i.test(response.headers.get("content-type") || ""),
    "Low",
    "encoding",
    "Specify character encoding",
    "No charset declaration found.",
    "Set UTF-8 in the response header or a meta charset element.",
  );
  check(
    "Best practices",
    icon,
    "Low",
    "icon",
    "Declare a site icon",
    "No icon link tag found.",
    "Add a rel icon link pointing to a suitable favicon.",
  );
  check(
    "SEO",
    !!title.trim(),
    "High",
    "title",
    "Set a page title",
    "The document has no title text.",
    "Add a concise, descriptive title inside the head.",
  );
  check(
    "SEO",
    !!description,
    "Medium",
    "description",
    "Add a meta description",
    "No page description found.",
    "Describe the page in a unique meta description.",
  );
  check(
    "SEO",
    canonical,
    "Low",
    "canonical",
    "Review the canonical URL",
    "No canonical link found.",
    "If several URLs show this content, point to the preferred page with rel canonical.",
  );
  check(
    "SEO",
    !noindex,
    "High",
    "robots",
    "Review indexing rules",
    "Robots metadata discourages indexing.",
    "If this page should appear in search results, review the noindex setting.",
  );
  check(
    "SEO",
    viewport,
    "Medium",
    "viewport",
    "Set a mobile viewport",
    "No device-width viewport found.",
    "Declare width=device-width and initial-scale=1 in viewport metadata.",
  );
  return {
    id: crypto.randomUUID(),
    url: input,
    source: "Page checks",
    device,
    time: Date.now(),
    issues: severityOrder(issues),
    scores: categories.map((c, i) =>
      Math.round(
        100 *
          (1 - issues.filter((item) => item.category === c).length / totals[i]),
      ),
    ),
    metrics: {
      "HTML size": Math.round(bytes / 1024) + " KB",
      "Image tags": String(images),
      "External scripts": String(scripts),
      "Synchronous scripts": String(blocking),
      "Checks passed": totals.reduce((a, b) => a + b) - issues.length + " / 17",
    },
  };
}
