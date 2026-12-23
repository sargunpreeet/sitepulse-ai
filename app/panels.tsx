import { useEffect, useState, useRef } from "react";
import {
  Check,
  Clock3,
  Download,
  Sparkles,
  Send,
  Settings,
  LoaderCircle,
  Monitor,
  Smartphone,
  CalendarClock,
} from "lucide-react";
import {
  categories,
  date,
  label,
  series,
  type Audit,
  type Message,
  type Device,
} from "@/lib/model";
import { Delta, Select } from "./visuals";

let guestToken: string | undefined;

// The public demo runs on a different domain from the API. Its visitors
// get their own workspace without relying on third-party cookies.
function demoToken(): string {
  if (guestToken) return guestToken;
  const key = "sitepulse-ai.guest";
  const fresh = crypto.randomUUID();
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved?.expires > Date.now() && typeof saved.token === "string") {
      return (guestToken = saved.token);
    }
    localStorage.setItem(
      key,
      JSON.stringify({ token: fresh, expires: Date.now() + 30 * 86400000 }),
    );
  } catch {
    // Storage-disabled browsers can still audit and chat within this tab.
  }
  guestToken = fresh;
  return fresh;
}

export async function request<T>(payload?: unknown): Promise<T> {
  const api = document.querySelector<HTMLMetaElement>(
    'meta[name="sitepulse-api"]',
  )?.content;
  const headers = new Headers();
  if (api) headers.set("X-SitePulse-Guest", demoToken());
  if (payload) headers.set("Content-Type", "application/json");
  const response = await fetch(api || "/api/workspace", {
    method: payload ? "POST" : "GET",
    headers,
    body: payload ? JSON.stringify(payload) : undefined,
    cache: "no-store",
    credentials: api ? "omit" : "same-origin",
  });
  const body = (await response
    .json()
    .catch(() => ({ error: "Could not read the server response." }))) as T & {
    error?: string;
  };
  if (!response.ok || body.error)
    throw new Error(body.error || "Request failed. Try again.");
  return body;
}
export type Keys = {
  gemini: string;
  psi: string;
  model: string;
  useGemini: boolean;
};
export type Account = {
  name: string;
  gemini: boolean;
  psi: boolean;
  model: string;
};
export type Run = {
  url: string;
  device: Device;
  engine: "Page checks" | "PageSpeed";
};
export type Job = Run & {
  minutes: number;
  next: number;
  last?: string;
  error?: boolean;
};
export function DevicePicker({
  selected,
  set,
}: {
  selected: Device;
  set: (d: Device) => void;
}) {
  return (
    <div className="segment">
      {(["Mobile", "Desktop"] as const).map((d, i) => (
        <button key={d} aria-pressed={selected === d} onClick={() => set(d)}>
          {i === 0 ? <Smartphone /> : <Monitor />}
          {d}
        </button>
      ))}
    </div>
  );
}

export function Connect({
  account,
  keys,
  save,
}: {
  account: Account;
  keys: Keys;
  save: (k: Keys) => void;
}) {
  const [values, set] = useState(keys);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save(values);
      }}
    >
      <p>
        The built-in analyst uses a small text classifier and your saved audits.
        Connect Gemini for open-ended questions and tailored explanations.
      </p>
      <label>
        Gemini API key
        <input
          autoComplete="off"
          type="password"
          value={values.gemini}
          placeholder={
            account.gemini ? "Server key configured" : "Paste a Gemini API key"
          }
          onChange={(e) =>
            set({
              ...values,
              gemini: e.target.value.trim(),
              useGemini: !!e.target.value.trim() || account.gemini,
            })
          }
        />
      </label>
      <label>
        Gemini model
        <input
          required
          pattern="gemini-[A-Za-z0-9._\-]+"
          disabled={account.gemini && !values.gemini}
          value={values.model}
          onChange={(e) => set({ ...values, model: e.target.value.trim() })}
        />
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={values.useGemini}
          disabled={!values.gemini && !account.gemini}
          onChange={(e) => set({ ...values, useGemini: e.target.checked })}
        />
        Send audit details and chat to Gemini
      </label>
      <label>
        PageSpeed Insights API key
        <input
          autoComplete="off"
          type="password"
          value={values.psi}
          placeholder={
            account.psi
              ? "Server key configured"
              : "Optional for PageSpeed audits"
          }
          onChange={(e) => set({ ...values, psi: e.target.value.trim() })}
        />
      </label>
      <small>
        Keys entered here stay in memory for this tab until you refresh. Clear a
        field and save to remove a key.
      </small>
      <div className="spread">
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
        >
          Get Gemini key
        </a>
        <a
          href="https://developers.google.com/speed/docs/insights/v5/get-started"
          target="_blank"
          rel="noreferrer"
        >
          Get PageSpeed key
        </a>
      </div>
      <button className="btn primary">Save settings</button>
    </form>
  );
}

