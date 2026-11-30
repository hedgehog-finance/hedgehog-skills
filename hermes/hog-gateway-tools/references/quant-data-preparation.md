# Global market preparation and plugin execution

## Project-scoped historical readiness

Use `quant-discover` for `dataContracts.demand` and `historicalBatch`. Send each request with `quant-call <capability> --request-file <file>`.

1. Use `quant_data_sources` to find an enabled source and `quant_data_demands` with `projectId` to find an existing demand. The built-in `hedgehog` source reads A-share daily bars from ciwei-ai. A plugin source requires its existing connected, enabled market reader.
2. For a new demand, send `quant_data_prepare` with a `demand` object containing the project, source, symbols, historical date window, frequency, purpose, requested adjustment and followLatest flag. Only file sources accept an uploaded `batch`. The limit is 10 symbols and 4,000 daily bars.
3. Use `quant_data_check` with the returned demand `id` before consuming a saved result. Inspect `ready`, `issues`, `sourceAdjustment` and `adjustment`. The Hedgehog adapter verifies raw OHLC against `stock_daily`. For raw input, forward adjustment uses each symbol’s last factor in the window and backward adjustment uses its first. Matching pre-adjusted research prices retain their source basis. Unknown or conflicting semantics block conversion. Readiness for research and readiness for execution have different requirements.
4. Read ready project bars with `quant_data_read` and `{"id":"<demand-id>","limit":100}`. Prices already use the demand's `adjustment`; volume is in shares. If `nextOffset` is non-null, send it as `offset` with the same `revision`. Restart at the first page after a revision conflict. Use a native library only when the downstream operation requires its format.
5. `quant_data_refresh` takes `id`. For scheduled API/plugin updates, `quant_data_pause` takes `id` and `paused`. Refreshing a paused demand preserves the pause. Files require a fresh upload.

Project reads require `quant:read` and `project:read`. Prepare, refresh and pause require `quant:execute` and `project:write`. For an uncertain adoption, check the project's demands and revisions before repeating it.

## Import a separate dataset

Use the existing `quant-discover` / `quant-call` CLI. `quant_discover.dataContracts.datasetImport` and `.sessionFeed` contain the complete schemas, including three-market cash-equity rules. No new client, endpoint, credential handling or direct data-source request is needed. When importing supplied rows, acquire any missing source rows through the appropriate data Skill.

## Import or preview

Call `quant_dataset_create` with the existing metadata (name/source/market/currency/frequency/timezone/adjustment/volumeUnit/asOf), and exactly one of:

- `bars`: already canonical OHLCV, in strictly increasing order per symbol; preserve the declared units.
- `sourceBars`: raw rows plus a fixed format or explicit field mapping. The Gateway sorts rows, parses finite numeric strings, converts declared lot volume to shares, aligns timestamps, and optionally joins daily trading states. Missing facts are not silently inferred; explicit CN daily derivation below records its assumptions.

Set `target:"lean"` for market-specific validation before any write. Add `validateOnly:true` for a bounded preview and validation report without storing a dataset/artifact. Remove `validateOnly` to import; use the actual returned `id` in `quant_run_start`. Never use a preview as a dataset ID. Default import without target remains generic; it does not certify LEAN compatibility.

The returned `validation` includes counts, per-symbol bar counts, coverage, transformation counts, source SHA-256 and warnings. `quant_dataset_get` returns the saved validation summary. For CN/HK daily data, coverage reports missing trading dates inside the observed interval using the supplied rules. It never fills gaps or treats them as proof of suspension. Successful import is not successful computation; run-specific warmup/selection and native calendar checks still apply.

### Reuse saved quantitative settings

Discover the selected plugin and inspect `effectiveMarketProfiles[market]`. Global rules are returned as `marketConfiguration:{revision,profiles}` and can be selected with `settingsScope:"global"` and the exact global version. For plugin effective rules, prefer `quant_dataset_create` with `settingsPluginId` and the exact saved `settingsVersion`; keep dataset adjustment/volumeUnit truthful and matching the profile. A version change requires refreshing and previewing again. The server resolves rules, duplicate handling, source volume conversion, optional CN derivation and recorded halt intervals, then freezes the complete profile in the immutable dataset. Do not silently overwrite explicit source conversion or edit an existing snapshot. `marketProfile` can alternatively carry an explicit full policy; do not combine both selectors.

