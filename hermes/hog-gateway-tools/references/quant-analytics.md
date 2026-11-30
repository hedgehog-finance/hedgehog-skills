# Local analytics adapters

Discover the installed, enabled and environment-available operation with `quant-discover` first. Use `quant-call quant_run_start --request-file <file>` with the discovered schema, an explicit providerId and a stable idempotencyKey. Read `quant_run_get` and use `quant_run_reconcile` after uncertain delivery; never submit a replacement automatically. The user manages installation, connection settings and module defaults. Multi-step acquisition/research belongs to existing Work/Task.

| providerId | operation | module | Inputs beyond source |
|---|---|---|---|
| skfolio | optimize | portfolio | currency, dates, assets, returns matrix, periodsPerYear, method, maxWeight |
| quantstats | analyze | portfolio | currency, dates, returns, periodsPerYear, riskFreeRate; optional aligned benchmark |
| ml4t-diagnostic | analyze-signal | research | currency, priceAdjustment, observations, periods, quantiles |
| statsforecast | forecast | forecast | series, model, seasonLength, horizon, levels |
| serieslab | volatility | risk-management | currency, dates, returns, periodsPerYear, horizon, distribution |
| skfolio | risk-budget | portfolio | currency, dates, assets, returns matrix, periodsPerYear, riskBudget, maxWeight |
| quantstats | monte-carlo | risk-management | sourceRunId or source, currency, dates, returns. Optional simulations, seed, drawdownThreshold |
| quantstats | rolling-performance | portfolio | currency, dates, returns, periodsPerYear, riskFreeRate, window |
| ml4t-diagnostic | deflated-sharpe | validation | currency, dates, strategies, periodsPerYear, confidenceLevel |
| ml4t-diagnostic | walk-forward-validation | validation | same candidate panel, folds, validationDays, labelHorizon |
| ml4t-diagnostic | backtest-overfitting | validation | same candidate panel, blocks (4, 6, 8 or 10) |
| statsforecast | cross-validate | forecast | series, model, seasonLength, horizon, windows, stepSize |
| serieslab | stationarity | research | currency, dates, values, valueUnit, trend |
| backtrader | indicators | technical-analysis | currency, symbol, dates, closes, period, priceAdjustment |
| quantlib | bond-analytics | financial-calculation | currency, issueDate, settlementDate, maturityDate, faceAmount, couponRate, yieldRate, frequency, dayCount |

For candidate diagnostics, when discovery advertises `sourceRunIds`, pass all completed, aligned daily backtest run IDs, `periodsPerYear`, an explicit annual `riskFreeRate` and the operation parameters. The adapter derives the daily excess returns. For raw panels, supply all candidates and already-adjusted daily excess returns. Read the recorded sample boundaries with the result.

Return inputs are **daily simple decimal returns**, not prices, percentages or log returns. `0.01` means 1%. This adapter supports strictly `-1 < return < 1`. Dates are strictly increasing, unique `YYYY-MM-DD`; arrays must align exactly. Specify reporting currency and annualization convention (1–366 daily observations per year); do not guess FX conversion, adjustment or missing returns. Source must describe the actual data provenance. Undefined statistics are null, never zero risk. Reports include package version and calculation conventions.

For skfolio use `method: minimum-variance | minimum-cvar | hierarchical-risk-parity`, 20–5,000 dates and 2–100 assets, at most 100,000 return cells. `returns[dateIndex][assetIndex]` follows the supplied asset order. Weights are long-only, sum to one and obey maxWeight. With optional holdout (2–1000 trailing dates), leave at least 20 training dates. Read outOfSample for the fixed fitted allocation and same-date equal-weight benchmark. Both assume daily restoration of target weights before costs. Do not silently apply it to the portfolio ledger.

For QuantStats `analyze` and `rolling-performance` supply riskFreeRate as an annual decimal in 0–1. The optional benchmark uses exactly the same dates. It returns annualized return/volatility, Sharpe, Sortino, drawdowns including the initial loss, and benchmark-relative metrics. `nonzeroPeriodWinRate` is the fraction of positive nonzero observation periods, not trade win rate. A short example demonstrates the request format, not statistical sufficiency:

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

