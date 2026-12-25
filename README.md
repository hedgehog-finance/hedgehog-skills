# Hedgehog Skills

A collection of financial research skills for AI Agents, covering A-share company data, macroeconomics, news & sentiment, financial report analysis, stock research, and more.

## Project Structure

```
hedgehog-skills/
├── hogagent/     # Skills adapted for the HogAgent platform
├── openclaw/     # Skills adapted for the OpenClaw platform (includes extra utility tools)
├── hermes/       # Skills adapted for Hermes Agent (Python host + declared Node.js runtime)
├── optional/     # Optional extensions (forecasting, video, rich PPT, ThsFinancial, Tushare and global market data)
├── tests/        # Cross-platform contracts and synchronization checks
├── LICENSE       # GPL-3.0
└── README.md
```

## Platforms

| Platform | Directory | Skills | Description |
|----------|-----------|--------|-------------|
| **HogAgent** | `hogagent/` | 7 | Core A-share investment research skills |
| **OpenClaw** | `openclaw/` | 17 | All HogAgent skills + 10 additional utility skills |
| **Hermes** | `hermes/` | 17 | OpenClaw-equivalent skill set with Hermes-native secrets and Node.js prerequisites |
| **Optional** | `optional/` | 8 | Historical forecasting, short-video production, rich PPT generation, ThsFinancial, Tushare and global market data extensions |

## Windows command compatibility

For CLIs that accept a business parameter object, all Agents use one parameter protocol. Pass safe non-empty top-level scalar values as named arguments; put objects, arrays, `null`, multiline text, difficult quoting, and numeric/boolean-looking strings that must remain strings in a UTF-8 JSON file named `tmp-<skill-name>-<id>.json`. Create JSON with the Agent's file tool, pass only its path through the documented file option, never mix payload sources, and delete the temporary file after use. PowerShell and Git Bash examples follow the same rule; `cmd.exe` is unsupported. Named-command CLIs such as `hog-gateway-tools` use their documented arguments and file options.

## Skills Overview

### Core Investment Research Skills (shared by HogAgent, OpenClaw & Hermes)

| Skill | Version | Description |
|-------|---------|-------------|
| `a-stock-data` | 3.10.9 | A-share public data from Python modules for quotes, research, capital flows, financials, macro, futures and convertibles |
| `hedgehog-company-index-data` | 2.0.0 | Query A-share company profiles, daily/minute quotes and financials, domestic/global index quotes and weights, Shenwan industry data, and trading calendars |
| `hedgehog-financial-report-analysis` | 1.3.1 | Financial report interpretation with context-aware anomaly analysis, audit-note checks, cash flow and risk |
| `hog-gateway-tools` | 4.1.2 | Authenticated Gateway MCP CLI: historical data preparation, quant discovery/research/backtests/simulation, Work/Task, Knowledge, Memory, file delivery, watchlists and allowlisted HTTP fallback |
| `hedgehog-macro-industry-data` | 1.8.3 | Query China-US macro data: Shibor, LPR, CPI, PPI, PMI, M0/M1/M2, social financing, US Treasury yields |
| `hedgehog-news-reports` | 1.9.3 | Unified search and analysis across financial news, A-share research reports, and listed company announcements |
| `hedgehog-stock-research` | 2.4.0 | Four workflows: fundamentals, sentiment, technicals, and CIO research (existing-report integration or full research); focused data sub-agents, main-agent analysis and batch calculation, sectional writing |

[A-share public-data setup and source routing](openclaw/a-stock-data/SKILL.md) lists the Python dependencies and links to the modules by topic. Install the complete skill directory for your platform. For upstream releases, follow the [A-stock upgrade guide](docs/a-stock-data-upgrade.md).

### Cross-Agent Authentication

Version 2.0.0 of `hedgehog-company-index-data` returns A-share minute volume in lots of 100 shares and turnover in thousands of yuan, including 30MIN and 1H aggregates. The client validates each page before reading it. Earlier saved minute files use shares and yuan. Keep cached files separate by Skill version. Run `node --test tests/company-index-minute.test.mjs` with the offline fixtures.

`hedgehog-company-index-data`, `hedgehog-macro-industry-data`, and `hedgehog-news-reports` support platform-native authentication. HogAgent prefers `~/.hogagent/skills_config.json`; OpenClaw uses `skills.entries.<skill>.apiKey`; Hermes declares `CIWEIAI_API_KEY` through `required_environment_variables` and stores it in `~/.hermes/.env`. Other Agent runtimes can set `CIWEIAI_API_KEY`; `API_KEY` remains a generic fallback.

### OpenClaw & Hermes Extra Utility Tools