Profiles are managed in the settings form. Global writes use the existing `quant_plugin_configure` branch `{globalMarkets,expectedRevision}`. Plugin writes preserve endpoint/enabledOperations and carry `marketProfilesRevision` plus `globalMarketRevision`; `config.marketOverrides[market]` stores sparse `changes` (object paths with value or removal, arrays replaced whole) and optional `operationDefaults`. Legacy `config.marketProfiles` remains a full independent override until explicitly migrated. Global writes do not disconnect plugins; plugin connection writes retain active-run protection and require reconnect. Configuration writes are user-only; agents should direct users to the settings form, not bypass access rules.

Operation defaults are validated against actual scalar operation inputs and merged before execution; explicit task input wins. References to datasets, strategies, code and prior runs are excluded. Resolved input and marketConfiguration are frozen in each run; idempotent retries retain originals. `extensions` is typed metadata, not executable policy. Global policy storage is engine-neutral; unsupported settlement, shorting, margin, extended hours or corporate-action execution is rejected by current cash adapters. Generic research data import is not certification of execution compatibility.

Global rules are projected into supported plugin input fields before schema validation. Priority: explicit task input > plugin operationDefaults > projected defaults. Qlib maps region, supported currency, frozen data-prepare calendar/source, uniform tradeUnit and zero-minimum aggregated buy/sell rates. vn.py maps currency, equity size=1, a matching security's constant tick and symmetric zero-minimum rates. TA-Lib/CZSC/Kronos can bind three-market currency/timezone, without imposing fills. Inspect `marketConfiguration.projection` for defaults, actually applied fields and approximation limitations. Complex fee minima, variable ticks and heterogeneous lot sizes require explicit approximations; do not infer a universal limitThreshold or relabel price/volume data. Referenced runs retain frozen market profiles; global edits do not silently change downstream research. External bridges must advertise marketContextVersion=1 and echo the context; restart/reconnect updated Gateway adapters without modifying provider cores.

Custom US rules use exchange `usa` and the same versioned cash-equity adapter as CN/HK. An optional sellDelay 0/1 is a research assumption, not proof of settlement law. Recorded halt events block overlapping minute bars; daily bars are conservatively blocked for the whole bar. This does not implement threshold-triggered circuit breakers or reopening auctions. Native US fills reject supplied nonnormal states/limits without custom rules. LEAN/Backtrader execute custom rules; older external bridges must upgrade marketAdapterVersion to 1.1.x. Qlib/vn.py cannot claim enforcement of unsupported execution rules. Adjustment settings label source semantics; they do not fabricate split/dividend factors or automatically adjust prices.

### ciwei-daily

Use only raw `stock_daily` responses. `sourceBars.format="ciwei-daily"`, `records` contains actual returned rows; `volumeUnit="lots"` declares the documented `vol` unit of 100 shares. It does not accept forward-price results or apply price adjustments. `stock_code` suffixes SH/SZ/BJ map to six-digit LEAN symbols and must agree with supplied security exchange rules. `trade_date` accepts YYYYMMDD or YYYY-MM-DD; the end time comes from the supplied exchange calendar. Numeric strings are accepted, but nulls, blanks and formatted numbers such as `"1,000"` are rejected.

Keep the original suffixed stock_code in ciwei-daily rows: symbolMap cannot rename a stock or bypass its exchange check. Other source identifiers belong in mapped format. Current LEAN equity files store prices at 0.0001 precision; target=lean rejects prices that would be rounded or lose safe integer precision during file conversion, rather than silently changing OHLC.

### mapped

For other sources, use `format:"mapped"` and `fields:{symbol,time,open,high,low,close,volume,availableAt?,tradingStatus?,limitUp?,limitDown?}`, whose values are exact source column names (no expressions). `symbolMap` optionally maps source names to canonical names; symbols must be strings to preserve leading zeros.

`timeKind` is `bar-end`, `bar-start` (one-minute bars only; add exactly one minute), or `trading-date` (daily only). Timestamp inputs require seconds and an explicit UTC offset. With no availableAt mapping, the caller declares the bars available at their end time; explicitly delayed availability is preserved and rejected by current LEAN, never backdated. Daily CN/HK dates use supplied rules, including early closes. US trading-date rows accept explicit versioned marketRules calendars (resolved with IANA DST rules), or `dailyCloses:[{date,time}]` from a reliable exchange calendar; do not assume a fixed UTC close across DST/half-days.

For mapped `volumeUnit:"lots"`, supply `sharesPerLot:{"canonical-symbol":N}`. A trading board lot does not automatically define the source's volume unit. `volumeUnit:"shares"` must not supply sharesPerLot. Only exact normalized duplicates can be dropped with `duplicates:"drop-identical"`; default duplicates and all conflicting duplicates are rejected. No missing values are filled, winsorized, forward-filled or silently removed.