For StatsForecast supply `series: [{id, values}]`, `model: auto-arima | auto-ets | auto-theta | seasonal-naive`, seasonLength (1–365), horizon (1–256), and 1–3 distinct interval levels such as `[80,95]`. Each series has at least max(20,2×seasonLength) and at most 5,000 regularly spaced observations; at most 16 series. Returned steps are future observations, not calendar dates. Use the user's actual calendar for a date mapping; retain the input units. Models run locally without cloud credentials or weight downloads.

For `volatility`, discover the model choices and default from the connected provider. A comparison uses only jointly scored held-out dates; report each model’s failed fits alongside its losses. Use the project’s versioned adjusted daily sample when supplied. Distinguish per-step conditional volatility from cumulative risk.

New connections select implemented operations by default; later user selections are retained. Discovery and the native handshake determine current availability. Always specify operation if the chosen module contains multiple operations. Use existing run/artifact readers for persisted reports; do not apply analytical weights to the portfolio ledger automatically.

- `risk-budget`: omit method; use positive riskBudget shares aligned with assets, summing to 1. Native variance risk budgeting uses CLARABEL. Compare targetRiskBudget with varianceRiskShares and maxRiskBudgetDeviation; a binding weight cap can prevent the target allocation. The same optional holdout is available for risk budgets.
- `monte-carlo`: use completed daily ledger or skfolio holdout via sourceRunId, or explicit sourced daily returns. Use a positive drawdown loss threshold (default 0.20), 100–2000 permutations (default 500) and an integer seed (default 42). Drawdowns include initial wealth. Read drawdownBreachFrequency and maxDrawdownLoss.p95 as conditional on the historical sample. All permutations have the same terminal compounded return. This operation takes no annualization or risk-free input.
- `rolling-performance`: window is 2–1000 and cannot exceed the sample. Annual riskFreeRate is converted to a per-period rate before calculating excess-return Sharpe. Preserve warmup nulls; the calculation uses trailing observations only.
- `deflated-sharpe`: strategies is `[{id,returns}]`, 2–50 candidates, each 100–5000 aligned dates, at most 100,000 return cells. Returns must be daily simple **excess** returns with consistent costs. Include every tried candidate, not just winners. confidenceLevel is strictly between 0.5 and 1. Raw-count DSR adjusts the best Sharpe candidate for selection; no effective-trial estimator is applied. Its probability is a test statistic, not a probability of future profit.
- `cross-validate`: omit levels. Pass one model or 2–4 distinct model IDs to compare on the same cutoffs. Compare MAE/RMSE within each series, then use one model for the forecast. windows is 1–20, stepSize 1–256; initial training needs at least max(20,2×seasonLength) observations after holding out horizon+(windows−1)×stepSize. Expanding windows refit at each cutoff. At most 20,000 forecast cases; cutoffObservation and observation are one-based. MAE/RMSE count overlapping cases separately. Do not select a model on these results and describe the same results as untouched holdout evidence.
- `stationarity`: supply 50–5000 regularly spaced, non-constant values, explicit valueUnit and `trend: constant | constant-trend`. ADF tests the unit-root null (AIC lags, maximum 24); KPSS tests stationarity around the selected deterministic component. Read both nullHypothesis fields. No automatic differencing, no claim of profitable mean reversion.
- Backtrader `indicators`: positive daily closes for one symbol, period 2–250, at least period+1 dates, explicit raw or split-dividend-adjusted prices. Native SMA/EMA/RSI_Safe/Bollinger bands retain warmup nulls. RSI is 0–100; other values use price units. This does not run a trading strategy.
- QuantLib `bond-analytics`: plain fixed-rate bond, issueDate≤settlementDate<maturityDate, term at most 100 years. Annual/semiannual/quarterly coupons; actual-365-fixed or 30-360-bond-basis day count. Supply either yieldRate (annual decimal) or cleanPrice per 100 nominal to solve for yield. For option-price supply either volatility or marketPrice to obtain the implied volatility and Greeks. Calendar is unadjusted, schedule generated backward; no call feature, ex-coupon period or settlement-day cashflows. cleanPrice/dirtyPrice/accruedInterest are per 100 nominal, settlementValue/cashflows/DV01 scale to faceAmount. DV01 is positive first-order loss for a +1bp yield change. Do not assume these conventions match every exchange-listed bond.

For a vn.py daily equity CTA, dataRunId can reference a completed data-prepare on the same connection and project. Use raw daily bars in shares and reserve any requested daily warmup before the backtest start.

## Performance from a completed research run

When the discovered QuantStats input schema supports `sourceRunId`, use `quant-call quant_run_start --request-file <file>` with:

