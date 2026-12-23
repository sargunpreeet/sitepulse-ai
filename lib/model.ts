export const categories = [
  "Performance",
  "Accessibility",
  "Best practices",
  "SEO",
] as const;
export type Category = (typeof categories)[number];
export const colors = ["#6b51f6", "#0eb486", "#ef9738", "#3684f6"];
export type Device = "Mobile" | "Desktop";
export type Issue = {
  id: string;
  category: Category;
  title: string;
  detail: string;
  action: string;
  severity: "High" | "Medium" | "Low";
  saving?: string;
};
export type Audit = {
  id: string;
  url: string;
  source: "Sample" | "Page checks" | "Lighthouse";
  device: Device;
  time: number;
  scores: number[];
  metrics: Record<string, string>;
  issues: Issue[];
};
export type Message = { role: "user" | "model"; text: string; engine?: string };
export const day = 86400000;
export function label(url: string) {
  const parsed = new URL(url);
  return (
    parsed.host +
    (parsed.pathname === "/" ? "" : parsed.pathname) +
    parsed.search
  );
}
export function series(a: Audit, b: Audit) {
  return a.url === b.url && a.device === b.device && a.source === b.source;
}
export function urlOf(value: string) {
  const invalid = new Error(
    "Enter a public HTTP or HTTPS URL, such as example.com.",
  );
  let u: URL;
  try {
    u = new URL(value.includes("://") ? value : "https://" + value);
  } catch {
    throw invalid;
  }
  if (
    !/^https?:$/.test(u.protocol) ||
    u.port ||
    u.username ||
    u.password ||
    !/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(u.hostname) ||
    /\.(local|internal|localhost|lan|onion|arpa|home|corp)$/.test(u.hostname) ||
    u.href.length > 1500
  )
    throw invalid;
  u.hash = "";
  return u.href;
}
export function severityOrder(list: Issue[]) {
  const rank = { High: 0, Medium: 1, Low: 2 };
  return list.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
export function planKey(a: Audit, issue: Issue) {
  return JSON.stringify([a.url, a.device, a.source, issue.id]);
}
export function difference(n: number) {
  return n > 0 ? "+" + n : String(n);
}
export function date(time: number, full = false) {
  return new Date(time).toLocaleString(
    "en-US",
    full
      ? {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }
      : { month: "short", day: "numeric" },
  );
}
export const sampleUrl = "https://linear.app/";
const findings: Issue[] = [
  {
    id: "image-delivery-insight",
    title: "Improve image delivery",
    category: "Performance",
    severity: "High",
    saving: "1.2 s",
    detail:
      "The homepage hero image is larger than its display size. The audit estimates 640 KB of avoidable transfer.",
    action:
      "Export the hero in AVIF or WebP, add responsive srcset and sizes attributes, and keep the first visible image eager. Recheck Largest Contentful Paint.",
  },
  {
    id: "unused-javascript",
    title: "Reduce unused JavaScript",
    category: "Performance",
    severity: "High",
    saving: "820 ms",
    detail:
      "Initial bundles include 312 KB of code unused during the first render.",
    action:
      "Use the Coverage panel to identify unused modules. Split code by route and defer nonessential widgets until interaction.",
  },
  {
    id: "color-contrast",
    title: "Increase text contrast",
    category: "Accessibility",
    severity: "Medium",
    detail: "Three muted labels have low contrast against their background.",
    action:
      "Darken secondary text and verify at least 4.5 to 1 contrast for normal text and 3 to 1 for large text.",
  },
  {
    id: "render-blocking-insight",
    title: "Eliminate render-blocking resources",
    category: "Performance",
    severity: "Medium",
    saving: "340 ms",
    detail: "Two style sheets delay first paint.",
    action:
      "Inline critical styles for the first viewport. Defer noncritical CSS and verify first paint on mobile.",
  },
  {
    id: "image-aspect-ratio",
    title: "Correct image aspect ratios",
    category: "Best practices",
    severity: "Medium",
    detail: "One preview image is stretched on narrow viewports.",
    action:
      "Keep the intrinsic aspect ratio by using height auto and reserving space with width and height attributes.",
  },
  {
    id: "link-name",
    title: "Give links descriptive names",
    category: "Accessibility",
    severity: "Low",
    detail: "Two icon-only links have no accessible name.",
    action:
      "Provide meaningful link text or an accessible label describing the destination.",
  },
  {
    id: "meta-description",
    title: "Add a page description",
    category: "SEO",
    severity: "Low",
    detail: "The page is missing its meta description.",
    action:
      "Write a short, page-specific description and include it in the document head.",
  },
];

const performance = [
  68, 71, 70, 76, 74, 77, 73, 72, 75, 78, 77, 80, 78, 76, 77, 80, 83, 81, 78,
  80, 84, 83, 82, 85, 83, 86, 84, 82, 80, 86,
];
const accessibility = [
  86, 88, 87, 87, 90, 89, 88, 86, 88, 90, 91, 89, 89, 91, 93, 92, 91, 90, 92,
  91, 93, 94, 92, 91, 92, 94, 93, 91, 92, 94,
];
const practices = [
  79, 80, 82, 81, 83, 82, 80, 82, 84, 82, 84, 86, 85, 83, 82, 85, 87, 86, 84,
  86, 88, 87, 85, 88, 89, 90, 87, 89, 91, 90,
];
const seo = [
  93, 94, 94, 93, 94, 95, 94, 95, 94, 96, 96, 95, 97, 96, 96, 97, 96, 95, 96,
  97, 98, 97, 96, 97, 97, 96, 97, 96, 98, 98,
];

export function sampleAudits(now: number): Audit[] {
  return performance
    .flatMap((p, i) =>
      (["Mobile", "Desktop"] as Device[]).map((device) => {
        const desktop = device === "Desktop";
        const score = p + (desktop ? 7 : 0);
        return {
          id: "demo-" + device + i,
          device,
          source: "Sample" as const,
          url: sampleUrl,
          time: now - 12 * 60000 - (29 - i) * day,
          scores: [
            score,
            accessibility[i] + (desktop ? 2 : 0),
            practices[i] + (desktop ? 4 : 0),
            seo[i],
          ],
          metrics: {
            "Largest Contentful Paint": ((112 - score) / 10).toFixed(1) + " s",
            "First Contentful Paint": ((102 - score) / 10).toFixed(1) + " s",
            "Total Blocking Time": (104 - score) * 10 + " ms",
            "Cumulative Layout Shift": desktop ? "0.02" : "0.06",
            "Speed Index": ((120 - score) / 10).toFixed(1) + " s",
          },
          issues: findings.slice(desktop ? 1 : 0),
        };
      }),
    )
    .reverse();
}