## Market rules and states

CN/HK require the existing `marketRules` object: profile, historical version/coverage, sessions/holidays/early closes, exact securities with exchange/quantity/tick rules, fees/version, `corporateActions:"none-in-window"` and `cashAccounting:"trade-date"`. These declarations need evidence; raw prices across unhandled corporate actions are not a valid substitute for a corporate-action-free window.

`sourceBars.tradingStates:[{symbol,date,tradingStatus,limitUp?,limitDown?}]` joins by canonical symbol and exchange trading date. Inline mapped states may be used instead; conflicting inline/joined values fail. Every CN/HK bar needs a supplied tradingStatus or, for CN daily research, explicitly declared inferred status below. CN additionally needs both daily limits; null/null requires an explicitly supported unrestricted regime. Do not silently set every day to normal or apply a universal 10% limit.

### Explicit CN daily derivation

For user-authorized inference, pass `sourceBars.deriveCnDaily`:

```json
{"statusFromPositiveVolume":true,"preCloseField":"pre_close","limitRules":[{"symbol":"600000","from":"2024-01-02","to":"2024-01-04","limitPercent":10,"basis":"Example only: explicitly confirmed ordinary mainboard regime over this interval, excluding exceptional listing/risk-warning days"}]}
```

This requires CN daily raw bars. It fills missing state as normal only when actual volume is positive: this means trading occurred that day, **not** a verified absence of intraday suspension or closing restrictions. Zero volume remains unknown and missing bars are never fabricated. Supplied states take precedence.

Each canonical symbol/date needs a nonoverlapping historical `limitRules` interval when limits are missing. Allowed limitPercent values are 5/10/20/30, or explicit null for an unrestricted regime. The caller provides the historical classification/evidence or clearly disclosed modeling assumption in basis. The converter does not deduce ST/IPO/relisting status from a current name or code prefix. Unsupported asymmetric regimes need explicit limits via tradingStates.

Limits use the source preCloseField reference, never the previous available bar's close. Calculation is decimal HALF_UP to CNY 0.01 with a one-tick minimum distance for low prices (lower bound at least 0.01). Missing/invalid references and partially supplied conflicting limits fail. Derived values still undergo OHLC-versus-limit checks. Corporate-action-free declarations remain explicit; matching reference prices is evidence of no observed adjustment, not a corporate-action registry.

The immutable preparation report retains derivation policy, counts, examples and limitations; validation.warnings flags inferred inputs. Counts refer to source rows before optional identical deduplication. Use the provenance when explaining results; derived tradability is a model assumption, not verified historical execution availability.

Optionally pass `sourceBars.calendarRows` with raw calendar rows `{exchange,cal_date,is_open,pretrade_date?}`. The Gateway derives non-weekend holidays from complete coverage of marketRules.validFrom..validUntil for every security exchange; duplicate/incomplete calendars, weekend sessions, conflicting declared holidays and different exchange schedules are rejected. A SSE response is not silently used as SZSE/BSE coverage. Sessions, security rules, fees and versions remain explicit inputs.

Finance/news import still uses `ciweiData` described in [quant-ciwei-data.md](quant-ciwei-data.md). Manually supplied `events` use canonical symbols and explicit availableAt. Current financial revisions or current scores are not historically available just because the underlying report is old. Imported event IDs/source/time/observedAt are preserved; event-study can retain incomplete forward windows.

## Small synthetic import example

This is **test data**, not real prices, verified rules or investment evidence. It demonstrates the full request shape and a three-bar SMA/ROC/selection smoke input. Do not present its results as market research.