```json
{"providerId":"quantstats","operation":"analyze","idempotencyKey":"unique-backtest-review","input":{"sourceRunId":"actual-completed-run-id","periodsPerYear":252,"riskFreeRate":0}}
```

For `rolling-performance`, also supply window. For ledger inputs this reads a completed LEAN/Backtrader daily `backtest`, not a simulation session, execution account or LEAN/Backtrader optimization parent. It assumes fixed initial capital without external deposits/withdrawals. The Gateway freezes returns from actual asset events, includes first-day performance relative to initial capital, and verifies exchange dates against the immutable snapshot. Missing/duplicate days, invalid equity, unsupported daily returns outside (-1,1), or changed provenance fail rather than being filled or resampled.

Do not mix sourceRunId with currency, dates, returns or benchmark. A completed skfolio optimization or risk-budget run with holdout supplies the dates and portfolio returns directly. A completed Qlib portfolio report supplies daily net returns and its aligned benchmark. A prepared vn.py daily CTA backtest or CTA parameter study supplies after-cost simple returns (validation period for the study). For a LEAN/Backtrader parameter search, use validation.runId. For annualized performance metrics match its periodsPerYear. The analyze report includes its equal-weight benchmark. Supply explicit returns for a custom benchmark. The `quant-run:` source namespace is reserved for verified run provenance; do not fabricate it. Reuse the original request/key after uncertain delivery, read the completed run and artifact, and preserve poor results. Older Gateways without this schema require explicit verified returns; never bypass schema checks or pass cash balances as portfolio equity. This workflow neither enables execution nor implements account valuation or Brinson attribution.

## Research outputs from the same operation

Use the completed run to retrieve deliverables. QuantStats `analyze` returns metrics, `reportArtifactId` (Markdown) and `chartArtifactId` (cumulative return PNG) on a current bridge. Read actual IDs through `quant_artifact_read`. In a project Work, include the completed run ID in the result task so its report and chart are saved together.

Backtrader `optimize` compares 2–16 declared parameter sets on a training snapshot and evaluates its winner on a separate later snapshot. vn.py `cta-optimize` uses a prepared daily dataRunId, trainingEnd, validationStart, and 2–8 candidates. CZSC `signal-study` aligns close-time signals to next-open forward returns and an unconditional baseline. SeriesLab `block-bootstrap` estimates percentile intervals for the mean and sample standard deviation on a regularly observed series. QuantLib `bond-analytics` accepts dated continuous ACT/365 zero rates and parallel shocks in basis points. Discover each operation for exact inputs and current availability; keep sample and pricing assumptions with the output.

## Versioned factor evaluation

For analyze-signal, optional evaluation contains factorName, factorVersion, definition, validationEnd, selectionPeriod (one of periods), direction (positive/negative), knownAtObservation:true and optional candidates (at most 7). Each candidate has id, version, definition and values aligned exactly with every input observation. The original factor is baseline; no duplicate IDs or baseline override. Supply only contemporaneously known features, never forward labels.

Each disjoint partition requires max(periods)+20 dates in the same complete universe. Candidate selection uses signed validation Rank IC only; only the selected candidate opens test. Prices/forward labels never cross the cut. All validation candidates, selected formula/version and the single test diagnosis are saved; poor test outcomes remain poor, no reselection. Report raw metrics, turnover, quantile returns and limitations; costs/industry-size neutralization are not implemented. Old calls without evaluation remain ex-post single-factor diagnostics. An outdated bridge that ignores evaluation fails verification; update the configured bridge, never silently drop the field. Changed definitions need a new experiment key and a fresh research decision about held-out evidence.

In project Work, the final result Task reports actual completed run IDs via the quant result contract in quant-workflow.md. The same acceptance path saves evidence and registers it in the existing project canvas; no new scheduler or report database.


## SeriesLab general sequence operations

The default-installed plugin is `SeriesLab`, providerId `serieslab` only; there is no `arch` provider alias. The underlying Python package remains `arch`. Gateway discovers an installed environment before installing an isolated one in the background. Respect user disconnection and operation selections; discover availability rather than assuming installation succeeded.

Use `research` with an explicit operation: `series-describe` (≥2 observations, optional bins), `series-correlation` (2–16 series, ≥3 points, method pearson/spearman), `series-dependence` (≥20, lags<half sample, optional modelDf<lags), `unit-root-pp` (≥50, trend, optional lags), `variance-ratio` (≥50, level/log-level inputKind, horizon), or `cointegration` (exactly two ≥50-point I(1) series, trend, inputKind, integrationOrder:1, optional maxLag).

