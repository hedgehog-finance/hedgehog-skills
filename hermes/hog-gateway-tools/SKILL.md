---
name: hog-gateway-tools
version: 3.9.17
compatibility: Requires Node.js >=18 in the Hermes terminal runtime.
prerequisites:
  commands: [node]
description: >
  Use authenticated Gateway General MCP for Work/Task coordination, workspace file
  delivery, knowledge-base and cross-session memory retrieval, authorized memory
  changes, quant capability discovery, research, backtests and requested local simulation,
  notifications, verified watchlist additions/transfers, resource recommendations,
  and allowlisted local Gateway HTTP API troubleshooting without extra confirmation.
---

# Gateway General MCP Tools

Use Node.js >=18: `node ${HERMES_SKILL_DIR}/cli.mjs <command> [arguments]`. Run `--help` for syntax. The CLI handles MCP `2026-07-28` authentication and Task polling.

## Connection

Gateway injects `HEDGEHOG_MCP_GENERAL_URL` and `HEDGEHOG_MCP_GENERAL_TOKEN` into managed Agents. The reserved `agent-runtime` Profile covers the named MCP commands (HTTP fallback reuses the current Gateway login); do not create a separate Token. External clients obtain a scoped Token from Gateway settings → MCP Clients.

- URL priority: `--url` → `HEDGEHOG_MCP_GENERAL_URL` → `gateway.mcpGeneralUrl` in `~/.hogagent/hogagent.json` → `http://127.0.0.1:59102/mcp`. Use HTTP(S), no embedded credentials, and the `/mcp` endpoint.
- Token priority: `--token` → `HEDGEHOG_MCP_GENERAL_TOKEN`. Prefer the environment variable to avoid shell-history exposure.
- Identity and permissions come from the Token/Profile. `--user-id` is rejected; never switch identities to bypass denial.
- Knowledge and Memory use this General MCP entrypoint only, without the legacy KB endpoint or native memory extension. Arbitrary tool calls, tool/type discovery, `push_workflow`, `list_extensions`, and direct MCP Task control are not exposed.

## Commands

| Command | Purpose |
|---|---|
| `quant-discover` | Discover installed quant adapters, enabled operations, runtime availability and input schemas |
| `quant-call <capability> --request-file <file>` | Call an allowlisted quant operation through the same authenticated MCP capability |
| `report-task-result <task_id>` | Report a workflow result, optionally with files |
| `deliver-files <path...>` | Deliver existing workspace files as restricted Resource Links |
| `get-work-context <work_id>` | Read Work context; optional `--task-id` |
| `get-task-status <task_id>` | Read business Task status, result, and deliveries |
| `send-notification <type> <title> <body>` | Send a notification |
| `get-watchlist [--list-type watchlist|candidate]` | Read the authenticated user's chosen list |
| `find-stock <name-or-code>` | Resolve stock identity from the Gateway dictionary |
| `watchlist-add <stock_code>` | Verify and add to the selected list |
| `watchlist-move <id> --from candidate --to watchlist` | Move an existing record between lists |
| `api-preview --request-file <file>` | Prepare a concrete HTTP fallback request offline |
| `api-call --request-file <file>` | Execute an allowlisted local HTTP request without extra confirmation |
| `recommend-resource --source-type T --title X` | Submit one recommendation candidate |
| `recommend-resource --batch-file <file>` | Submit a candidate batch with a stable ID |
| `recommend-status <batch_id>` / `recommend-retry <batch_id>` | Read a batch receipt / explicitly retry a failed batch |
| `kb-search <query>` / `kb-get <id>` | Search Knowledge / read the full item and chunks |
| `memory-search [query]` / `memory-recall <id>` | Search Memory / read content and revision |
| `memory-save <content>` | Save one authorized memory |
| `memory-update <id> --expected-revision N` | Update an authorized memory at its read revision |
| `memory-list` / `memory-delete <id>` | List memories / delete an authorized memory |

## Arguments