| Skill | Version | Description |
|-------|---------|-------------|
| `company-valuation` | 3.0.5 | Valuation engine with Vega-Lite v6 sensitivity heatmap output |
| `deliver_files` | 2.1.3 | Compatibility wrapper for file delivery; the same restricted Resource Link flow is available in `hog-gateway-tools` 4.1.2 |
| `doc-convert` | 2.1.3 | Document format conversion: MD / HTML / PDF / DOCX |
| `fin-calc` | 1.0.4 | Financial calculator: PV, FV, PMT, NPV, IRR, RATE |
| `gen-chart` | 2.4.2 | Chart generation with Vega-Lite v6, Mermaid, and ECharts |
| `gen-ppt` | 2.4.4 | Generate and validate target-aware PPTX presentations: native charts for PowerPoint, PNG charts for Keynote/universal, or HTML slides from Markdown |
| `math_calc` | 1.1.2 | Safe mathematical expression evaluator CLI |
| `table-convert` | 1.1.2 | Spreadsheet conversion (xlsx / xls / csv → JSON / Markdown) |
| `tech-indicators` | 1.1.2 | Local technical indicator calculation engine |
| `web_fetch` | 1.1.3 | Web page fetching and main content extraction (output as Markdown) |

### Gateway MCP CLI Development

When General MCP is enabled, Gateway-managed Agents receive `HEDGEHOG_MCP_GENERAL_URL` and a reserved
`agent-runtime` Token automatically. That Profile includes Knowledge read,
Memory read/write, and the dedicated `file:deliver` and `resource:recommend`
scopes used by these Skills, so managed Agents do not create a client Token
manually. External MCP clients create a scoped Token from the standalone MCP
Clients card in Gateway settings.

The `cli.mjs`, `mcp-client.mjs`, `watchlist.mjs`, `api-fallback.mjs`, and `package.json` for `hog-gateway-tools` must remain identical across HogAgent, OpenClaw, and Hermes. The runtime files for `deliver_files` must remain identical across OpenClaw and Hermes; platform-specific `SKILL.md` runtime instructions remain separate.

After changing either MCP CLI, run:

```bash
node --test tests/gateway-mcp-clis.test.mjs tests/gateway-mcp-regression.test.mjs tests/gateway-quant.test.mjs
```

### Watchlist and HTTP fallback

Use `find-stock`, `get-watchlist --list-type`, `watchlist-add`, and `watchlist-move` through General MCP. The companion Gateway runtime Profile needs the existing `watchlist:write` and `stock:read` scopes; business handlers, limits and tenant boundaries are reused. Formal-watchlist classification remains a separate consumer operation.

The [bundled HTTP API category index](hogagent/hog-gateway-tools/references/gateway-api.md) routes to watchlist, status, notification/log and task-query documents; load only the relevant category plus the common request flow. `api-preview` is optional and offline; `api-call --request-file <file>` directly executes allowlisted requests without an extra confirmation step or hash, automatically reads the current Gateway login JWT without Skill token configuration, and never falls back to WS or retries an uncertain write. The Skill entrypoint links detailed recommendation and memory rules only when needed; their complete rules remain in `references/recommendations.md` and `references/memory.md`. Both preview and send enforce a method/path allowlist: watchlist functions and explicit read-only diagnostics are allowed; LLM/Agent execution, Work/Task writes, scheduling mutations and generic proxies are rejected even after confirmation. This restriction does not implement the separate MCP/Gateway reentry-depth protocol.

Run `node --test tests/gateway-watchlist-api.test.mjs` as well as the MCP and version suites. All three platform copies and every maintained Git branch containing the Skill must receive the runtime files and reference together.

### Session canvases

On supported hosts, `hog-gateway-tools` 4.1.2 can present existing results or create an interactive page from scratch. Prefer a preset when it fully meets the request. Use a custom canvas when the user asks for one or no preset fits. Quick mode disables canvases.

- **Result preview** — The user opens the preview card manually. Only explicit session actions may send a message back to the conversation.
- **Custom canvas** — After a short reply, return one complete `session-canvas` block rooted at `<html data-canvas="custom">`. New content opens automatically. Return the entire page on each edit. Keep interactions local, with no form submissions or session messages.

Read the [session canvas guide](hogagent/hog-gateway-tools/references/session-canvas.md) before creating or editing a canvas. File delivery and business confirmations follow their usual workflows.

### Quant calling workflow (4.1.2)

Use `quant-discover --library <term>` to search factor and indicator definitions from ready plugins. Optionally select one provider or plugin with `--provider-id` or `--plugin-id`. Verify catalog matches in formal research. For each project Chat or Work `quant-call`, pass the current runtime handle via `--runtime-handle-stdin` only. In active factor mining, multi-factor selection and market timing wizards, Chat can explain saved progress and published results. Continue execution in the same wizard.

Version 4.1.2 keeps mandatory calling rules in [the Skill](hogagent/hog-gateway-tools/SKILL.md) and obtains changing plugin knowledge from Gateway. Check `catalog[].defaultInstall` for defaults such as LEAN, SeriesLab and CZSC. Verify current readiness separately. For a user-selected plugin, first query `quant-discover --provider-id <providerId>` or its known `--plugin-id`, even if disconnected; resolve display names using `--include-unavailable`. Do not substitute a different provider. Otherwise discover current ready operations, then request the selected operation schema. Fetch scenario instructions with `quant-discover --guide <id>` from the returned guide index. Gateway supplies capability schemas and timeouts; the CLI calls the original named MCP capability after discovery, and execution rechecks authorization. Full data contracts and strategy-format preflight use `quant-call quant_discover --request-file <file>`. Engine installation and capability enablement remain user settings. Old Skill quant reference files are removed without redirects; this version requires a Gateway supporting `discoveryVersion: 1`, with no legacy fallback.

