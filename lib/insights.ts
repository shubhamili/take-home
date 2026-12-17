import { dataset, shift, summarize, type Row } from "./data"

function health(service: string, end: string) {
  const history = dataset.rows.filter(r => r.service === service && r.date <= end)
  const latest = history.find(r => r.date === end)
  const prior = history.filter(r => r.date >= shift(end,-7) && r.date < end)
  const baseline = summarize(prior)
  const rate = latest ? summarize([latest]).errorRatePct : null
  const reference = baseline.errorRatePct
  const comparable = prior.length === 7 && rate !== null && reference !== null && latest
  const excessErrors = comparable
    ? Math.round(latest.errors - latest.requests * reference / 100) : null
  const latencies = prior.flatMap(r => r.p95_ms === null ? [] : [r.p95_ms]).sort((a,b) => a-b)
  const median = latencies.length === 7 ? latencies[3] : null
  const signals: string[] = []
  // Triage heuristics, not contractual service targets.
  if (comparable && rate >= reference * 1.5 && rate - reference >= 0.25)
    signals.push("Elevated error rate")
  if (latest?.p95_ms != null && median !== null &&
      latest.p95_ms >= median * 1.5 && latest.p95_ms - median >= 100)
    signals.push("Slower responses")
  // A moving baseline can hide a gradual slowdown. Check consecutive days too.
  const recent = history.filter(r => r.date >= shift(end,-3))
    .sort((a,b) => a.date.localeCompare(b.date)).map(r => r.p95_ms)
  if (recent.length === 4 && recent.every((v,i) => v !== null &&
      (i === 0 || v > Number(recent[i-1]))) &&
      Number(recent[3]) - Number(recent[0]) >= 100 &&
      Number(recent[3]) >= Number(recent[0]) * 1.2)
    signals.push("P95 rose three days in a row")
  return {
    service, latest: latest ?? null, rate, baseline, medianDailyP95Ms: median,
    excessErrors, signals,
    status: !latest ? "missing" : signals.length ? "investigate" :
      !comparable || median === null || latest.p95_ms === null ? "limited data" : "no spike",
  }
}

function windowSummary(rows: Row[], end: string, count: number) {
  const from = shift(end,-6)
  const stats = summarize(rows.filter(r => r.date >= from && r.date <= end))
  return { from, to: end, complete: stats.records === 7 * count, ...stats }
}

export function report(from: string, to: string, service?: string) {
  const { first, last, services, rows, issues } = dataset
  const selected = service ? [service] : services
  const history = rows.filter(r => selected.includes(r.service))
  const range = history.filter(r => r.date >= from && r.date <= to)
  const daily = []
  for (let date = from; date <= to; date = shift(date,1)) {
    daily.push({ date, ...summarize(range.filter(r => r.date === date)) })
  }
  const priorities = selected.map(name => ({
    ...health(name,to),
    period: summarize(range.filter(r => r.service === name)),
  })).sort((a,b) => Number(b.signals.length > 0) - Number(a.signals.length > 0)
    || (b.excessErrors ?? 0) - (a.excessErrors ?? 0))
  return {
    available: { first, last, services }, from, to, service: service ?? null,
    summary: { ...summarize(range), expectedRecords: selected.length * daily.length },
    daily, records: range, priorities,
    morning: {
      asOf: to, baselineFrom: shift(to,-7), baselineTo: shift(to,-1),
      latest: summarize(history.filter(r => r.date === to)),
      lastWeek: windowSummary(history,to,selected.length),
      previousWeek: windowSummary(history,shift(to,-7),selected.length),
    },
    issues: issues.filter(i => selected.includes(i.service) && i.date >= from && i.date <= to),
  }
}


