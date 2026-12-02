# Verification and limits

## Main checks

```sh
npm ci
npm run format:check
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run test:browser:v2
npm run benchmark
npm run audit:requirements
```

The browser checks start and stop their own local server. They cover the main city workflows at five screen widths. The v2 check covers the three cases in the Benchmarks menu, raw JSON import, an automatic road closure, live replanning, exact control-case metrics, full-mission benchmark export, reset and invalid input. To add the full ZIP case picker and a 52-station browser case, set `RELAY_V2_ARCHIVE` to the shared ZIP path when running `npm run test:browser:v2`.

## Shared v2 checks

```sh
npm run benchmark:v2 -- /path/to/benchmarks_v2.zip
npm run benchmark:v2:evaluate -- reports/benchmark-v2
```

Replace the example ZIP path. The batch runner uses three searches of 650 iterations and seed 14, as in the app. Four workers process cases in parallel. The manifest checksums are checked before planning. Scripts inside the archive are never executed.

On 3 December 2026, all 1,000 cases had complete valid routes within their deadlines. This includes all 330 hard cases with 52 stations. The supplied evaluator independently replayed every explicit path and agreed with Relay's distance, finish time and vehicle-time values. The two result files are `results.csv` and `evaluation.csv` in the report folder. Small saved results are also in `docs/benchmarks/`.

Playback stops at each scheduled closure and replans from the real state. A road is not closed early because it appears in a future event. The exported solution records roads and stops across all replans. Static evaluator replay confirms legality; the separate browser test demonstrates the live response.

## Other test sets

All 18 runs in the six built-in city benchmarks finish on time. The wider built-in check covers 864 combinations. All complete the redistribution; 852 meet the deadline and 12 are late. Those synthetic city cases use different roads and handling times from v2. They are not failures in the 1,000-case shared v2 result.

The 60 incident missions and 75,600 independent path comparisons also pass. Historical portable v1 results remain separate: 1,000 valid, 386 complete and 614 partial. V1 uses different rules and does not test the current graph task.

## Limits

- The fleet search is a heuristic. It does not prove a global minimum.
- Traffic uses fixed weights within a selected period, not a live feed.
- Maps and demand are synthetic.
- Automated browser checks use Chromium.
- A full pass of the published inputs does not guarantee a pass for every new input.

The original five-part import manifest is historical. Later updates are normal source changes and need not match its old hashes.
