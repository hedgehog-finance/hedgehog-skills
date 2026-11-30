# Qlib research and strategy workflow

Discover `providerId: "qlib"` with the existing CLI. Read the operation's schema and enabled/available status; the old bridge may expose only research. Do not install Python packages, change plugin permissions or call arbitrary Qlib APIs through HTTP/WS. New operations use `quant-call quant_run_start --request-file <file>` except validate (`quant_execute`).

## Choose the path

- Data/features: quant_dataset_create → data-prepare → data-inspect → features, or use an existing Qlib directory. Preserve the returned context (providerUri/source/dataVersion/instruments). Alpha158/Alpha360 need the native required fields including vwap; don't fabricate missing columns. Gateway datasetId is not providerUri.
- PIT: pit-query with `P($$eps_q)` or the actual available field. Native financial data must preserve historical revisions and effective availability dates; late/after-close disclosures shift to the next usable trading day. Ordinary latest financial snapshots are not PIT. The same expressions can join price/volume features in train.
- Single model: train → evaluate → backtest. Train saves the fitted model and processors. Predict takes a successful modelRunId and future dates, without refitting. Online-update additionally references the previous result and strictly appends dates; reuse existing scheduling only when the user requests it.
- Robustness: rolling uses disjoint test windows, retrains per window and can expand the training interval. Search compares a fixed set of factor/model candidates on validation Rank IC, then opens test only for the winner. Ensemble requires identical source/version/universe/dates/horizon and exactly aligned finite scores. Experiments compares successful local runIds.
- Native strategy: use quant_strategy_generate with target=qlib (or save explicitly authored code); reuse existing strategy version and generation status. Backtest may use TopkDropout without code, code directly, or a saved strategyVersionId; never code and version together.

## Five connected pipelines

Continue inside the existing Work/Task. All steps below are finite quant_run_start calls with distinct stable idempotency keys. Persist returned run IDs; recovery reads those runs rather than resubmitting with new keys. Only create a schedule when the user asks for recurring execution.

### Existing data Skills → Qlib/PIT

Read the installed hedgehog-company-index-data and hedgehog-news-reports instructions and [ciwei snapshot contract](quant-ciwei-data.md). Fetch financial rows via their supported methods, retain ann_date/f_ann_date/end_date/report_type and selected numeric fields, and record the true retrieval observedAt. Preserve announcement IDs and original content as evidence. Never infer that a current financial value existed on an old announcement date. Current Data tables do not expose a full overwritten revision history.

1. Import raw daily/share bars via quant_dataset_create, with financial/announcement ciweiData batches. Existing sourceBars=ciwei-daily converts original stock_daily rows; provide explicit dailyCloses/calendar data. Qlib research does not require target=lean or guessed trading states.
2. Discover data-prepare. Supply datasetId, region, complete ascending open-day calendar, calendarSource. Provide exactly one supplemental input:
   - dailyFields: [{symbol,date,adjFactor,vwap?,fields?}], one per bar; fields can contain historical industry codes/market cap.
   - ciweiDaily: {daily:[{stock_code,trade_date,vol,amount}],adjFactors:[{stock_code,trade_date,adj_factor}]}. Use original API values: vol in 100-share lots, amount in thousands of currency. Adapter checks share volume against the snapshot and computes actual VWAP; no close-as-VWAP substitution.
3. Use returned context unchanged for features/train. Native fields are adjusted prices raw×factor and volume shares÷factor. PIT finance_indicator.roe becomes P($$finance_indicator_roe_q). Report-period values retain source units and cumulative/quarter semantics. Values become available on the first open date after the later publication/observation daily boundary. No automatic report PDF extraction.
4. For new observations provide previousDatasetRunId. A new version preserves the old calendar prefix and refuses conflicting historical bars/fields. Financial revisions append by actual availability; beyond-calendar events remain pending. Old versions remain readable. predict/online-update can use datasetRunId plus its dataVersion only for an immutable descendant with the same universe/source; changed universes require retraining.

