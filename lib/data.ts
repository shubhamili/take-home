import source from "../data/service-usage.json"

type Raw = (typeof source)[number]
export type Row = Omit<Raw, "cost_usd"> & { cost_usd: number | null }
type Issue = { date: string; service: string; reason: string }

export function shift(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
}

export function clean(input: Raw[]) {
  const rows: Row[] = []
  const issues: Issue[] = []
  const dates = [...new Set(input.map(r => r.date))].sort()
  const services = [...new Set(input.map(r => r.service.toLowerCase()))].sort()
  const first = dates[0], last = dates[dates.length - 1]
  const seen = new Set<string>()
  // Prefer the canonical spelling when two records claim the same service-day.
  const priority = (r: Raw) => Number(r.service !== r.service.toLowerCase())
  for (const raw of [...input].sort((a,b) => priority(a) - priority(b))) {
    const { date } = raw
    const service = raw.service.toLowerCase()
    const flag = (reason: string) => issues.push({ date, service, reason })
    const fingerprint = JSON.stringify(raw)
    if (seen.has(fingerprint)) {
      flag("Exact duplicate removed")
      continue
    }
    seen.add(fingerprint)
    if (rows.some(r => r.service === service && r.date === date)) {
      flag("Conflicting record excluded: " + raw.service + " (" + raw.requests + " requests)")
      continue
    }
    if (raw.p95_ms === null) flag("Missing p95 latency")
    if (raw.cost_usd < 0) flag("Unverified negative cost excluded: " + raw.cost_usd + " USD")
    rows.push({ ...raw, service, cost_usd: raw.cost_usd < 0 ? null : raw.cost_usd })
  }
  for (let date = first; date && date <= last; date = shift(date, 1)) {
    for (const service of services) {
      if (!rows.some(r => r.date === date && r.service === service))
        issues.push({ date, service, reason: "Missing service day" })
    }
  }
  return { rows, issues, first, last, services }
}

export const dataset = clean(source)

export function summarize(rows: Row[]) {
  const requests = rows.reduce((n,r) => n + r.requests, 0)
  const errors = rows.reduce((n,r) => n + r.errors, 0)
  const costs = rows.flatMap(r => r.cost_usd === null ? [] : [Math.round(r.cost_usd * 100)])
  const latency = rows.flatMap(r => r.p95_ms === null ? [] : [r.p95_ms])
  return {
    records: rows.length,
    requests: rows.length ? requests : null,
    errors: rows.length ? errors : null,
    errorRatePct: requests ? 100 * errors / requests : null,
    knownCostUsd: costs.length ? costs.reduce((a,b) => a+b, 0) / 100 : null,
    costRecords: costs.length,
    latencyRecords: latency.length,
    // Percentiles cannot be pooled from daily summaries.
    worstDailyP95Ms: latency.length ? Math.max(...latency) : null,
  }
}