Keep documented positional inputs positional; use case-sensitive `--key value` or `--key=value` for options. Text values remain strings. Prefer concise, single-line text and shell-safe quoting.

For structured payloads, write UTF-8 JSON (BOM accepted) with the Agent's file-writing tool: use `--files-json-file` or `--delivery-files-json-file` for delivery metadata, and `--batch-file` for recommendation batches. Use a unique `tmp-hog-gateway-tools-<id>.json` outside `.hedgehog/` and remove it when no longer needed. There is no generic `--json-file`. Do not inline nested JSON or combine competing payload sources; delivery options such as `--task-id` remain valid, but `--batch-file` cannot mix with candidate flags.

Use PowerShell or verified Git Bash on Windows; `cmd.exe` is unsupported. Keep shell commands on one physical line. Calls use the Agent's native permissions and sandbox; HogAgent's Windows shell is `UNSANDBOXED`.

```bash
node ${HERMES_SKILL_DIR}/cli.mjs deliver-files --files-json-file '<workspace>/tmp-hog-gateway-tools-<id>.json' --task-id task-123
node ${HERMES_SKILL_DIR}/cli.mjs report-task-result task-123 --content "Task output" --delivery-files-json-file '<workspace>/tmp-hog-gateway-tools-<id>.json'
node ${HERMES_SKILL_DIR}/cli.mjs kb-search "白酒行业景气度" --type Research --limit 5
node ${HERMES_SKILL_DIR}/cli.mjs memory-search "茅台" --stock-codes "600519.SH" --mode hybrid --limit 10
node ${HERMES_SKILL_DIR}/cli.mjs memory-recall memory-123
node ${HERMES_SKILL_DIR}/cli.mjs memory-update memory-123 --expected-revision 1 --content "用户已确认的修订结论"
```

## Watchlist changes

Use explicit user intent, not a stock mention or a recommendation, to authorize a change. An unambiguous add instruction is sufficient; ask only to resolve ambiguous stocks/list changes. `get-watchlist --list-type candidate` reads candidates; no flag retains the existing formal-watchlist behavior.

1. `find-stock <name-or-code>` searches the existing Gateway stock dictionary and returns up to 20 matches with a total/truncation flag. Resolve the exact stock code and market; never choose the first ambiguous match or invent a code. If the dictionary is missing, stop.
2. `watchlist-add <verified-stock-code> [--list-type watchlist|candidate]` defaults to formal watchlist. It verifies the exact dictionary entry, queries both lists, and calls the existing `watchlist_add` with authoritative name/exchange/market. It does not set a ready-to-buy mark.
3. The result is `added`, `already_present`, or `move_required` (exit 2; no write). For `move_required`, explain the source list and obtain the user's transfer intent, unless already explicit. Then call `watchlist-move <actual-id> --from candidate --to watchlist` (or the reverse). This queries source membership and uses `watchlist_move`; `already_in_target` means no new mutation. Preserve existing categories and marks.
4. Report only the actual receipt. Capacity, duplicate and ownership checks remain server-side (currently 10 formal including ready-to-buy, 500 candidates). Never silently delete, replace or divert a stock when full. For a batch, resolve all targets and clarify insufficient capacity before sequential calls; preserve/report partial successes and stop on an unknown result. No blind mutation retries; HTTP fallback follows the allowlist rules below.

These commands need `watchlist:read`, `watchlist:write` and `stock:read`; the companion Gateway update grants these existing scopes to its reserved `agent-runtime` Profile. External clients keep their explicitly granted scopes. An older runtime or denied scope must be reported, not bypassed with HTTP.

Adding is a short deterministic operation, not a new Work. Long research/filtering remains Work/Task. Formal-watchlist classification is currently a separate consumer-side step, so the CLI does not claim completion or create a parallel LLM workflow. Candidate classification is already asynchronous server-side; move preserves existing tags. Read the list to verify persistence; this Skill does not promise a new push event or immediate refresh in every frontend.

## Allowlisted HTTP API fallback

