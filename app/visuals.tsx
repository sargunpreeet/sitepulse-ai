import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  AreaChart,
  Area,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import {
  Gauge,
  Accessibility,
  ShieldCheck,
  Search,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Sparkles,
  ChevronRight,
  ImageIcon,
  Braces,
  Contrast,
  FileCode2,
  Lightbulb,
  Activity,
  CheckCircle2,
  ChevronDown,
  X,
} from "lucide-react";
import { categories, colors, date, type Audit, type Issue } from "@/lib/model";
import { insight } from "@/lib/analyst";

export const icons = [Gauge, Accessibility, ShieldCheck, Search];
export function Select({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (s: string) => void;
  options: string[];
  label: string;
}) {
  return (
    <label className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  );
}

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      className={wide ? "wide" : ""}
    >
      <div className="modalBody">
        <div className="spread">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Delta({ value }: { value: number }) {
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <span
      title="Change vs previous audit"
      className={"delta " + (value > 0 ? "up" : value < 0 ? "down" : "")}
    >
      <Icon size={14} strokeWidth={2.4} />
      {Math.abs(value)}
    </span>
  );
}
export function Scores({
  a,
  prev,
  open,
}: {
  a: Audit;
  prev?: Audit;
  open: (idx: number) => void;
}) {
  return (
    <div className="scores">
      {categories.map((title, i) => {
        const Icon = icons[i];
        return (
          <button className="card score" key={title} onClick={() => open(i)}>
            <span className="row scoreLabel">
              <Icon size={18} color={colors[i]} strokeWidth={2.1} />
              {title}
            </span>
            <span className="scoreRow">
              <span className="row value">
                {a.scores[i]}
                {prev && <Delta value={a.scores[i] - prev.scores[i]} />}
              </span>
              <svg
                viewBox="0 0 72 72"
                aria-hidden="true"
                className="gauge"
                style={{ color: colors[i] }}
              >
                <circle
                  cx="36"
                  cy="36"
                  r="29"
                  stroke="currentColor"
                  opacity=".13"
                  fill="none"
                  strokeWidth="7"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="29"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="7"
                  pathLength="100"
                  strokeDasharray={a.scores[i] + " 100"}
                  strokeLinecap="round"
                  transform="rotate(-90 36 36)"
                />
              </svg>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function HistoryChart({
  history,
  range,
  setRange,
}: {
  history: Audit[];
  range: string;
  setRange: (v: string) => void;
}) {
  const [off, toggle] = useState<number[]>([]);
  const data = history
    .slice()
    .reverse()
    .map((a) => ({
      time: a.time,
      ...Object.fromEntries(a.scores.map((n, i) => [categories[i], n])),
    }));
  const floor = Math.max(
    0,
    Math.floor((Math.min(...history.flatMap((item) => item.scores)) - 4) / 10) *
      10,
  );
  const ticks = Array.from({ length: 5 }, (_, i) =>
    Math.round(floor + ((100 - floor) * i) / 4),
  );
  if (history.length === 1) {
    const audit = history[0];
    return (
      <section className="card chart">
        <div className="spread">
          <h2>Score breakdown</h2>
          <Select
            value={range}
            onChange={setRange}
            label="History range"
            options={[
              "Last 7 days",
              "Last 30 days",
              "Last 90 days",
              "All time",
            ]}
          />
        </div>
        <div className="breakdown">
          {categories.map((c, i) => {
            const count = audit.issues.filter(
              (item) => item.category === c,
            ).length;
            return (
              <div key={c}>
                <div className="spread">
                  <b>{c}</b>
                  <small>
                    {count} {count === 1 ? "issue" : "issues"}
                  </small>
                </div>
                <div className="track">
                  <div
                    style={{
                      width: audit.scores[i] + "%",
                      background: colors[i],
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <small>
          Run another audit for this device and source to see trends.
        </small>
      </section>
    );
  }
  return (
    <section className="card chart">
      <div className="spread">
        <h2>Score history</h2>
        <Select
          value={range}
          onChange={setRange}
          label="History range"
          options={["Last 7 days", "Last 30 days", "Last 90 days", "All time"]}
        />
      </div>
      <div className="legend">
        {categories.map((title, i) => (
          <button
            key={title}
            aria-pressed={!off.includes(i)}
            onClick={() =>
              toggle(
                off.includes(i)
                  ? off.filter((k) => k !== i)
                  : off.length < 3
                    ? [...off, i]
                    : [],
              )
            }
          >
            <span style={{ background: colors[i] }} />
            {title}
          </button>
        ))}
      </div>
      <div className="plot">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={data}
            margin={{ top: 10, bottom: 0, left: 0, right: 6 }}
          >
            <defs>
              {colors.map((color, i) => (
                <linearGradient
                  id={"line" + i}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                  key={color}
                >
                  <stop
                    offset="0%"
                    stopColor={color}
                    stopOpacity={i === 0 ? 0.17 : 0.045}
                  />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid
              vertical={false}
              strokeDasharray="4 5"
              stroke="#e5e7ee"
            />
            <XAxis
              dataKey="time"
              tickFormatter={(t) => date(t)}
              interval="preserveStartEnd"
              minTickGap={28}
              tickLine={false}
              axisLine={false}
              tickMargin={12}
              height={34}
              tick={{ fill: "#7b8295", fontSize: 12 }}
            />
            <YAxis
              width={35}
              domain={[floor, 100]}
              ticks={ticks}
              tickLine={false}
              axisLine={false}
              tickMargin={10}
              tick={{ fill: "#7b8295", fontSize: 12 }}
            />
            <Tooltip
              labelFormatter={(time) => date(Number(time), true)}
              contentStyle={{
                borderRadius: 12,
                fontSize: 13,
                border: "1px solid #ededf2",
                boxShadow: "0 6px 20px #14225310",
              }}
            />
            {categories.map((name, i) => (
              <Area
                key={name}
                hide={off.includes(i)}
                type="monotone"
                dataKey={name}
                stroke={colors[i]}
                fill={"url(#line" + i + ")"}
                strokeWidth={2.5}
                dot={data.length === 1 ? { r: 5 } : false}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Wave() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext("2d")!;
    c.clearRect(0, 0, 900, 270);
    const gradient = c.createLinearGradient(0, 0, 900, 0);
    ["#9883ff", "#6744ff", "#b67bff", "#704afa", "#468afa"].forEach(
      (color, i) => gradient.addColorStop(i / 4, color),
    );
    c.strokeStyle = gradient;
    c.lineWidth = 1.6;
    for (let j = 0; j < 65; j++) {
      const t = j / 64;
      c.globalAlpha = 0.22 + 0.42 * Math.pow(Math.sin(Math.PI * t), 2);
      c.beginPath();
      for (let x = -5; x <= 905; x += 3) {
        const u = x / 900;
        const y =
          122 +
          45 * Math.sin(6.2 * u + 3.7 * t - 0.6) +
          41 * Math.sin(10.6 * u - 2 * t + 0.1) +
          30 * Math.sin(4 * u - 2.2) +
          22 * t;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  }, []);
  return (
    <canvas ref={ref} className="wave" width="900" height="270" aria-hidden />
  );
}

export function Intelligence({
  a,
  prev,
  onAsk,
}: {
  a: Audit;
  prev?: Audit;
  onAsk: () => void;
}) {
  const info = insight(a, prev);
  return (
    <section className="card intelligence">
      <div className="row">
        <span className="aiStar">
          <Sparkles size={19} fill="currentColor" />
        </span>
        <h2>AI insights</h2>
      </div>
      <Wave />
      <div className="insightCopy">
        <h3>{info.title}</h3>
        <p>{info.detail}</p>
      </div>
      <button className="btn aiBtn" onClick={onAsk}>
        <Sparkles size={17} />
        Ask AI analyst
      </button>
    </section>
  );
}

export function Issues({
  issues,
  open,
  action,
  status,
}: {
  issues: Issue[];
  open: (i: Issue) => void;
  action?: ReactNode;
  status?: (i: Issue) => string;
}) {
  return (
    <section className="card issueCard">
      <div className="spread pad">
        <h2>{status ? "Action plan" : "Priority issues"}</h2>
        {action}
      </div>
      {!issues.length ? (
        <div className="empty">
          <CheckCircle2 />
          No matching issues
        </div>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Issue</th>
                <th>Category</th>
                <th>Priority</th>
                <th>{status ? "Status" : "Est. savings"}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {issues.map((i) => {
                const Icon = i.id.includes("image")
                  ? ImageIcon
                  : i.id.includes("javascript")
                    ? Braces
                    : i.id.includes("contrast")
                      ? Contrast
                      : i.id.includes("blocking")
                        ? FileCode2
                        : icons[categories.indexOf(i.category)];
                return (
                  <tr className="clickable" key={i.id} onClick={() => open(i)}>
                    <td>
                      <button className="row issueName">
                        <span className="issueIcon">
                          <Icon size={17} />
                        </span>
                        {i.title}
                      </button>
                    </td>
                    <td>{i.category}</td>
                    <td>
                      <span className={"tag " + i.severity}>{i.severity}</span>
                    </td>
                    <td>{status ? status(i) : i.saving || "—"}</td>
                    <td>
                      <ChevronRight size={17} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
export function Metrics({ a }: { a: Audit }) {
  return (
    <section className="card pad">
      <h2 className="row">
        <Activity size={19} />
        Page metrics
      </h2>
      <div className="metrics">
        {Object.entries(a.metrics).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <small className="source">
        {a.source === "Page checks"
          ? "Each score represents the percentage of HTML checks passed in that category. JavaScript is not executed."
          : a.source === "Sample"
            ? "Sample scores and findings are illustrative. Run an audit to measure a public page."
            : "Lighthouse lab results reflect a single simulated page load. Timings can vary between runs."}
      </small>
    </section>
  );
}
export function Detail({ issue }: { issue: Issue }) {
  return (
    <>
      <div className="row">
        <span className={"tag " + issue.severity}>{issue.severity}</span>
        {issue.category}
        {issue.saving && " · Est. savings " + issue.saving}
      </div>
      <p>{issue.detail}</p>
      <h3 className="row">
        <Lightbulb size={18} />
        Recommended fix
      </h3>
      <p>{issue.action}</p>
    </>
  );
}
