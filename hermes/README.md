# Hermes Skills

A collection of 17 skills adapted for Hermes Agent. The skill logic is synchronized from the OpenClaw distribution, with Hermes-native secret declarations and explicit Node.js runtime requirements.

## Runtime Setup

Hermes Agent is Python-based and does not guarantee a Node.js runtime. The Node.js skills declare `prerequisites.commands: [node]` and require Node.js >=18 through their `compatibility` metadata. Skills with npm dependencies also declare `npm`; install their local dependencies before first use:

```bash
cd ~/.hermes/skills/<skill-name>
npm install
```

Skills requiring `npm install`: `company-valuation`, `doc-convert`, `fin-calc`, `gen-chart`, `gen-ppt`, `math_calc`, `table-convert`, `tech-indicators`, and `web_fetch`.

`a-stock-data` uses Python 3.9+. Install its Python packages in the Hermes runtime as described in [its entrypoint](a-stock-data/SKILL.md).

## Skill List

### Core Investment Research Skills

| Skill | Version | Description |
|-------|---------|-------------|
| `a-stock-data` | 3.10.8 | A-share public data from Python modules for quotes, research, capital flows, financials, macro, futures and convertibles |
| `hedgehog-company-index-data` | 1.12.0 | Query A-share company profiles, daily/minute quotes and financials, domestic/global index quotes and weights, Shenwan industry data, and trading calendars |
| `hedgehog-financial-report-analysis` | 1.3.1 | Financial report interpretation with context-aware anomaly analysis, audit-note checks, cash flow and risk |
| `deliver_files` | 2.1.3 | Compatibility wrapper for restricted Gateway file delivery, now also available in `hog-gateway-tools` |
| `hog-gateway-tools` | 4.1.1 | Authenticated Gateway MCP CLI: historical data preparation, quant discovery/research/backtests/simulation, Work/Task, Knowledge, Memory, file delivery, watchlists and allowlisted HTTP fallback |
| `hedgehog-macro-industry-data` | 1.8.3 | Query China-US macro data: Shibor, LPR, CPI, PPI, PMI, M0/M1/M2, social financing, US Treasury yields |
| `hedgehog-news-reports` | 1.9.3 | Unified search and analysis across financial news, A-share research reports, and listed company announcements |
| `hedgehog-stock-research` | 2.4.0 | Four workflows: fundamentals, sentiment, technicals, and CIO research (existing-report integration or full research); focused data sub-agents, main-agent analysis and batch calculation, sectional writing |

### Authentication

`hedgehog-company-index-data`, `hedgehog-macro-industry-data`, and `hedgehog-news-reports` declare `CIWEIAI_API_KEY` through Hermes' `required_environment_variables`. Hermes securely stores the secret in `~/.hermes/.env`, prompts for it on local skill load when missing, and passes it through to terminal sandboxes.

```bash
hermes config set CIWEIAI_API_KEY "your-api-key-here"
```

Do not put API keys in `~/.hermes/config.yaml` or skill files.

### Extra Utility Tools

| Skill | Version | Description |
|-------|---------|-------------|
| `company-valuation` | 3.0.5 | Valuation engine with Vega-Lite v6 sensitivity heatmap output |
| `doc-convert` | 2.1.3 | Document format conversion: MD / HTML / PDF / DOCX |
| `fin-calc` | 1.0.4 | Financial calculator: PV, FV, PMT, NPV, IRR, RATE |
| `gen-chart` | 2.4.2 | Chart generation with Vega-Lite v6, Mermaid, and ECharts |
| `gen-ppt` | 2.4.4 | Generate and validate target-aware PPTX presentations: native charts for PowerPoint, PNG charts for Keynote/universal, or HTML slides from Markdown |
| `math_calc` | 1.1.2 | Safe mathematical expression evaluator CLI |
| `table-convert` | 1.1.2 | Spreadsheet conversion (xlsx / xls / csv → JSON / Markdown) |
| `tech-indicators` | 1.1.2 | Local technical indicator calculation engine |
| `web_fetch` | 1.1.3 | Web page fetching and main content extraction (output as Markdown) |

## Directory Structure

Standard structure for each skill module:

```
<skill-name>/
├── SKILL.md        # Skill definition file (Agent instructions & tool descriptions)
├── package.json    # Metadata & dependency declarations
├── references/     # (Optional) Reference documents
└── scripts/        # (Optional) Invocation scripts
```

## License

[GPL-3.0](../LICENSE), with [Apache-2.0 for a-stock-data](a-stock-data/LICENSE)

## Gateway HTTP API fallback

`hog-gateway-tools` 4.1.1 uses named MCP commands for normal work. Read its [API category index](hog-gateway-tools/references/gateway-api.md) and only the relevant category/common flow for optional offline preview, direct allowlisted requests without extra confirmation, automatic current-Gateway login authentication (no Skill token configuration) and errors. The method/path allowlist permits functional operations and diagnostics only; LLM/Agent execution, Work/Task writes, scheduling mutations and generic proxies are rejected even after user confirmation. No generic WS fallback is provided.

## Session canvases

On supported hosts, `hog-gateway-tools` prefers a suitable preset. If none fits or the user asks for a custom canvas, the agent can create a self-contained page from scratch. New custom pages open automatically and keep interactions local. Users open ordinary result previews manually. Quick mode disables both. See the [session canvas guide](hog-gateway-tools/references/session-canvas.md).

## Quant research and backtests

Use `quant-discover --library <term>` to search factor and indicator definitions from ready plugins. Optionally select one provider or plugin with `--provider-id` or `--plugin-id`. Verify catalog matches in formal research. For each project Chat or Work `quant-call`, pass the current runtime handle via `--runtime-handle-stdin` only. In active factor mining, multi-factor selection and market timing wizards, Chat can explain saved progress and published results. Continue execution in the same wizard.

Version 4.1.1 keeps mandatory calling rules in [the Skill](hog-gateway-tools/SKILL.md) and obtains changing plugin knowledge from Gateway. Check `catalog[].defaultInstall` for defaults such as LEAN, SeriesLab and CZSC. Verify current readiness separately. For a user-selected plugin, first query `quant-discover --provider-id <providerId>` or its known `--plugin-id`, even if disconnected; resolve display names using `--include-unavailable`. Do not substitute a different provider. Otherwise discover current ready operations, then request the selected operation schema. Fetch scenario instructions with `quant-discover --guide <id>` from the returned guide index. Gateway supplies capability schemas and timeouts; the CLI calls the original named MCP capability after discovery, and execution rechecks authorization. Full data contracts and strategy-format preflight use `quant-call quant_discover --request-file <file>`. Engine installation and capability enablement remain user settings. Old Skill quant reference files are removed without redirects; this version requires a Gateway supporting `discoveryVersion: 1`, with no legacy fallback.
