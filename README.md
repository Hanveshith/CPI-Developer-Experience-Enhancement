# CPI Developer Experience Enhancement (`cpi-saper-dev-mcp`)

Enhancements built on top of [`devstylator/cpi-saper-dev-mcp`](https://github.com/devstylator/cpi-saper-dev-mcp) adding:
1. **SAP CPI Knowledge Engine** (`cpi_knowledge`, `cpi_recommend_pattern`) with a native-first artifact decision engine.
2. **Local Graphical iFlow Preview** (`iflow_preview`) using `bpmn-js` + offline BPMN-DI SVG fallback, properties panel, and live reload.
3. **Lightweight Local Editor** (`EditorSession` + preview UI) with undo/redo, validation before save, change history, model-level diff, and error recovery.
4. **End-to-End CPI Scenario Tests** covering 9 core SAP CPI integration patterns.

---

## 1. Prerequisites & Installation

- **Node.js**: `>= 22` (verified with `v24.22.3`)
- **npm**: bundled with Node.js

```powershell
npm install
npm run build
```

To build the standalone MCP bundle (`packages/mcp-server/bundle/index.js`, including `catalog`, `knowledge`, and `rules`):

```powershell
npm run bundle
```

---

## 2. Configuration

### A. MCP Client Configuration (Antigravity / Claude Code / VS Code)

Add `cpi-saper-dev-mcp` to your MCP config (`~/.gemini/config/mcp_config.json` or workspace `.agents/mcp_config.json`):

```json
{
  "mcpServers": {
    "cpi-saper-dev-mcp": {
      "command": "node",
      "args": [
        "D:/Anti Gravity/CPI Developer Experience Enhancement/packages/mcp-server/dist/index.js"
      ]
    }
  }
}
```

*(If using the bundled build, point `args` to `packages/mcp-server/bundle/index.js`.)*

### B. CPI Project Configuration (`.cpi/config.json`)

For local-only preview, editing, validation, diffing, XSLT runs, and the Knowledge Engine, **no tenant connection is required**—only a workspace folder containing `.iflw` files (or pulled iFlow folders).

To also connect to a **development** CPI tenant (never production), create `.cpi/config.json` in your project root (see [`docs/CONFIGURATION.md`](docs/CONFIGURATION.md) for all options):

```json
{
  "workspace": "./workspace",
  "defaultTenant": "dev",
  "tenants": {
    "dev": {
      "role": "development",
      "apiKey": "./keys/dev-api.json",
      "runtimeKey": "./keys/dev-runtime.json",
      "allowedPackages": ["MyDevPackage"]
    }
  }
}
```

---

## 3. Usage Guide

### A. SAP CPI Knowledge Engine (Phase 1)

Two new read-only MCP tools are available:

1. **`cpi_knowledge`** — Targeted retrieval across all 16 CPI domains and all 106 catalog entries, separating `documentedFacts`, `measuredBehaviors`, `recommendations`, and `unverifiedAssumptions`:
   - `query`: Search terms (e.g., `"filter wrapContent"`, `"odata"`, `"groovy v2"`)
   - `domain`: One of `fundamentals`, `message-processing`, `headers-and-properties`, `adapters`, `native-steps`, `message-mapping`, `xslt`, `json-xml-conversion`, `splitter-and-gather`, `router-and-filter`, `multicast`, `local-integration-processes`, `exception-subprocess`, `retry-and-error-handling`, `performance-and-security`, `groovy-best-practices`
   - `catalogKey`: Exact key from `templates_list` (e.g., `"ctype::FlowstepVariant/cname::Enricher"`)
   - `includeExamples`: `true` (default) or `false`
   - `maxEntries`: `1`–`10` (default `3`)

2. **`cpi_recommend_pattern`** — Native-first decision engine that evaluates standard CPI artifacts before recommending Groovy:
   - `task`: Description of the integration requirement (e.g., `"Split XML order with multiple records and call OData V2"`)
   - `inputFormat` / `outputFormat`: `xml | json | csv | edi | text | unknown`
   - Returns: `recommendedPattern`, `evaluatedNativeOptions`, `groovyDecision` (`justified: boolean`, `recommendedRuntime`, `constraints`), and `relevantKnowledge`.

---

### B. Local Graphical iFlow Preview (Phase 2)

Use the **`iflow_preview`** MCP tool (no tenant connection required):

- **Start preview**:
  - `action: "start"`
  - `iflow`: iFlow ID, folder path, or `.iflw` file path (e.g., `"SampleFlow"` or `"packages/core/test/fixtures/sample-after"`)
  - `port`: Optional localhost port (`0` for automatic)
  - Returns `{ running: true, url: "http://127.0.0.1:<port>", file, processes, adapters, errors, warnings }`.
- **Check status / Stop**:
  - `action: "status"` or `action: "stop"`

Open the returned `http://127.0.0.1:<port>` URL in your browser to:
- View Integration Processes, Local Integration Processes, Exception Subprocesses, Sender/Receiver participants, native steps, and branches (`bpmn-js` when online, automatic BPMN-DI SVG renderer when offline).
- Click any step, adapter, or route to inspect its configuration, decoded `headerTable`/`propertyTable`, and `validate()` diagnostics.
- Automatically refresh when `.iflw` or `parameters.prop*` files change on disk.

---

### C. Lightweight Local Editor (Phase 3)

Inside the browser preview UI (or via `EditorSession` in `@cpi-saper-dev-mcp/core`):
- **Safe edits** (executed via `applyEdits()`—never arbitrary XML rewriting):
  - Rename steps/participants/processes
  - Add/update Content Modifier headers and properties
  - Update Router route conditions
  - Update Splitter XPath (`splitExprValue`)
  - Insert or remove supported steps
- **Safety & Recovery**:
  - **Validation before save**: Invalid edits are rejected (`HTTP 400`) and rolled back automatically, preserving the previous valid DOM.
  - **Undo / Redo**: Full in-session snapshot stack.
  - **Diff & History tab**: Model-level `diffIflows()` output and session change log.
  - **Save Locally**: Writes `.iflw` locally only when valid; never pushes or deploys automatically.

---

## 4. Test Results

### Executed Suites (After Final Edit)

Command run:
```powershell
npm run build
node --test "packages/core/test/knowledge.test.ts" "packages/core/test/scenarios.test.ts" "packages/core/test/edit.test.ts" "packages/core/test/iflow.test.ts" "packages/mcp-server/test/preview.test.ts" "packages/mcp-server/test/safety.test.ts" "packages/mcp-server/test/server.test.ts"
```

Result: **69 / 69 tests passed (0 failed, 0 skipped)** in `45.6s`.

| Test Suite | Coverage | Result |
|---|---|---|
| `packages/core/test/knowledge.test.ts` | 106/106 catalog coverage, claim partitioning, targeted search, 7 native-first decision scenarios | Passed (3/3) |
| `packages/core/test/scenarios.test.ts` | All 9 CPI scenarios (HTTPS-to-HTTP, JSON-to-XML, Splitter+Gather, Router, Exception Subprocess, Local Integration Process, Request-Reply OData V2, Content Modifier + EditorSession + manual XML edit diff, `.mmap` mapping view) | Passed (9/9) |
| `packages/core/test/edit.test.ts` | Core `iflow_edit`, `applyEdits`, layout, adapters, routers, multicasts, timers, exception subprocesses | Passed |
| `packages/core/test/iflow.test.ts` | `describe`, `validate`, `toMermaid`, `diffIflows`, `textconv`, `loadCatalog` | Passed |
| `packages/mcp-server/test/preview.test.ts` | Preview inspector, HTTP `/`, `/api/preview`, `/api/edit`, `/api/undo`, `/api/redo`, `/api/save`, error recovery | Passed (2/2) |
| `packages/mcp-server/test/safety.test.ts` | Confirmation elicitation, audit log, `unattendedTestMode` | Passed (4/4) |
| `packages/mcp-server/test/server.test.ts` | MCP tool registration (54 tools), config discovery, `textconv`, `templates_list`, `recheckBeforeUpload` | Passed (15/15) |

> [!NOTE]
> In an earlier full-workspace `npm test` run, 3 pre-existing tests in `packages/core/test/config.test.ts` (2 tests) and `packages/core/test/login.test.ts` (1 test asserting POSIX file mode `0o600` / `384` vs Windows `438`) failed due to Windows filesystem/path differences unrelated to these enhancements.

---

## 5. Phase 0 Architecture & Planning Docs

- [`docs/architecture-audit.md`](docs/architecture-audit.md)
- [`docs/current-capabilities.md`](docs/current-capabilities.md)
- [`docs/identified-gaps.md`](docs/identified-gaps.md)
- [`docs/proposed-architecture.md`](docs/proposed-architecture.md)
- [`docs/phase1-knowledge-engine-plan.md`](docs/phase1-knowledge-engine-plan.md)
