# Pulse — service operations

Start with the alert on the latest reported day. Investigate opens the service baseline, estimated excess errors and suggested checks. Select a metric to change the trend chart. The service filter affects the whole dashboard, while search narrows the table.

## Run locally

With Node.js 22.12 or newer and npm, run `npm ci && npm run dev` from the repository root in a shell supporting &&. Open http://localhost:3000. No credentials or database are needed.

Run `npm test` for the data and API tests, `npm run typecheck` for TypeScript and `npm run build` for the production build.

## Data and decisions

GET `/api/usage?service=search&from=2026-10-24&to=2026-10-30` accepts optional service and inclusive dates. The API defaults to all dates. The page opens on the last seven days of the supplied October 2026 snapshot.

- The 241 input rows yield 239 accepted service days. Remove an exact duplicate and exclude the conflicting Payments-API row on October 19. Keep the canonical payments-api entry. Leave the missing web-gateway day unknown.
- Two missing p95 values and a negative cost that might represent a credit are excluded only from their respective metrics. Known cost may differ from the bill.
- Error rate divides total errors by total requests. Worst daily p95 is the highest reported daily percentile. An overall percentile would require more detailed data.
- Comparisons use prior history even outside the filter. Weekly changes require complete comparable periods. Estimated excess errors compare observed failures with expected failures at the previous seven days’ weighted rate.
- Investigate when error rate rises at least 50% and 0.25 percentage points over baseline, or latency rises at least 50% and 100 ms above the previous seven daily p95 values’ median. Three consecutive daily p95 increases totaling at least 20% and 100 ms also trigger review. These are triage rules, not service guarantees.

Source: [assignment dataset](https://hiring.id8devhub.com/datasets/service-usage.json).