Version 3.9.20 adds project historical data preparation. Use the [quant calling entry](hogagent/hog-gateway-tools/SKILL.md) to discover connected operations, check their inputs and track results.

Managed Agents receive the existing quant scopes; external clients need explicit grants, and research-automation does not include simulation. Installing this Skill does not install engines or enable their operations. Plugin installation/configuration remains user-only. The CLI rejects non-file/oversized inputs and checks the complete MCP request against the server's 10 MiB body limit; it does not route larger inputs through HTTP fallback. Ordinary requests, Knowledge/Memory, watchlist and file-delivery behavior remain available.

This repository supplies `hog-gateway-tools` for managed Agent workspaces. Gateway installs it through the normal Skills ZIP and Git sync. Publish the matching provider archives alongside the repository update. Keep runtime files and references identical across all three distributions. Preserve Hermes' Node prerequisites and `${HERMES_SKILL_DIR}` invocation. Update the version manifests, READMEs and version tests together.

Run `node --test tests/gateway-*.test.mjs tests/skill-version-consistency.test.mjs` against local fixtures. When changing the session canvas protocol, run `node contracts/generate-session-canvas.mjs --check` from the adjacent `hedgehog` checkout to verify all three references against the shared contract.

### Optional Extensions

| Skill | Version | Description |
|-------|---------|-------------|
| `ffmpeg-video` | 1.0.2 | Local FFmpeg short-video production: copywriting, storyboards, subtitles, audio, export checks and installation guidance |
| `epochal-skill` | 1.0.0 | Timestamp-grounded forecasting with Epochal Time Portal historical search and fetch |
| `gen-rich-ppt` | 1.1.3 | Generate polished image-based PPT/PPTX decks with built-in or OpenAI-compatible image models |
| `global-stock-data` | 2.3.1 | Complete US, Hong Kong and global public-data recipes with official-source routing |
| `hog-finnhub` | 1.1.2 | Global stock data via Finnhub API: quotes, fundamentals, analyst ratings, news, forex, crypto (excludes China A-shares) |
| `hog-openbb` | 1.1.3 | Global financial data via OpenBB Platform: macro economics, options chains, global indices, forex, commodities (excludes China A-shares) |
| `ThsFinancial` | 1.0.1 | [同花顺金融数据](optional/ThsFinancial/SKILL.md) for A-shares, indices, funds, futures, options, HK IPOs, news and Parquet exports. Includes API Key setup. |
| `tushare-data` | 1.1.17 | Tushare data retrieval, cleaning, comparison and export with token-based access |

Tushare and global-stock retain their complete upstream snapshots. See [optional setup and source selection](optional/README.md) for credentials, provenance and licensing.

## GenPPT Development

OpenClaw is the canonical shared implementation. Keep its `gen-ppt` scripts, references, assets, and package metadata identical to Hermes and the copy bundled in `hedgehog/hogagent/skills/gen-ppt`. Upgrade the version in each `SKILL.md`, its artifact naming instruction, package metadata, platform `version.json`, README tables, and version-test expectations together. Platform-specific `SKILL.md` runtime instructions remain separate.

Version 2.4.4 adds concise style-led composition, background and visual review guidance without prescribing layouts or slide counts. PDF conversion 2.1.3 adds Markdown typography and pagination guidance; optional rich PPT 1.1.3 carries the same design intent into slide prompts.

The sibling HogAgent bundle carries the same GenPPT 2.4.4 and DocConvert 2.1.3 guidance and versions, preserving its platform-specific runtime instructions.

Version 2.4.3 fixes HTML slide image resolution for native absolute paths, including Windows drive paths, while retaining paths relative to the Markdown input. Use forward slashes in Markdown/HTML image attributes on Windows; spaces and Chinese characters remain supported.

After synchronization, verify shared-file contents and version consistency:

```bash
node --test tests/skill-version-consistency.test.mjs
```

The check includes the bundled HogAgent copy when the sibling `hedgehog` checkout is available. Run the HTML absolute/relative image regression in that checkout with `npm test -- --run test/skills/skill-script-audit.test.ts -t 'local image paths'` from `hogagent/`.

## License

This project is licensed under the [GPL-3.0](LICENSE) open source license, subject to imported material's own terms. The derived `optional/gen-rich-ppt` skill retains its upstream MIT license. The A-stock distributions retain their [Apache-2.0 license](openclaw/a-stock-data/LICENSE), as does the global-stock snapshot; the Tushare snapshot has no explicit upstream license grant and is marked `UNLICENSED`. See [optional licenses](optional/README.md#license).

## Manifest and delivery alignment

Gateway owns managed Manifests. Native tools and data Skills supply role/source facts; final delivery uses the current Prompt Run diff and explicit file list. Source-producing CLIs accept --artifact-root without changing --dir/--out. Internal groups return output_files; final outputs and companions are declared by the host. Knowledge and Memory use `hog-gateway-tools`; `deliver_files` remains a delivery compatibility wrapper.
