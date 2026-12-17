import { expect, test } from "vitest"
import { GET } from "../app/api/usage/route"
import { dataset, summarize } from "../lib/data"
import { report } from "../lib/insights"

const full = report(dataset.first, dataset.last)
const query = (params: string) => GET(new Request("http://localhost/api/usage?" + params))

test("deduplicates without inventing gateway traffic", () => {
  expect(full.summary).toMatchObject({ records: 239, expectedRecords: 240, costRecords: 238, latencyRecords: 237 })
  expect(full.issues).toHaveLength(6)
  expect(full.records.filter(r => r.service === "payments-api" && r.date === "2026-10-12")).toHaveLength(1)
  expect(full.records.find(r => r.service === "payments-api" && r.date === "2026-10-19")?.requests).toBe(95398)
})

test("missing values only affect the relevant metric", () => {
  expect(report("2026-10-09","2026-10-09","search").summary).toMatchObject({ knownCostUsd: null, errors: 1695 })
  expect(report("2026-10-05","2026-10-05","media-resize").summary).toMatchObject({ worstDailyP95Ms: null, requests: 56975 })
})

test("missing traffic is unknown, not zero", () => {
  const result = report("2026-10-19","2026-10-19","web-gateway")
  expect(result.daily[0].requests).toBeNull()
  expect(result.priorities[0].status).toBe("missing")
  expect(result.morning.lastWeek.complete).toBe(false)
})

test("weights errors by traffic and sums whole cents", () => {
  const row = dataset.rows[0]
  expect(summarize([{...row, requests: 10, errors: 1, cost_usd: .1},
    {...row, requests: 90, errors: 1, cost_usd: .2}])).toMatchObject({ errorRatePct: 2, knownCostUsd: .3 })
})

test("ranks search first and compares flat seven-day windows", () => {
  const top = full.priorities[0]
  expect(top.excessErrors).toBe(3513)
  expect(top.service).toBe("search")
  expect(top.signals).toEqual(["Elevated error rate", "P95 rose three days in a row"])
  const { lastWeek, previousWeek } = report(dataset.first,dataset.last,"search").morning
  expect(lastWeek.errors).toBe(42156)
  expect(previousWeek.errors).toBe(13495)
})

test("historical filters never look ahead", async () => {
  const data = await query("service=SEARCH&from=2026-10-01&to=2026-10-02").json()
  expect(data.records).toHaveLength(2)
  expect(data.priorities[0].status).toBe("limited data")
  expect(data.priorities[0].latest.date).toBe("2026-10-02")
})

test.each(["service=bad","from=2026-10-04&to=2026-10-02","to=2026-10-32","from=2026-09-30","to=oops"])("rejects %s", params => {
  expect(query(params).status).toBe(400)
})

