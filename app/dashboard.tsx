"use client";
import { useEffect, useState, useRef } from "react";
import {
  Activity,
  PanelLeft,
  Bell,
  LayoutGrid,
  History,
  GitCompareArrows,
  Radio,
  FileBarChart2,
  Sparkles,
  ListChecks,
  Settings,
  CircleHelp,
  ChevronDown,
  ChevronRight,
  Plus,
  Globe2,
  Check,
  Download,
  Play,
  LoaderCircle,
  Upload,
  Menu,
  X,
  ArrowDownRight,
  ClipboardCheck,
  ScanLine,
} from "lucide-react";
import {
  categories,
  date,
  day,
  label,
  planKey,
  sampleAudits,
  series,
  urlOf,
  type Audit,
  type Device,
  type Issue,
  type Message,
} from "@/lib/model";
import {
  Scores,
  HistoryChart,
  Intelligence,
  Issues,
  Metrics,
  Detail,
  Modal,
  Select,
} from "./visuals";
import {
  Analyze,
  AuditList,
  Compare,
  Connect,
  DevicePicker,
  MonitorPanel,
  download,
  request,
  type Run,
  type Job,
  type Keys,
  type Account,
} from "./panels";

const nav = [
  { name: "Overview", icon: LayoutGrid },
  { name: "Audit history", icon: History },
  { name: "Compare", icon: GitCompareArrows },
  { name: "Monitoring", icon: Radio },
  { name: "Reports", icon: FileBarChart2 },
  { name: "AI analyst", icon: Sparkles },
  { name: "Action plan", icon: ListChecks },
];
type Workspace = Account & { data: Audit[]; plan: Record<string, string> };
const base = {
  name: "My workspace",
  gemini: false,
  psi: false,
  model: "gemini-3.5-flash",
};
const failure = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";
function when(time: number, now: number) {
  const minutes = Math.round((now - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + " hr ago";
  return date(time, true);
}
export default function Dashboard() {
  const [sample, setSample] = useState<Audit[]>([]);
  const [account, setAccount] = useState<Account>(base);
  const [data, setData] = useState<Audit[]>([]);
  const [plan, setPlan] = useState<Record<string, string>>({});
  const [id, setId] = useState("");
  const [tab, setTab] = useState("Overview");
  const [modal, show] = useState("");
  const [range, setRange] = useState("Last 30 days");
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [keys, setKeys] = useState<Keys>({
    gemini: "",
    psi: "",
    model: base.model,
    useGemini: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [toast, say] = useState("");
  const [issue, pick] = useState<Issue>();
  const [category, setCategory] = useState(0);
  const [filter, setFilter] = useState("All issues");
  const [run, setRun] = useState<Run>({
    url: "",
    device: "Mobile",
    engine: "Page checks",
  });
  const [job, setJob] = useState<Job>();
  const [now, setNow] = useState(0);
  const [seen, setSeen] = useState("");
  const [chat, setChat] = useState<Record<string, Message[]>>({});
  const [initial, setInitial] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const pending = useRef(false);

  useEffect(() => {
    const current = Date.now();
    setNow(current);
    const clock = window.setInterval(() => setNow(Date.now()), 15000);
    const samples = sampleAudits(current);
    const controller = { cancelled: false };
    request<Workspace>()
      .then((res) => {
        if (controller.cancelled) return;
        setAccount(res);
        setData(res.data);
        setPlan(res.plan);
        setKeys((k) => ({ ...k, model: res.model, useGemini: res.gemini }));
        setId(
          res.data[0]?.id || samples.find((x) => x.device === "Mobile")!.id,
        );
      })
      .catch((e) => setLoadError(failure(e)))
      .finally(() => setSample(samples));
    return () => {
      controller.cancelled = true;
      clearInterval(clock);
    };
  }, []);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => say(""), 3600);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    if (!job || now < job.next || pending.current || busy) return;
    pending.current = true;
    const next = Date.now() + job.minutes * 60000;
    request<Audit>({
      type: "audit",
      url: job.url,
      device: job.device,
      engine: job.engine,
      key: keys.psi,
    })
      .then((saved) => {
        setData((old) => [saved, ...old].slice(0, 180));
        setJob((old) =>
          old === job
            ? {
                ...job,
                next,
                last: "Saved " + date(saved.time, true),
                error: false,
              }
            : old,
        );
        say("Scheduled audit saved");
      })
      .catch((e) =>
        setJob((old) =>
          old === job ? { ...job, next, error: true, last: failure(e) } : old,
        ),
      )
      .finally(() => {
        pending.current = false;
      });
  }, [now, job, busy, keys.psi]);

  if (!sample.length)
    return (
      <div className="loading">
        <Activity />
        Loading SitePulse…
      </div>
    );
  const all = [...data, ...sample];
  const a =
    all.find((x) => x.id === id) || sample.find((x) => x.device === "Mobile")!;
  const history = all.filter((b) => series(a, b) && b.time <= a.time);
  const prev = history[1];
  const pageAudits = all.filter(
    (b) =>
      a.url === b.url && (b.source === "Sample") === (a.source === "Sample"),
  );
  const websites = all.filter(
    (b, i) =>
      all.findIndex(
        (x) =>
          x.url === b.url &&
          (x.source === "Sample") === (b.source === "Sample"),
      ) === i,
  );
  const visible = history.filter(
    (b) =>
      range === "All time" ||
      a.time - b.time < parseInt(range.split(" ")[1]) * day,
  );
  const status = (i: Issue) => plan[planKey(a, i)] || "Open";
  const outstanding = a.issues.filter((i) => status(i) !== "Done");
  const alerts = (data.length ? data : sample)
    .flatMap((b, i, items) => {
      const previous = items.slice(i + 1).find((x) => series(x, b));
      if (!previous) return [];
      const drops = categories.filter(
        (c, j) => previous.scores[j] - b.scores[j] >= 5,
      );
      return drops.length
        ? [
            {
              audit: b,
              reason: drops.join(", ") + " dropped by at least 5 points",
            },
          ]
        : [];
    })
    .slice(0, 8);
  const latest = data[0] || sample[1];
  const initials = account.name
    .split(/[\s@]+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const close = () => {
    show("");
    setError("");
  };
  function navigate(name: string) {
    setDrawer(false);
    close();
    setFilter("All issues");
    if (name === "AI analyst") {
      setInitial("");
      show("AI analyst");
      return;
    }
    setTab(name);
    window.scrollTo(0, 0);
  }
  function select(b: Audit) {
    setId(b.id);
    navigate("Overview");
  }
  function openIssue(i: Issue) {
    pick(i);
    show("issue");
  }
  function runDialog(device = a.device, newUrl = false) {
    setError("");
    setRun({
      url: newUrl ? "" : a.url,
      device,
      engine:
        a.source === "Lighthouse" || keys.psi || account.psi
          ? "PageSpeed"
          : "Page checks",
    });
    show("audit");
  }
  async function saveAudit(upload?: File) {
    setBusy(true);
    setError("");
    try {
      if (upload && upload.size > 17 * 1024 * 1024)
        throw new Error("Choose a JSON report smaller than 17 MB.");
      const payload = upload
        ? { type: "import", report: JSON.parse(await upload.text()) }
        : { type: "audit", ...run, url: urlOf(run.url.trim()), key: keys.psi };
      const saved = await request<Audit>(payload);
      setData((old) =>
        [saved, ...old].sort((x, y) => y.time - x.time).slice(0, 180),
      );
      setNow(Date.now());
      select(saved);
      say("Audit saved");
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Choose a valid Lighthouse JSON file."
          : failure(e),
      );
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  async function updateStatus(i: Issue, value: string) {
    setBusy(true);
    setError("");
    try {
      const items = { ...plan, [planKey(a, i)]: value };
      await request({ type: "plan", items });
      setPlan(items);
      say("Action plan updated");
      close();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  const navItem = ({ name, icon: Icon }: (typeof nav)[number]) => (
    <button
      key={name}
      className={"navItem " + (name === tab ? "active" : "")}
      title={name}
      onClick={() => navigate(name)}
    >
      <Icon />
      <span>{name}</span>
      {name === "Action plan" && !!outstanding.length && (
        <span className="count">{outstanding.length}</span>
      )}
    </button>
  );
  return (
    <div
      className={
        "shell " + (collapsed ? "collapsed " : "") + (drawer ? "drawer" : "")
      }
    >
      {drawer && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside>
        <div className="brand">
          <img src="./favicon.svg" width="34" height="34" alt="" />
          <span>
            SitePulse<span className="brandAI"> AI</span>
          </span>
          <button
            className="icon mobile"
            onClick={() => setDrawer(false)}
            aria-label="Close"
          >
            <X />
          </button>
        </div>
        <nav>
          <div className="navTitle">Workspace</div>
          {nav.slice(0, 5).map(navItem)}
          <div className="navTitle second">Intelligence</div>
          {nav.slice(5).map(navItem)}
        </nav>
        <div className="bottomNav">
          <button
            className="navItem"
            title="Settings"
            onClick={() => show("Settings")}
          >
            <Settings />
            <span>Settings</span>
          </button>
          <button className="navItem" title="Help" onClick={() => show("Help")}>
            <CircleHelp />
            <span>Help center</span>
          </button>
        </div>
        <button
          className="profile"
          title="Workspace settings"
          onClick={() => show("Settings")}
        >
          <span className="avatar">{initials}</span>
          <span className="who">
            <b>{account.name}</b>
            <small>Personal workspace</small>
          </span>
        </button>
      </aside>
      <div className="right">
        <header>
          <div className="row sites">
            <button
              className="icon desktop"
              onClick={() => setCollapsed(!collapsed)}
              aria-label="Toggle navigation"
            >
              <PanelLeft />
            </button>
            <button
              className="icon mobile"
              onClick={() => setDrawer(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </button>
            <span className="divider" />
            <button className="switcher" onClick={() => show("Websites")}>
              {a.source === "Sample" ? (
                <span className="linear" />
              ) : (
                <Globe2 size={20} />
              )}
              <span>{label(a.url)}</span>
              <ChevronDown size={16} />
            </button>
          </div>
          <div className="row tools">
            <button
              className="icon notify"
              title="Notifications"
              aria-label="Notifications"
              onClick={() => {
                setSeen(latest.id);
                show("Notifications");
              }}
            >
              <Bell />
              {seen !== latest.id && <i />}
            </button>
            <span className="divider" />
            <button
              className="btn export"
              title="Download HTML report"
              aria-label="Export report"
              onClick={() => download(a)}
            >
              <Download />
              <span>Export report</span>
            </button>
            <button className="btn primary" onClick={() => runDialog()}>
              <Play fill="currentColor" strokeWidth={1.5} />
              Run audit
            </button>
          </div>
        </header>
        <main>
          {loadError && (
            <div className="error">
              {loadError}{" "}
              <button className="link" onClick={() => location.reload()}>
                Retry
              </button>
            </div>
          )}
          <div className="heading spread">
            <div>
              <h1>{tab === "Overview" ? "Website overview" : tab}</h1>
              <div className="last">
                <span />
                {history[0] === pageAudits.find((b) => series(a, b))
                  ? "Last audit"
                  : "Viewing audit"}{" "}
                {when(a.time, now)}
                <b>·</b>
                {a.source === "Sample" ? "Sample data" : a.source}
              </div>
            </div>
            {tab === "Overview" && (
              <DevicePicker
                selected={a.device}
                set={(d) => {
                  const found = pageAudits.find(
                    (b) => b.device === d && b.source === a.source,
                  );
                  if (found) select(found);
                  else runDialog(d);
                }}
              />
            )}
          </div>
          {tab === "Overview" && (
            <>
              <Scores
                a={a}
                prev={prev}
                open={(idx) => {
                  setCategory(idx);
                  show("category");
                }}
              />
              <div className="center">
                <HistoryChart
                  history={visible}
                  range={range}
                  setRange={setRange}
                />
                <Intelligence
                  a={a}
                  prev={prev}
                  onAsk={() => navigate("AI analyst")}
                />
              </div>
              <Issues
                issues={outstanding.slice(0, 5)}
                open={openIssue}
                action={
                  <button
                    className="link"
                    onClick={() => navigate("Action plan")}
                  >
                    View all issues <ChevronRight size={16} />
                  </button>
                }
              />
              <Metrics a={a} />
            </>
          )}
          {(tab === "Audit history" || tab === "Reports") && (
            <AuditList
              key={tab}
              data={pageAudits}
              open={select}
              report={tab === "Reports"}
            />
          )}
          {tab === "Compare" && <Compare key={a.id} a={a} data={all} />}
          {tab === "Monitoring" && (
            <MonitorPanel
              job={job}
              setJob={setJob}
              defaults={{
                url: a.url,
                device: a.device,
                engine: a.source === "Lighthouse" ? "PageSpeed" : "Page checks",
              }}
            />
          )}
          {tab === "Action plan" && (
            <Issues
              issues={a.issues.filter(
                (i) => filter === "All issues" || filter === status(i),
              )}
              open={openIssue}
              status={status}
              action={
                <Select
                  value={filter}
                  onChange={setFilter}
                  label="Filter issues"
                  options={["All issues", "Open", "In progress", "Done"]}
                />
              }
            />
          )}
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
      {modal === "audit" && (
        <Modal
          title="Run audit"
          close={() => {
            if (!busy) close();
          }}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              saveAudit();
            }}
          >
            <label>
              Website URL
              <input
                autoFocus
                required
                placeholder="https://example.com"
                maxLength={1500}
                value={run.url}
                onChange={(e) => setRun({ ...run, url: e.target.value })}
              />
            </label>
            <DevicePicker
              selected={run.device}
              set={(d) => setRun({ ...run, device: d })}
            />
            <label>
              Audit source
              <Select
                label="Audit source"
                value={run.engine}
                options={["Page checks", "PageSpeed"]}
                onChange={(engine) =>
                  setRun({ ...run, engine: engine as Run["engine"] })
                }
              />
            </label>
            <small>
              {run.engine === "Page checks"
                ? "Check 17 signals in the public page’s HTML. Each score shows the share of passed checks in that category."
                : "Google PageSpeed runs Lighthouse and measures browser performance. Shared quota is limited. Add a PageSpeed key in Settings."}
            </small>
            {error && <div className="error">{error}</div>}
            <button className="btn primary" disabled={busy}>
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  Analyzing page…
                </>
              ) : (
                <>
                  <ScanLine />
                  Run audit
                </>
              )}
            </button>
            <input
              hidden
              type="file"
              ref={file}
              accept=".json,application/json"
              onChange={(e) => {
                if (e.target.files?.[0]) saveAudit(e.target.files[0]);
              }}
            />
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => file.current?.click()}
            >
              <Upload />
              Import Lighthouse JSON
            </button>
            <button
              className="link"
              type="button"
              disabled={busy}
              onClick={() => show("Settings")}
            >
              Manage API keys
            </button>
          </form>
        </Modal>
      )}
      {modal === "Websites" && (
        <Modal title="Websites" close={close}>
          <div className="stack">
            {websites.map((b) => (
              <button
                key={b.id}
                className="siteOption"
                onClick={() => select(b)}
              >
                <Globe2 size={19} />
                {label(b.url)}
                {b.source === "Sample" && <small>Sample</small>}
                {(b.source === "Sample") === (a.source === "Sample") &&
                  b.url === a.url && <Check size={18} />}
              </button>
            ))}
            <button
              className="btn primary"
              onClick={() => runDialog(a.device, true)}
            >
              <Plus />
              Add website
            </button>
          </div>
        </Modal>
      )}
      {modal === "AI analyst" && (
        <Modal title="AI analyst" close={close} wide>
          <Analyze
            key={a.id}
            a={a}
            keys={keys}
            settings={() => show("Settings")}
            initial={initial}
            messages={chat[a.id] || []}
            setMessages={(msgs) => setChat((old) => ({ ...old, [a.id]: msgs }))}
          />
        </Modal>
      )}
      {modal === "Settings" && (
        <Modal title="Settings" close={close}>
          <Connect
            keys={keys}
            account={account}
            save={(k) => {
              setKeys(k);
              close();
              setDrawer(false);
              say("Settings saved for this session");
            }}
          />
        </Modal>
      )}
      {modal === "issue" && issue && (
        <Modal title={issue.title} close={close}>
          <div className="stack">
            <Detail issue={issue} />
            <h3>Action status</h3>
            <div className="row wrap">
              {["Open", "In progress", "Done"].map((v) => (
                <button
                  key={v}
                  className={"btn " + (v === status(issue) ? "chosen" : "")}
                  disabled={busy}
                  onClick={() => updateStatus(issue, v)}
                >
                  {v === status(issue) && <Check />}
                  {v}
                </button>
              ))}
            </div>
            {error && <div className="error">{error}</div>}
            <button
              className="btn aiBtn"
              onClick={() => {
                setInitial("How do I fix “" + issue.title + "”?");
                show("AI analyst");
              }}
            >
              <Sparkles />
              Ask about this issue
            </button>
          </div>
        </Modal>
      )}
      {modal === "category" && (
        <Modal
          title={categories[category] + " · " + a.scores[category] + "/100"}
          close={close}
        >
          <div className="stack">
            {category === 0 && <Metrics a={a} />}
            <h3>Findings</h3>
            {!a.issues.some((i) => i.category === categories[category]) && (
              <p>No failed checks for this category.</p>
            )}
            {a.issues
              .filter((i) => i.category === categories[category])
              .map((i) => (
                <button
                  className="siteOption"
                  key={i.id}
                  onClick={() => openIssue(i)}
                >
                  <span className={"tag " + i.severity}>{i.severity}</span>
                  {i.title}
                  <ChevronRight size={16} />
                </button>
              ))}
          </div>
        </Modal>
      )}
      {modal === "Notifications" && (
        <Modal title="Notifications" close={close}>
          <div className="stack">
            <button className="siteOption" onClick={() => select(latest)}>
              <ClipboardCheck />
              Latest {latest.source.toLowerCase()} audit · {label(latest.url)} ·{" "}
              {latest.device}
            </button>
            {alerts.map((alert) => (
              <button
                className="siteOption"
                key={alert.audit.id}
                onClick={() => select(alert.audit)}
              >
                <ArrowDownRight />
                {label(alert.audit.url)} · {alert.reason} ·{" "}
                {date(alert.audit.time, true)}
              </button>
            ))}
            {!alerts.length && (
              <p>No drops of 5 points or more detected in saved audits.</p>
            )}
          </div>
        </Modal>
      )}
      {modal === "Help" && (
        <Modal title="Help center" close={close}>
          <div className="stack">
            <h3>Run your first audit</h3>
            <p>
              Choose Run audit and enter a public URL. Page checks analyze the
              initial HTML. For browser measurements, select PageSpeed or import
              a Lighthouse JSON report with all four categories.
            </p>
            <h3>Compare results</h3>
            <p>
              Use the site menu to switch pages. Score changes use the previous
              audit for the same URL, device and source. Compare lets you choose
              a different baseline. Up to 180 recent audits appear in this
              workspace.
            </p>
            <h3>Review improvements</h3>
            <p>
              Open an issue for a suggested fix. Track it in Action plan or ask
              the analyst about it. Export report downloads an HTML file you can
              print to PDF.
            </p>
            <button className="btn" onClick={() => show("Settings")}>
              <Settings />
              Configure AI and PageSpeed
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
