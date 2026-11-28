# Local analytics adapters

Discover the installed, enabled and environment-available operation with `quant-discover` first. Use `quant-call quant_run_start --request-file <file>` with the discovered schema, an explicit providerId and a stable idempotencyKey. Read `quant_run_get` and use `quant_run_reconcile` after uncertain delivery; never submit a replacement automatically. The user manages installation, connection settings and module defaults. Multi-step acquisition/research belongs to existing Work/Task.

| providerId | operation | module | Inputs beyond source |
|---|---|---|---|
| skfolio | optimize | portfolio | currency, dates, assets, returns matrix, periodsPerYear, method, maxWeight |
| quantstats | analyze | portfolio | currency, dates, returns, periodsPerYear, riskFreeRate; optional aligned benchmark |
| ml4t-diagnostic | analyze-signal | research | currency, priceAdjustment, observations, periods, quantiles |
| statsforecast | forecast | forecast | series, model, seasonLength, horizon, levels |
| arch | volatility | risk-management | currency, dates, returns, periodsPerYear, horizon, distribution |
| skfolio | risk-budget | portfolio | currency, dates, assets, returns matrix, periodsPerYear, riskBudget, maxWeight |
| quantstats | rolling-performance | portfolio | currency, dates, returns, periodsPerYear, riskFreeRate, window |
| ml4t-diagnostic | deflated-sharpe | validation | currency, dates, strategies, periodsPerYear, confidenceLevel |
| statsforecast | cross-validate | forecast | series, model, seasonLength, horizon, windows, stepSize |
| arch | stationarity | research | currency, dates, values, valueUnit, trend |
| backtrader | indicators | technical-analysis | currency, symbol, dates, closes, period, priceAdjustment |
| quantlib | bond-analytics | financial-calculation | currency, issueDate, settlementDate, maturityDate, faceAmount, couponRate, yieldRate, frequency, dayCount |

Return inputs are **daily simple decimal returns**, not prices, percentages or log returns. `0.01` means 1%. This adapter supports strictly `-1 < return < 1`. Dates are strictly increasing, unique `YYYY-MM-DD`; arrays must align exactly. Specify reporting currency and annualization convention (1–366 daily observations per year); do not guess FX conversion, adjustment or missing returns. Source must describe the actual data provenance. Undefined statistics are null, never zero risk. Reports include package version and calculation conventions.

For skfolio use `method: minimum-variance | hierarchical-risk-parity`, 20–5,000 dates and 2–100 assets, at most 100,000 return cells. `returns[dateIndex][assetIndex]` follows the supplied asset order. Weights are long-only, sum to one and obey maxWeight. The output is fitted sample weights and risk, not an executed rebalance or out-of-sample return. Do not silently apply it to the portfolio ledger.

For QuantStats supply riskFreeRate as an annual decimal in 0–1. The optional benchmark uses exactly the same dates. It returns annualized return/volatility, Sharpe, Sortino, drawdowns including the initial loss, and benchmark-relative metrics. `nonzeroPeriodWinRate` is the fraction of positive nonzero observation periods, not trade win rate. A short example demonstrates the request format, not statistical sufficiency:

```json
{
  "providerId": "quantstats",
  "operation": "analyze",
  "idempotencyKey": "portfolio-review-unique-intent",
  "input": {
    "source": "user-provided daily portfolio return snapshot",
    "currency": "USD",
    "dates": ["2024-01-02", "2024-01-03", "2024-01-04"],
    "returns": [0.01, -0.02, 0.005],
    "periodsPerYear": 252,
    "riskFreeRate": 0.02
  }
}
```

For ML4T Diagnostic supply `observations: [{date, asset, factor, price}]`, `priceAdjustment: raw | split-dividend-adjusted`, `periods: [1,5]` and `quantiles: 5`. Require a complete daily panel with 5–100 assets and at least quantiles assets, no duplicate date/asset pairs, no more than 20,000 rows, and at least max(periods)+20 dates. The factor must already be known at that date's price observation. Forward returns are ex-post labels for diagnostics, not known signals. Rank IC, quantile spread, turnover and significance do not establish absence of leakage, survivorship bias or multiple-testing effects. Raw prices may be distorted by corporate actions; costs are excluded.

For StatsForecast supply `series: [{id, values}]`, `model: auto-arima | auto-ets | seasonal-naive`, seasonLength (1–365), horizon (1–256), and 1–3 distinct interval levels such as `[80,95]`. Each series has at least max(20,2×seasonLength) and at most 5,000 regularly spaced observations; at most 16 series. Returned steps are future observations, not calendar dates. Use the user's actual calendar for a date mapping; retain the input units. Models run locally without cloud credentials or weight downloads.

For arch supply at least 100 non-constant daily returns, horizon (1–252), and `distribution: normal | t`. The adapted model is constant-mean GARCH(1,1). Internal percentage scaling is removed in the output: variance is in squared decimal return units and volatility in decimal units. Annualized per-step volatility scales by sqrt(periodsPerYear); it is not a full-year aggregate-risk forecast. Failed convergence is a failed task. Do not describe the result as a price forecast.

Additional operations are independent opt-ins. Catalogue upgrades do not grant permission, and an old bridge can continue to expose only old operations. Always specify operation if the chosen module contains multiple operations. Use existing run/artifact readers for persisted reports; do not apply analytical weights to the portfolio ledger automatically.