Existing public API routes for application runtime: /v1/stock/adj-factor, /v1/index/weight (through /api/data on the ciwei Gateway). Do not call these directly as an Agent. Some installed company Skills do not expose them: use an already supported Skill version or an authorized project runtime implementation, or state the acquisition gap. Never copy credentials or fabricate factors/constituents. Respect all Skill response/window limits; a bounded query is not complete historical coverage.

### Factor runs → panel → training

factor-import accepts the Qlib context/start/end plus currency/priceAdjustment and inputs:[{runId,columns:[{name,path,categories?}],symbolMap?}]. Only completed TA-Lib indicators, vnpy factors, Backtrader indicator-panel and daily CZSC signals are accepted. Gateway resolves source results itself. source/currency/adjustment must match; names can merge disjoint securities only when provider/version/parameters agree. Paths are relative to row.indicators/factors/signals, e.g. ["rsi","real"], ["alpha001"], ["sma:20","sma"]. Inspect actual results instead of guessing names. CZSC string states need an explicit complete categories→number map; do not infer bullish/bearish signs from names. Missing values remain missing.

Use features:{kind:"panel",featureRunId,expressions?:[{name,expression}]} in train/search to combine imported features with native expressions/PIT. Limit 512 columns and 2,000,000 values. For later predictions pass a new featureRunId covering those dates with the same definition signature and matching provider context.

### Screening and preprocessing

Optional train/rolling/search preprocessing:
`{"winsorQuantile":0.01,"crossSection":"zscore","minCoverage":0.9,"maxCorrelation":0.95,"maxFeatures":32}`.
Optional neutralize:{industryField,sizeField} identifies feature columns holding dated industry codes and positive market capitalization; those columns are excluded from model features. No present-day industry backfill. The processor fits coverage/constant/correlation selection on train only, then reuses it during prediction. Winsorization, industry/log-size residualization, zscore/rank are daily cross-sectional operations. Missing exposures or insufficient cross-section fail. Fixed GRU/LSTM Alpha360 layouts do not accept column selection.

factor-process runs the same logic separately with explicit fitStart/fitEnd. A processed panel cannot enter training if fitEnd exceeds train end. Prefer inline preprocessing for rolling windows. Screening is not proof of predictive efficacy; use existing evaluate/ML4T and held-out evaluation.

### Risk → benchmark → index enhancement → backtest

risk-model consumes context,start,end,asOf,method:pca|fa,factors. Require end<asOf, 3–500 assets, 20+ complete daily returns and fewer factors than assets/observations. Covariance/variance are unannualized decimal daily-return units.

index-enhance can take riskRunId,asOf,expectedReturns,currentWeights,factorDeviation,riskAversion,turnoverLimit,benchmarkDeviation and benchmark:{source,indexCode,tradeDate,observedAt,total,rows,symbolMap?}. rows are original index_weight {index_code,con_code,trade_date,weight}; weight is percent. Collect all pages for exactly one effective date; total is the unfiltered API total for that date/index. Observed/effective time must precede asOf. Every constituent must exist in risk assets. Missing components or a total outside 100±0.01 reject; small rounding normalization is disclosed. Expected returns must be next-day decimal returns, not raw model scores; all vectors align to the returned assets order.

Use backtest with weightRunIds:[enhancementRunId,...],start,end,initialCash,benchmark,openCost,closeCost,minCost,limitThreshold,tradeUnit. Do not include signalRunId,topk,nDrop or code in this mode. It rebalances on the supplied asOf schedule and holds between dates; initial weights must already be known by start. Fees/lot rounding can make realized weights differ from targets.

### Research report