Use named MCP commands first. When they do not cover the authorized business operation or a verified compatibility issue requires HTTP, `api-call --request-file <file>` may execute an allowlisted request directly. No additional API confirmation, confirmation hash or prior preview is required. This does not expand the user's business request (for example, mentioning a stock alone does not authorize adding it).

**Execution boundary:** Both `api-preview` and `api-call` enforce the method/path allowlist. LLM/Agent execution, Work/Task creation, orchestration, retry/continue/resume, scheduling mutations and generic proxies are excluded. Use an authorized named MCP capability for model execution; if unavailable, stop. Existing watchlist business side effects (such as candidate classification) remain supported.

Read the [Gateway HTTP API category index](references/gateway-api.md), then only the relevant category and its linked common request flow; do not preload every API document. `api-preview --request-file <file>` is an optional offline request check. `api-call` independently validates the actual file before sending; a prior preview never authorizes a different or forbidden route. Report the receipt and verify uncertain writes before considering a retry.

API authentication automatically reads the current Gateway login from `<Gateway data directory>/keys/latest-local-jwt.txt` on each call; no Skill token setting is needed. Managed Agents use Gateway-injected `HEDGEHOG_DATA_DIR` and `HEDGEHOG_GATEWAY_USER_ID`; missing binding or an account mismatch requires reconnecting. Standalone local use follows the current Gateway login. Missing/expired credentials require Gateway login, not token creation. Never use the MCP token for HTTP, read signing keys, or bypass permission/sandbox denial. Only allowlisted loopback JSON `/api/` requests are supported, with no redirects, automatic retries, curl/ad hoc scripts or WS fallback.

## File delivery

- Managed `agent-runtime` delivery requires the current real Work Task. Gateway checks Session, Provider, phase, directory, and lock policy. For ordinary Chat without a Task, declare `delivery_decision` in the final response; never invent a Task ID. Internal groups/sub-agents return complete `output_files`; the host delivers after `long_task` completion. External clients may export Resource Links within their permissions.
- `deliver-files` accepts explicit positional paths or a non-empty JSON array via `--files-json-file`; `report-task-result` attaches files via `--delivery-files-json-file`. Legacy inline JSON options are manual-only.
- Files must already exist inside the current Agent workspace. Missing files, directories, workspace escapes, external symlinks, and `.hedgehog/` paths are rejected. Delivery does not create or modify files.
- The MCP limit is 64 MiB per file. Use an existing HTTP/Relay streaming path for larger files and existing project/resource interfaces for Development files.
- Report both `delivered` and `errors`, including partial failures. A failed explicit list must not trigger extra delivery through wildcards or historical directories.

## Knowledge

`kb-search` accepts `--type News|Research|Announcements|Minutes|Views|Document`, `--importance-min` (0–5), `--date-from`, `--date-to`, and `--limit` (1–20). Keep these categories/version aligned with Gateway; do not discover types at runtime.

Inspect `match_type`, `degraded`, `fragments`, and `rank_score`. Search combines text and semantic recall; rank is not similarity, text-only `score=-1`, and there is no default similarity threshold. Archived/deleted documents are excluded by default. Knowledge writes and connector authorization/sync are outside this Skill.

## Resource recommendations

Before submitting candidates or checking/retrying receipts, read [recommendation rules and batch format](references/recommendations.md). It covers source evidence, signed scores, eligibility, scene/Work/Task associations, the 1–90 candidate limit, idempotency, publication quotas and receipts.

For morning/closing reports, submit candidates actually used, including those awaiting scores, **before reporting completion**; do not wait for their pending batch or bypass the report quota with `agent` scene. `completed` does not guarantee publication. Batch JSON uses `url`; single-candidate CLI uses `--resource-url`.

## Long-term memory

Before any memory command, read [memory authorization, content and revision rules](references/memory.md). Search when prior preferences, decisions, research or lessons matter. Chat saves require an explicit request; update/delete require authorization and a real ID. Do not duplicate Gateway's automatic capture.

