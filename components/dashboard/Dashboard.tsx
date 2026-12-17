"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Moon,
  Sun,
  ArrowRight,
  Search,
  TriangleAlert,
  Layers,
  X,
  ArrowDownUp,
  Database,
  ChevronRight,
  CalendarDays,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import type { report } from "../../lib/insights";

type Data = ReturnType<typeof report>;
type Service = Data["priorities"][number];
const metrics = {
  requests: "Requests",
  errorRatePct: "Error rate",
  knownCostUsd: "Known cost",
};
type Metric = keyof typeof metrics;
const keys = Object.keys(metrics) as Metric[];
const colors = ["#6557ef", "#0aaf99", "#eb9a39"];
const number = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("en-US");
function format(k: Metric, n: number | null) {
  if (n == null) return "—";
  return k === "requests"
    ? number(n)
    : k === "errorRatePct"
      ? n.toFixed(2) + "%"
      : n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}
const day = (d: string) =>
  new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const columns = [
  "Service",
  "Requests",
  "Errors",
  "Error rate",
  "Worst daily p95",
  "Known cost",
  "Status",
];
function cells(s: Service) {
  const p = s.period;
  return [
    s.service,
    p.requests,
    p.errors,
    p.errorRatePct,
    p.worstDailyP95Ms,
    p.knownCostUsd,
    s.status,
  ];
}