These six operations require source, unique increasing YYYY-MM-DD dates and frequency (daily/weekly/monthly/quarterly/yearly/observation), up to 5000 finite values within ±1e100. Single-series inputs use values/valueUnit; multi-series use series:[{id,valueUnit,values}] aligned exactly to the shared dates. No currency or returnUnit is required for these general operations. No implicit fill, drop, transformation, adjustment or annualization occurs. Lag/test operations additionally require equallySpaced:true as a caller declaration; the tool does not certify calendar regularity. Read the discovered schema for complete parameter limits.

Keep null statistics, hypotheses, significance, native versions and limitations in evidence. Correlation is not causation; non-rejection is not proof of randomness or stationarity. Ljung–Box reports raw and Holm-adjusted p-values, with null when degrees of freedom are insufficient. Cointegration requires prior I(1) checks, returns the directed fit and residuals, and does not perform OU fitting or pair selection. Use level/log-level inputs for variance-ratio and cointegration, not returns. Do not turn in-sample diagnostics into trading signals or claims of out-of-sample validity.

## 洞察分析（普通对话）

在当前对话分析行情或收益，以描述与分布、收益表现、风险与波动、时间结构、相关性分析、预测与验证为可选标签。单个标的也可以对照行业或市场指数。

- **单项取证**由助手按当前问题直接决定。例如要核对“这段时间是否跑赢指数”，先复用口径相同的已核验数据或计算结果，在回答的相应判断旁给出区间、累计收益差和来源。
- **专项研究**先说明问题、样本与基准、拟用方法和交付用途。让用户接受、调整或跳过。已在本对话明确接受同一方案时直接执行。用户明确授权本轮代为决定该范围时，说明自动确认的方案和理由。处于方案讨论或待确认阶段时，只讨论方案。确认及执行遵循当前对话或 task_driver 的控制协议。单项转为专项也先确认。较长、多步骤的专项复用现有 Work/Task，回到原对话交付章节或关键依据。

取数先遵循可用数据源和适配器的开关、优先级与授权范围，核验用户提供的样本或通过已安装的数据 Skill 获取行情。仅在仍缺数据并允许联网时，用可追溯的网络发布方补足。核对交易日期、复权、价格或收益单位及双方重叠区间，保留出处。普通对话无需项目 ID。项目资料只在用户已授权且有对应访问能力时引用。

计算先用本 Skill 的 `quant-discover`，按发现的执行方式、`providerId`、`operation` 和输入合同使用 `quant-call`。例如同一期的日简单收益可交给 QuantStats 的 `analyze` 计算绩效，双指数的同期收益可交给 SeriesLab 的 `series-correlation`。独立计算使用通用插件操作，`projectSeries` 仅供绑定项目研究的 Work 使用。插件缺少适用操作时可在会话原生工作区执行 Python，保留输入、方法和实际结果。披露样本值、年化期数和预测验证口径，区分区间超额收益与回归 Alpha。

结果回到原对话。单项结论可用一句话或一张图。专项在报告章节或关键依据处给出方法、结果和局限。需要可视展示时复用现有 `session-canvas` 格式，按本次有指标或图表的标签提供卡片入口，链接对应结果。需要文件时遵循当前会话的文件交付协议。

## Project series analysis

For market-series evidence in a project, read the installed project-research reference `references/series-analysis.md`. The research LLM can use a single finding directly. Before developing a focused analysis for a major chapter or key claim, the originating research conversation proposes its scope and records the user's acceptance or the decision under the current round's automatic-progression authorization.

Use existing evidence when it answers the question. For new calculations, follow project data-source and adapter rules, then use authorized web acquisition to fill remaining gaps. In the current research round or SOP stage, submit `quant_run_start.projectSeries` using the contract from `quant_discover`. Select the needed tags from distribution, performance, risk, time, correlation and forecast. Supply a benchmark for correlation or relative performance, including an industry or market index for a single asset. Forecast types are volatility, statistical and machine-learning.

Use enabled plugin operations first and Python for missing calculations on the frozen sample. Return the primary run ID and cite the verified evidencePath where the result is used. Label sample and annualized values and disclose periods per year. Distinguish the benchmark return difference from the estimated daily regression alpha.