function Answer({ text }: { text: string }) {
  const clean = text
    .replace(/^#{1,4}\s+(.+)$/gm, "**$1**")
    .replace(/^[*-]\s+/gm, "• ");
  return clean.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**"))
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`"))
      return <code key={i}>{part.slice(1, -1)}</code>;
    return part;
  });
}

export function Analyze({
  a,
  keys,
  settings,
  initial = "",
  messages,
  setMessages,
}: {
  a: Audit;
  keys: Keys;
  settings: () => void;
  initial?: string;
  messages: Message[];
  setMessages: (m: Message[]) => void;
}) {
  const [query, setQuery] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = box.current;
    if (!list) return;
    const last = list.lastElementChild;
    if (last && !busy && messages.at(-1)?.role === "model") {
      list.scrollTop = Math.max(0, list.scrollHeight - last.clientHeight - 23);
    } else list.scrollTop = list.scrollHeight;
  }, [messages, busy, error]);
  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setQuery("");
    setBusy(true);
    setError("");
    const next: Message[] = [...messages, { role: "user", text: question }];
    setMessages(next);
    try {
      const answer = await request<Message>({
        type: "ask",
        id: a.id,
        question,
        key: keys.gemini,
        model: keys.model,
        useGemini: keys.useGemini,
        messages: messages.slice(-8),
      });
      setMessages([...next, answer]);
    } catch (e) {
      setError((e as Error).message);
      setMessages(messages);
      setQuery(question);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="analyst">
      <div className="spread">
        <small>
          {label(a.url)} · {a.device} · {a.source}
        </small>
        <button className="link" onClick={settings}>
          <Settings size={15} />
          {keys.useGemini ? "Gemini" : "Built-in analyst"}
        </button>
      </div>
      <div className="messages" ref={box}>
        {!messages.length && (
          <div className="welcome">
            <span className="aiStar">
              <Sparkles />
            </span>
            <h2>What would you like to improve?</h2>
            <p>Ask about the scores, failed checks or changes in this audit.</p>
            {[
              "What should I fix first?",
              "What changed since the previous audit?",
              "How can I improve accessibility?",
            ].map((s) => (
              <button key={s} className="suggest" onClick={() => ask(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((msg, i) => (
          <div key={i} className={"bubble " + msg.role}>
            {msg.engine && <small>{msg.engine}</small>}
            {msg.role === "model" ? <Answer text={msg.text} /> : msg.text}
          </div>
        ))}
        {busy && (
          <p className="row">
            <LoaderCircle className="spin" />
            Analyzing audit…
          </p>
        )}
        {error && <div className="error">{error}</div>}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          ask(query);
        }}
      >
        <input
          autoFocus
          maxLength={2000}
          aria-label="Ask AI analyst"
          placeholder="Ask about your website…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          aria-label="Send"
          className="btn primary"
          disabled={busy || !query.trim()}
        >
          <Send />
        </button>
      </form>
      {messages.length > 0 && (
        <button
          disabled={busy}
          className="link clear"
          onClick={() => setMessages([])}
        >
          Clear conversation
        </button>
      )}
    </div>
  );
}

function escape(s: string | number) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export function download(a: Audit) {
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SitePulse · ${escape(label(a.url))}</title><style>body{max-width:900px;margin:50px auto;padding:0 28px;font:16px/1.55 system-ui;color:#262744;overflow-wrap:anywhere}strong{color:#6545e9}header{display:flex;gap:25px;flex-wrap:wrap}header div{background:#f6f5ff;padding:12px 18px;border-radius:12px}b{display:block;font-size:27px}section{border-top:1px solid #e1e3eb;break-inside:avoid}p{color:#555971}small{font-weight:bold}</style><strong>SitePulse AI / ${a.source}</strong><h1>${escape(label(a.url))}</h1><p>${date(a.time, true)} · ${a.device}</p>
    <header>${categories.map((c, i) => `<div>${c}<b>${a.scores[i]}/100</b></div>`).join("")}</header>
    <p>${a.source === "Page checks" ? "Equal-weight checks of initial HTML. Scores show the share of passing checks per category." : a.source === "Sample" ? "Illustrative sample data." : "Lighthouse simulated lab results."}</p>
    <h2>Page metrics</h2>${Object.entries(a.metrics)
      .map(([k, v]) => `<p>${escape(k)} · ${escape(v)}</p>`)
      .join("")}
    <h2>Findings (${a.issues.length})</h2>${a.issues.map((i) => `<section><h3>${escape(i.title)}</h3><small>${i.severity} priority · ${i.category}</small><p>${escape(i.detail)}</p><p>${escape(i.action)}</p></section>`).join("")}</html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url;
  link.download =
    "SitePulse-" +
    new URL(a.url).hostname +
    "-" +
    a.device +
    "-" +
    a.time +
    ".html";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function AuditList({
  data,
  open,
  report,
}: {
  data: Audit[];
  open: (a: Audit) => void;
  report: boolean;
}) {
  const [filter, set] = useState("All devices");
  return (
    <section className="card">
      <div className="spread pad">
        <h2>{report ? "Downloadable reports" : "Saved audits"}</h2>
        <Select
          label="Filter by device"
          options={["All devices", "Mobile", "Desktop"]}
          value={filter}
          onChange={set}
        />
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Device</th>
              <th>Source</th>
              <th>Performance</th>
              <th>Issues</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data
              .filter((x) => filter === "All devices" || filter === x.device)
              .map((x) => (
                <tr key={x.id}>
                  <td>{date(x.time, true)}</td>
                  <td>{x.device}</td>
                  <td>{x.source}</td>
                  <td>{x.scores[0]}</td>
                  <td>{x.issues.length}</td>
                  <td>
                    {report ? (
                      <button className="link" onClick={() => download(x)}>
                        <Download size={16} />
                        HTML
                      </button>
                    ) : (
                      <button className="link" onClick={() => open(x)}>
                        View audit
                      </button>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function Compare({ a, data }: { a: Audit; data: Audit[] }) {
  const [first, setFirst] = useState(a.id);
  const left = data.find((x) => x.id === first) || a;
  const others = data.filter(
    (x) => x.id !== left.id && x.source === left.source,
  );
  const [second, setSecond] = useState(others.find((x) => series(x, a))?.id);
  const right = others.find((x) => x.id === second) || others[0];
  const pick = (all: Audit[], id: string, set: (s: string) => void) => (
    <label className="select">
      <select
        value={id}
        aria-label="Select audit"
        onChange={(e) => set(e.target.value)}
      >
        {all.map((x) => (
          <option value={x.id} key={x.id}>
            {label(x.url)} · {x.device} · {date(x.time, true)} · {x.source}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="card pad stack">
      <h2>Compare two audits</h2>
      <label>Selected audit{pick(data, left.id, setFirst)}</label>
      {right ? (
        <>
          <label>Compare with{pick(others, right.id, setSecond)}</label>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Selected</th>
                  <th>Baseline</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((c, i) => (
                  <tr key={c}>
                    <td>{c}</td>
                    <td>{left.scores[i]}</td>
                    <td>{right.scores[i]}</td>
                    <td>
                      <Delta value={left.scores[i] - right.scores[i]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>New findings</h3>
          <p>
            {left.issues
              .filter((i) => !right.issues.some((j) => j.id === i.id))
              .map((i) => i.title)
              .join(" · ") || "No new findings"}
          </p>
          <h3>Cleared findings</h3>
          <p>
            {right.issues
              .filter((i) => !left.issues.some((j) => j.id === i.id))
              .map((i) => i.title)
              .join(" · ") || "No cleared findings"}
          </p>
        </>
      ) : (
        <p>
          Run a second audit with the same source to compare websites, devices
          or releases.
        </p>
      )}
    </section>
  );
}

export function MonitorPanel({
  job,
  setJob,
  defaults,
}: {
  job?: Job;
  setJob: (value?: Job) => void;
  defaults: Run;
}) {
  const [run, setRun] = useState<Run>(job || defaults);
  const [interval, setIntervalName] = useState("Every hour");
  return (
    <section className="card pad stack">
      <h2 className="row">
        <CalendarClock />
        Scheduled audits
      </h2>
      <p>
        Repeat an audit while this tab stays open. After a sleeping tab resumes,
        SitePulse catches up with one run. A drop of 5 or more points appears in
        notifications.
      </p>
      {job ? (
        <>
          <h3>
            {label(job.url)} · {job.device}
          </h3>
          <p>
            {job.engine} · Every {job.minutes} minutes
          </p>
          <div className="row">
            <Clock3 size={16} />
            Next run {date(job.next, true)}
          </div>
          {job.last && (
            <div className={job.error ? "error" : ""}>{job.last}</div>
          )}
          <button className="btn" onClick={() => setJob(undefined)}>
            Stop monitoring
          </button>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const minutes =
              interval === "Every hour" ? 60 : interval === "Daily" ? 1440 : 15;
            setJob({ ...run, minutes, next: Date.now() + minutes * 60000 });
          }}
        >
          <label>
            Page URL
            <input
              type="url"
              required
              value={run.url}
              onChange={(e) => setRun({ ...run, url: e.target.value })}
            />
          </label>
          <DevicePicker
            selected={run.device}
            set={(device) => setRun({ ...run, device })}
          />
          <Select
            value={run.engine}
            onChange={(engine) =>
              setRun({ ...run, engine: engine as Run["engine"] })
            }
            options={["Page checks", "PageSpeed"]}
            label="Source"
          />
          <Select
            value={interval}
            onChange={setIntervalName}
            options={["Every 15 minutes", "Every hour", "Daily"]}
            label="Frequency"
          />
          <button className="btn primary">
            <Check />
            Start monitoring
          </button>
        </form>
      )}
    </section>
  );
}