export default function Dashboard({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial);
  const [dark, setDark] = useState(false);
  const [metric, setMetric] = useState<Metric>("errorRatePct");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ index: -1, dir: 1 });
  const [detail, setDetail] = useState<Service | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const dates = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setDark(localStorage.getItem("theme") === "dark");
  }, []);
  const { available, summary, priorities, morning, from, to, service, issues } =
    data;
  async function load(name: string, start = from, end = to) {
    setBusy(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({ from: start, to: end });
      if (name) params.set("service", name);
      const response = await fetch("/api/usage?" + params);
      if (!response.ok) throw Error();
      setData(await response.json());
      setQuery("");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  function inspect(s: Service | null) {
    setDetail(s);
    modal.current?.showModal();
  }
  const top = priorities[0];
  const latest = morning.latest;
  const visible = priorities.filter((s) =>
    s.service.includes(query.trim().toLowerCase()),
  );
  if (sort.index >= 0)
    visible.sort((a, b) => {
      const x = cells(a)[sort.index],
        y = cells(b)[sort.index];
      if (x === null || y === null)
        return Number(x === null) - Number(y === null);
      return (
        sort.dir *
        (typeof x === "number" ? x - Number(y) : x.localeCompare(String(y)))
      );
    });
  const shares = priorities
    .filter((s) => s.latest)
    .sort((a, b) => b.latest!.errors - a.latest!.errors);
  const parts = shares
    .slice(0, 3)
    .map((s) => ({ name: s.service, value: s.latest!.errors }));
  if (shares.length > 3)
    parts.push({
      name: "Others",
      value: shares.slice(3).reduce((n, s) => n + s.latest!.errors, 0),
    });
  let offset = 0;
  const ring = parts
    .map((p, i) => {
      const start = offset;
      offset += (100 * p.value) / (latest.errors || 1);
      return [...colors, "var(--other)"][i] + " " + start + "% " + offset + "%";
    })
    .join(",");
  return (
    <div className={dark ? "dashboard night" : "dashboard"}>
      <header>
        <nav>
          <strong>
            <Activity size={32} />
            Pulse
          </strong>
          <span>Operations</span>
          <button
            aria-label={dark ? "Use light mode" : "Use dark mode"}
            onClick={() => {
              localStorage.setItem("theme", dark ? "light" : "dark");
              setDark(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </header>
      <main aria-busy={busy}>
        <div className="row wrap">
          <div>
            <h1>Operations overview</h1>
            <small>
              Latest available data · {day(available.last)},{" "}
              {available.last.slice(0, 4)}
            </small>
          </div>
          <div className="row filters">
            <label>
              <Layers />
              <select
                aria-label="Filter by service"
                disabled={busy}
                value={service ?? ""}
                onChange={(e) => load(e.target.value)}
              >
                <option value="">All services</option>
                {available.services.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <button disabled={busy} onClick={() => dates.current?.showModal()}>
              <CalendarDays />
              {day(from)} – {day(to)}
            </button>
          </div>
        </div>
        {failed && (
          <p role="alert">
            Couldn’t refresh. Previous data shown. Try the filter again.
          </p>
        )}
        {busy && <p role="status">Updating…</p>}
        <div className="cards">
          {keys.map((k, i) => {
            const prev = morning.previousWeek;
            const current = summary[k],
              base = prev[k];
            const compare =
              from === morning.lastWeek.from &&
              prev.complete &&
              morning.lastWeek.complete &&
              (k !== "knownCostUsd" ||
                (summary.costRecords === summary.records &&
                  prev.costRecords === prev.records));
            const delta =
              compare && current !== null && base
                ? (current / base - 1) * 100
                : null;
            const values = data.daily.map((d) => d[k]);
            const nums = values.filter((v) => v !== null);
            const min = Math.min(...nums),
              span = Math.max(...nums) - min;
            return (
              <button
                className="panel stat"
                key={k}
                onClick={() => setMetric(k)}
                aria-pressed={metric === k}
              >
                <span>{metrics[k]}</span>
                <b>{format(k, current)}</b>
                <small>
                  {delta === null ? (
                    "Selected period"
                  ) : (
                    <>
                      <em className={i === 1 && delta > 0 ? "red" : ""}>
                        {delta > 0 ? "+" : ""}
                        {delta.toFixed(1)}%
                      </em>{" "}
                      vs prior 7 days
                    </>
                  )}
                </small>
                {nums.length === values.length && nums.length > 1 && (
                  <svg viewBox="0 0 100 46" aria-hidden>
                    <polyline
                      stroke={colors[i]}
                      strokeWidth="2.6"
                      fill="none"
                      strokeLinejoin="round"
                      points={nums
                        .map((v, j) =>
                          [
                            2 + (96 * j) / (nums.length - 1),
                            41 - (36 * (v - min)) / (span || 1),
                          ].join(","),
                        )
                        .join(" ")}
                    />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
        {!!issues.length && (
          <button className="quality" onClick={() => inspect(null)}>
            <Database />
            {issues.length} data notes · Review coverage <ChevronRight />
          </button>
        )}
        {top.signals.length > 0 && (
          <aside className="row wrap">
            <TriangleAlert />
            <div>
              <strong>
                {top.service} needs attention · {day(to)}
              </strong>
              <p>
                {number(top.latest!.errors)} errors (
                {Math.round((top.latest!.errors * 100) / (latest.errors || 1))}%
                of reported errors{service ? " in selection" : ""}) ·{" "}
                {top.signals.join(" · ")}
              </p>
            </div>
            <button onClick={() => inspect(top)}>
              Investigate <ArrowRight />
            </button>
          </aside>
        )}
        <div className="charts">
          <section className="panel">
            <div className="row wrap">
              <h2>Usage trends</h2>
              <select
                aria-label="Chart metric"
                value={metric}
                onChange={(e) => setMetric(e.target.value as Metric)}
              >
                {keys.map((k) => (
                  <option value={k} key={k}>
                    {metrics[k]}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ height: 224, marginTop: 20 }}>
              {summary[metric] === null ? (
                "No observations for this metric"
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.daily} margin={{ right: 20, top: 8 }}>
                    <defs>
                      <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
                        <stop stopColor="#7062ff" stopOpacity=".24" />
                        <stop
                          offset="100%"
                          stopColor="#7062ff"
                          stopOpacity=".01"
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--line)"
                      strokeDasharray="4 4"
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={day}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={18}
                      dy={7}
                    />
                    <YAxis
                      width={58}
                      tickFormatter={(v) =>
                        metric === "errorRatePct"
                          ? +v.toFixed(3) + "%"
                          : (metric === "knownCostUsd" ? "$" : "") +
                            Intl.NumberFormat("en", {
                              notation: "compact",
                            }).format(v)
                      }
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--card)",
                        borderColor: "var(--line)",
                        borderRadius: 10,
                      }}
                      formatter={(v) => [
                        format(metric, Number(v)),
                        metrics[metric],
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey={metric}
                      stroke="#7164ff"
                      strokeWidth={3}
                      fill="url(#fade)"
                      dot={{ r: 3, fill: "var(--card)" }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
          <section className="panel">
            <div className="row">
              <h2>Error contribution</h2>
              <small>{day(to)}</small>
            </div>
            <div
              className="ring"
              style={{
                background: latest.errors
                  ? "conic-gradient(" + ring + ")"
                  : "var(--line)",
              }}
            >
              <div>
                <b>{number(latest.errors)}</b>
                <small>Errors</small>
              </div>
            </div>
            {parts.map((p, i) => (
              <div key={p.name} className="legend">
                <i style={{ background: [...colors, "var(--other)"][i] }} />
                {p.name}
                <span>{number(p.value)}</span>
                <strong>
                  {latest.errors
                    ? Math.round((100 * p.value) / latest.errors) + "%"
                    : "—"}
                </strong>
              </div>
            ))}
          </section>
        </div>
        <section className="panel tablebox">
          <div className="row wrap">
            <div>
              <h2>Service health</h2>
              <small>Period totals · Status as of {day(to)}</small>
            </div>
            <label>
              <Search />
              <input
                type="search"
                aria-label="Search services"
                placeholder="Search services"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  {columns.map((c, i) => (
                    <th key={c}>
                      <button
                        onClick={() =>
                          setSort({
                            index: i,
                            dir:
                              i === sort.index ? -sort.dir : i === 0 ? 1 : -1,
                          })
                        }
                      >
                        {c}
                        {sort.index === i ? (
                          sort.dir === 1 ? (
                            " ↑"
                          ) : (
                            " ↓"
                          )
                        ) : (
                          <ArrowDownUp />
                        )}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((s) => (
                  <tr key={s.service}>
                    <td>
                      <button onClick={() => inspect(s)}>
                        {s.service}
                        <ChevronRight />
                      </button>
                    </td>
                    <td>{number(s.period.requests)}</td>
                    <td>{number(s.period.errors)}</td>
                    <td>{format("errorRatePct", s.period.errorRatePct)}</td>
                    <td>
                      {s.period.worstDailyP95Ms === null
                        ? "—"
                        : number(s.period.worstDailyP95Ms) + " ms"}
                    </td>
                    <td>{format("knownCostUsd", s.period.knownCostUsd)}</td>
                    <td>
                      <em
                        className={
                          s.signals.length
                            ? "red"
                            : s.status === "no spike"
                              ? "green"
                              : ""
                        }
                      >
                        {s.status}
                      </em>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visible.length && <p>No matching services. Try another name.</p>}
        </section>
        <button className="quality" onClick={() => inspect(null)}>
          <Database />
          {summary.records}/{summary.expectedRecords} service days reported ·
          Data quality <ChevronRight />
        </button>
      </main>
      <dialog ref={dates} aria-label="Choose dates">
        <form
          key={from + to}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const a = String(f.get("from")),
              b = String(f.get("to"));
            if (a > b) {
              window.alert("Start must be on or before end.");
              return;
            }
            dates.current?.close();
            load(service ?? "", a, b);
          }}
        >
          <h2>Date range</h2>
          <label>
            From
            <input
              type="date"
              required
              name="from"
              min={available.first}
              max={available.last}
              defaultValue={from}
            />
          </label>
          <label>
            To
            <input
              type="date"
              required
              name="to"
              min={available.first}
              max={available.last}
              defaultValue={to}
            />
          </label>
          <div className="row wrap">
            {[7, 30].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  dates.current?.close();
                  load(
                    service ?? "",
                    n === 7 ? initial.from : available.first,
                    available.last,
                  );
                }}
              >
                Last {n} days
              </button>
            ))}
            <button className="primary">Apply</button>
          </div>
          <button
            type="button"
            aria-label="Close dates"
            className="close"
            onClick={() => dates.current?.close()}
          >
            <X />
          </button>
        </form>
      </dialog>
      <dialog ref={modal} aria-label="Details">
        <button
          className="close"
          aria-label="Close details"
          onClick={() => modal.current?.close()}
        >
          <X />
        </button>
        {detail ? (
          <>
            <h2>{detail.service}</h2>
            <small>
              {to} · {detail.latest?.region ?? "No report"}
            </small>
            <p>{detail.signals.join(" · ") || detail.status}</p>
            <p>
              {number(detail.latest?.errors ?? null)} errors across{" "}
              {number(detail.latest?.requests ?? null)} requests
            </p>
            <p>
              Error rate <b>{format("errorRatePct", detail.rate)}</b> vs{" "}
              {format("errorRatePct", detail.baseline.errorRatePct)} over{" "}
              {detail.baseline.records} of 7 prior days.
            </p>
            {detail.excessErrors !== null && (
              <p>
                Estimated {number(Math.abs(detail.excessErrors))}{" "}
                {detail.excessErrors >= 0 ? "more" : "fewer"} errors than
                expected at the prior rate.
              </p>
            )}
            <p>
              Daily p95 <b>{detail.latest?.p95_ms ?? "—"} ms</b> vs prior
              seven-day median of {detail.medianDailyP95Ms ?? "—"} ms.
            </p>
            {!!detail.signals.length && (
              <p>
                Check recent deployments and dependency errors in{" "}
                {detail.latest?.region}. Compare slow requests with failures.
              </p>
            )}
            <small>
              Flags use service history, not SLA targets. Comparisons can
              include days before the filter.
            </small>
            <button
              className="primary"
              onClick={() => {
                modal.current?.close();
                load(service ? "" : detail.service);
                window.scrollTo(0, 0);
              }}
            >
              {service ? "Show all services" : "Filter to this service"}
              <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <h2>Data quality</h2>
            <p>
              {from} – {to} · {service ?? "All services"}
            </p>
            <p>
              {summary.costRecords} cost and {summary.latencyRecords} latency
              readings across {summary.expectedRecords} expected service days.
              Missing readings are excluded.
            </p>
            {issues.map((v, i) => (
              <p key={i}>
                <b>
                  {day(v.date)} · {v.service}
                </b>
                <br />
                {v.reason}
              </p>
            ))}
            {!issues.length && <p>No flagged records in this selection.</p>}
          </>
        )}
      </dialog>
    </div>
  );
}