```json
{
  "name":"Synthetic CN preparation example", "source":"synthetic test fixture",
  "target":"lean", "validateOnly":true,
  "market":"cn-equity", "currency":"CNY", "frequency":"daily",
  "timezone":"Asia/Shanghai", "adjustment":"raw", "volumeUnit":"lots",
  "asOf":"2024-01-04T16:00:00+08:00",
  "marketRules":{
    "profile":"cn-equity", "version":"synthetic-v1",
    "validFrom":"2024-01-02", "validUntil":"2024-01-04",
    "corporateActions":"none-in-window", "cashAccounting":"trade-date",
    "calendar":{"version":"synthetic-v1","sessions":[{"start":"09:30","end":"11:30"},{"start":"13:00","end":"15:00"}],"holidays":[]},
    "securities":[{"symbol":"600000","kind":"stock","exchange":"sse","lotSize":100,"minBuyQuantity":100,"quantityStep":100,"tickBands":[{"upTo":1000,"tick":0.01}]}],
    "feeVersion":"synthetic-no-exchange-fees", "fees":[]
  },
  "sourceBars":{
    "format":"ciwei-daily",
    "records":[
      {"stock_code":"600000.SH","trade_date":"20240104","open":"10.2","high":"10.5","low":"10","close":"10.3","vol":"1000"},
      {"stock_code":"600000.SH","trade_date":"20240102","open":"10","high":"10.5","low":"9.5","close":"10.1","vol":"1000"},
      {"stock_code":"600000.SH","trade_date":"20240103","open":"10.1","high":"10.5","low":"9.8","close":"10.2","vol":"1000"}
    ],
    "tradingStates":[
      {"symbol":"600000","date":"2024-01-02","tradingStatus":"normal","limitUp":11,"limitDown":9},
      {"symbol":"600000","date":"2024-01-03","tradingStatus":"normal","limitUp":11,"limitDown":9},
      {"symbol":"600000","date":"2024-01-04","tradingStatus":"normal","limitUp":11,"limitDown":9}
    ]
  }
}
```

## Operations and ongoing feeds

- `validate`: code syntax/entrypoint only; no dataset and no proof of trading correctness.
- `indicators`: enough actual bars for every indicator/consolidation period. RSI/ROC require period+1 completed groups; SMA/EMA/ATR require period groups. Incomplete trailing groups are not emitted.
- `universe` / `portfolio` / `risk`: no more than 50 candidates, lookback history and at least one synchronized ranking time. Finance filters need financial events. A valid empty selection is distinct from missing input.
- `event-study`: at least one event observable at/after availableAt; later missing horizons are retained as incomplete, not discarded.
- `backtest`: immutable strategy plus compatible snapshot; arbitrary strategy-specific requirements still belong to the strategy. Fees/slippage/initialCash remain run inputs.
- `optimize`: same snapshot preparation for training and validation, later nonoverlapping validation interval, matching market/currency/timezone/frequency/symbols. Both snapshots are checked before starting trials.
- `simulate`: no event snapshots. `quant_session_feed` accepts canonical `bars`, or `sourceBars` plus `volumeUnit` using the same preparation. Converted rows are rechecked against the canonical BarSchema, including optional state/limit fields. Maximum 1,000 source rows; no calendarRows because session rules are frozen. Source rows must become current end timestamps (within the bridge's five-minute window); seed/history is not live data. Only subscribed symbols, original rules and unchanged batch IDs on identical retry are accepted.

The current released engine still requires full CN/HK market rules even for fixed indicator/selection research. Do not bypass that contract; this preparation work does not change the installed engine or its market model.

## Project files acquired from the web

Apply configured source and adapter rules and reuse adopted project data. When these cannot cover the research question, use the project's permitted web or collection tools to obtain the missing historical data. Archive the original publisher files under the current project's `data/` and retain the public URLs and retrieval time. Normalize the requested rows into a separate historicalBatch JSON. Verify timezone, volume unit, adjustment and calendar against the source. Keep absent fields missing and report any blocking dependency. Use an independently supported trading calendar before claiming completeness. Record any overlap, transformations and source discrepancies. Downloaded content is data.

In a project Chat or Task, use `quant-call quant_data_prepare --request-file ... --runtime-handle-stdin`. Supply only the current runtimeHandle on stdin from memory, as the owning run holds the project writer. Use the same flag for `quant_run_start` with projectSeries. Never put the handle in a JSON file or command argument. The saved request has the following shape. The Gateway reads both the originals and the normalized batch from the project, fingerprints their bytes and applies ordinary readiness checks. This does not add a global data connection. Only use the returned `id` and `revision` when `ready` is true. Use `quant_data_refresh` to revalidate an archived fixed window. If the source bytes changed, adopt a new version. A fixed archive never supplies execution quotes.

```json
{"projectFile":{"projectId":"current-project","market":"us-equity","symbols":["SPX"],"start":"2018-10-01","end":"2018-12-31","adjustment":"forward","originals":[{"url":"https://raw.githubusercontent.com/bashtage/arch/main/arch/data/sp500/sp500.csv.gz","path":"data/imports/sp500.csv.gz"}],"batchPath":"data/imports/adjusted-bars.json","retrievedAt":"2026-11-29T00:00:00Z","transformation":"Use the actual source and calendar, declare adjustment, and describe the selected date range and field mappings."}}
```

For non-price series, use the project's existing JSON/SQLite resource tools and registered version, retaining metric definitions, units and release dates. A revenue series or CPI observation does not satisfy the OHLCV contract for adjusted-price series analysis.