- `risk-budget`: omit method; use positive riskBudget shares aligned with assets, summing to 1. Native variance risk budgeting uses CLARABEL. Compare targetRiskBudget with varianceRiskShares and maxRiskBudgetDeviation; a binding weight cap can prevent the target allocation. All estimates are in-sample.
- `rolling-performance`: window is 2–1000 and cannot exceed the sample. Annual riskFreeRate is converted to a per-period rate before calculating excess-return Sharpe. Preserve warmup nulls; the calculation uses trailing observations only.
- `deflated-sharpe`: strategies is `[{id,returns}]`, 2–50 candidates, each 100–5000 aligned dates, at most 100,000 return cells. Returns must be daily simple **excess** returns with consistent costs. Include every tried candidate, not just winners. confidenceLevel is strictly between 0.5 and 1. Raw-count DSR adjusts the best Sharpe candidate for selection; no effective-trial estimator is applied. Its probability is a test statistic, not a probability of future profit.
- `cross-validate`: omit levels. windows is 1–20, stepSize 1–256; initial training needs at least max(20,2×seasonLength) observations after holding out horizon+(windows−1)×stepSize. Expanding windows refit at each cutoff. At most 20,000 forecast cases; cutoffObservation and observation are one-based. MAE/RMSE count overlapping cases separately. Do not select a model on these results and describe the same results as untouched holdout evidence.
- `stationarity`: supply 50–5000 regularly spaced, non-constant values, explicit valueUnit and `trend: constant | constant-trend`. ADF tests the unit-root null (AIC lags, maximum 24); KPSS tests stationarity around the selected deterministic component. Read both nullHypothesis fields. No automatic differencing, no claim of profitable mean reversion.
- Backtrader `indicators`: positive daily closes for one symbol, period 2–250, at least period+1 dates, explicit raw or split-dividend-adjusted prices. Native SMA/EMA/RSI_Safe/Bollinger bands retain warmup nulls. RSI is 0–100; other values use price units. This does not run a trading strategy.
- QuantLib `bond-analytics`: plain fixed-rate bond, issueDate≤settlementDate<maturityDate, term at most 100 years. Annual/semiannual/quarterly coupons; actual-365-fixed or 30-360-bond-basis day count. Coupon and yield are annual decimals. Calendar is unadjusted, schedule generated backward; no call feature, ex-coupon period or settlement-day cashflows. cleanPrice/dirtyPrice/accruedInterest are per 100 nominal, settlementValue/cashflows/DV01 scale to faceAmount. DV01 is positive first-order loss for a +1bp yield change. Do not assume these conventions match every exchange-listed bond.

## Performance from a completed backtest

When the discovered QuantStats input schema supports `sourceRunId`, use `quant-call quant_run_start --request-file <file>` with:

```json
{"providerId":"quantstats","operation":"analyze","idempotencyKey":"unique-backtest-review","input":{"sourceRunId":"actual-completed-run-id","periodsPerYear":252,"riskFreeRate":0}}
```

For `rolling-performance`, also supply window. This reads a completed LEAN/Backtrader daily `backtest`, not a simulation session, execution account, Qlib/vn.py report or optimization parent. It assumes fixed initial capital without external deposits/withdrawals. The Gateway freezes returns from actual asset events, includes first-day performance relative to initial capital, and verifies exchange dates against the immutable snapshot. Missing/duplicate days, invalid equity, unsupported daily returns outside (-1,1), or changed provenance fail rather than being filled or resampled.

Do not mix sourceRunId with currency, dates, returns or benchmark. For a benchmark comparison use the existing explicitly aligned return input. The `quant-run:` source namespace is reserved for verified ledger provenance; do not fabricate it. Reuse the original request/key after uncertain delivery, read the completed run and artifact, and preserve poor results. Older Gateways without this schema require explicit verified returns; never bypass schema checks or pass cash balances as portfolio equity. This workflow neither enables execution nor implements account valuation or Brinson attribution.

## Versioned factor evaluation

For analyze-signal, optional evaluation contains factorName, factorVersion, definition, validationEnd, selectionPeriod (one of periods), direction (positive/negative), knownAtObservation:true and optional candidates (at most 7). Each candidate has id, version, definition and values aligned exactly with every input observation. The original factor is baseline; no duplicate IDs or baseline override. Supply only contemporaneously known features, never forward labels.

Each disjoint partition requires max(periods)+20 dates in the same complete universe. Candidate selection uses signed validation Rank IC only; only the selected candidate opens test. Prices/forward labels never cross the cut. All validation candidates, selected formula/version and the single test diagnosis are saved; poor test outcomes remain poor, no reselection. Report raw metrics, turnover, quantile returns and limitations; costs/industry-size neutralization are not implemented. Old calls without evaluation remain ex-post single-factor diagnostics. An outdated bridge that ignores evaluation fails verification; update the configured bridge, never silently drop the field. Changed definitions need a new experiment key and a fresh research decision about held-out evidence.

In project Work, the final result Task reports actual completed run IDs via the quant result contract in quant-workflow.md. The same acceptance path saves evidence and registers it in the existing project canvas; no new scheduler or report database.