portfolio-report:{backtestRunId,periodsPerYear,riskFreeRate,riskRunId?}. The optional risk model must match the context and predate the backtest. Produces report.html with offline native charts, portfolio-diagnostics.json and daily-returns.csv. Compounded performance is separate from Qlib arithmetic charts; risk decomposition is expected statistical risk of final holdings under the frozen prior model, not realized return attribution. Reports include prediction validation/test summaries when available. The completed run provides reportArchiveArtifactId for the ZIP of HTML, CSV, and JSON up to 3 MiB compressed. Larger archives remain in the bridge run directory with a deliveryLimit notice. QuantStats accepts the portfolio report run ID to consume its daily net returns with the aligned benchmark. For downloads use the returned artifact ID. Keep the source/version and unverified market assumptions in the delivered conclusion.

Models: linear (Ridge), lightgbm, xgboost, catboost, gru, lstm. Neural models require Alpha360 and PyTorch; fixed CPU/32 hidden units/2 layers, up to 200 epochs. Do not silently switch an unavailable model. Structured candidates do not accept arbitrary Python model classes; the legacy research task remains a separate compatibility path.

## Time and results

Label horizon H means `Ref($close,-(H+1))/Ref($close,-1)-1`. Train labels must finish before valid begins, valid labels before test begins, and test labels need future coverage. Fit normalization only on train; predict reuses fitted processors. Feature Ref lags must be nonnegative historical constants. These checks do not establish data-provider PIT quality or absence of survivorship bias.

Backtest requires previous-session signals and explicit costs, tradeUnit, limitThreshold, benchmark and capital. Native rules do not promise complete T+1, price-limit boards, auctions or broker execution. Custom GatewayStrategy accepts signal and inherits Qlib BaseStrategy/WeightStrategyBase/TopkDropoutStrategy; use the previous step when reading signals. Static validation is not a sandbox or proof against leakage.

Qlib scores are not expected returns. Group forward returns exclude costs. Risk reports specify arithmetic cumulative excess-return semantics; recompute from daily simple returns before comparing with compounding tools. Native adjusted position units require factor conversion before treating them as broker shares. Index-enhance consumes same-frequency expected returns/risk data and produces target weights only; infeasibility or relaxed turnover constraints fail explicitly.

## Automatic factor/model R&D

At a parent Chat entry, `quant-call quant_qlib_research --request-file <file>` creates one hard Work with propose → search → report. The request contains idempotencyKey, description, candidateBudget (2–12), fixed training parameters matching train, and optional verified projectId. It uses the existing model service and always retains the supplied baseline. The return is workId, not a completed research result; use get-work-context/get-task-status to follow it and recover the numerical runId from the search Task.

Inside an existing project Work, do not call quant_qlib_research or quant_strategy_generate to create a nested Work. Have the owning Task propose bounded candidates, save the JSON, call Qlib search through this CLI, and report the runId/results to the parent. Keep all trials, including failed candidates. Do not select again using test performance or claim guaranteed profit.

This is one bounded automated candidate batch, not an installed RD-Agent service or an unlimited optimization loop. Reuse the same key/input after uncertain submission; inspect the existing Work/run before retrying. User pauses and failed numerical jobs must not cause hidden resubmission. Further adaptive research needs a fresh explicit validation design.

## Artifacts

Gateway stores its normal run report. Full predictions, models, portfolio and positions remain in the external bridge's private run folder, with hashes and local artifactFiles listed in the result. Those filenames are not Gateway artifactIds and must not be passed to quant_artifact_read. Use runId references for train/predict/search/ensemble/backtest chaining. Only completed local runs with intact files are accepted; do not bypass a damaged/missing reference with an arbitrary pickle path.

## Equity-market binding

Qlib context region is cn/us/hk and must match the selected top-level market or plugin default and every referenced dataset/run. HK uses native US initialization internally but retains HKD, Asia/Hong_Kong and the actual HK provider/calendar. data-prepare validates currency/timezone; ciweiDaily remains CN-only, use dailyFields for HK/US. Backtests report effectiveExchange: CN uses limitThreshold, US/HK do not; all use explicit uniform tradeUnit/fees. This is a portfolio approximation, not complete per-security trading/settlement rules. Inspect marketContext limitations and preserve them in delivered research; do not call approximation exchange-native coverage. Update/reconnect an older external bridge when the market protocol is unavailable.
