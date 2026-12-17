import { dataset } from "../../../lib/data"
import { report } from "../../../lib/insights"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const from = params.get("from") ?? dataset.first
  const to = params.get("to") ?? dataset.last
  const service = params.get("service")?.trim().toLowerCase()
  const bad = (error: string) => Response.json({ error }, { status: 400 })
  if (service !== undefined && !dataset.services.includes(service))
    return bad("Unknown service")
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date)
  if (!valid(from) || !valid(to) || from > to || from < dataset.first || to > dataset.last)
    return bad("Use an ordered YYYY-MM-DD range within " + dataset.first + " to " + dataset.last)
  return Response.json(report(from, to, service))
}