Store concise facts and lessons, not source text or transcripts; `content` must be nonblank and at most **1800 cl100k_base tokens**. Recall before updating and pass `--expected-revision`; reread conflicts and verify uncertain saves before retrying. The reference preserves time/provenance rules, metadata options, field clearing and oversized-memory handling.

## Results and failures

The CLI prints JSON, preferring `structuredContent` and retaining `resource_links`. Tool/protocol errors and failed/cancelled Tasks exit non-zero. Each HTTP request times out after 15 seconds. Responses must match the JSON-RPC version and request ID with exactly one of result/error; pre-dispatch errors may have `id:null`. Invalid Task identity, status, or completion result stops polling with an error, without repeating the mutation.

Durable MCP Tasks are polled to a terminal state at the server interval, clamped to 250–30000 ms (`--poll-interval-ms` overrides it). `input_required` prints the Task and `inputRequests`, then exits **42**. Use another authorized MCP client for follow-up control; use `--no-wait` only if that client will manage the returned Task.

Report invalid arguments or permission denial without unchanged retries. Unknown Gateway tools/methods or protocol incompatibility require a Gateway version check; never silently switch transports. An independently documented HTTP operation is available only through the allowlisted fallback flow above, never to evade denied permissions. Stop after two consecutive connection/timeout/HTTP 404 failures and ask the user to check/restart Gateway. For uncertain mutations, verify the outcome before retrying; recommendation receipts and memory checks are described above.

Limits: JSON payload files 10 MiB; the complete serialized MCP request, including its envelope, must also fit within 10 MiB. Configuration files 1 MiB, MCP responses 20 MiB. Authenticated requests reject redirects and multiline/oversized Tokens.

## Quant research and simulation

For structured Work result content use `report-task-result <task_id> --content-file <UTF-8 file> --summary <summary>`; do not combine it with --content. Project quant result Tasks can declare `{"quant":{"runIds":["actual-completed-run-id"],"strategyVersionIds":["actual-version-id"]}}` in that file. Gateway verifies and saves the actual evidence into existing project results before completing the Work; it does not trust fabricated metrics in the Task text. Either ID list may be omitted. Read the workflow reference for native generation and rule-review continuation.

For plugin research, indicators, financial screening, portfolio/risk analysis, forecasting, strategy generation, backtests or requested local simulation, read [the quant calling workflow](references/quant-workflow.md).

For explicitly requested portfolio simulation signals, native fills, receipts or recovery, also read [execution and recovery](references/quant-execution.md). Account creation remains user-only; do not convert native fills into new trades or promote local replay into server performance.

Use the existing CLI: discover capabilities → write task parameters to a JSON file → call the named capability → read its run status and report. Do not generate a new HTTP/MCP client script. Data preparation and custom strategy code are separate tasks when needed. Skill instructions guide the workflow; `cli.mjs` sends authenticated MCP requests to the same Gateway capabilities used by application interfaces.

- [Analysis inputs and examples](references/quant-analytics.md): skfolio, QuantStats, ML4T Diagnostic, StatsForecast, arch, Backtrader indicators and QuantLib bond analytics.
- [Qlib research and strategies](references/quant-qlib.md): factor/PIT features, reusable models, rolling/search/ensemble, native strategy backtests and bounded automatic research Work.
- [策略实验 / Strategy experiments](references/quant-strategy-experiment.md): local Algorithm Framework, fixed momentum signal, two portfolio candidates and one later held-out evaluation; existing project Work and report canvas.
- [Factor libraries and TA-Lib](references/quant-factors.md): native indicator discovery, Alpha101/158 panels, CZSC signals.
- [Local models](references/quant-models-and-bundles.md): Kronos OHLCVA forecasting, ranking, volatility and fine-tuning.
- [ciwei-ai financial/information snapshots](references/quant-ciwei-data.md): acquire through the installed data Skills, then import for financial filters or event research.

Plugin installation/configuration remains user-controlled. A successful run submission is not a completed calculation; quant run IDs are different from Work/Task IDs. Do not route quant calls through the generic HTTP fallback.
