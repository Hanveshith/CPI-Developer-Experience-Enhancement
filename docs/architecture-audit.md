# Architecture Audit (`cpi-saper-dev-mcp`)

## 1. Monorepo Architecture & Package Responsibilities

- **Source file**: [`package.json`](../package.json)
- **Structure**: npm workspaces monorepo (`type: "module"`, Node `>=22`, TypeScript `7.0.2`, esbuild `0.25.12`) with two packages:
  1. **`@cpi-saper-dev-mcp/core`** ([`packages/core/package.json`](../packages/core/package.json)):
     - **Responsibilities**: Configuration & service key loading (`config.ts`, `service-key.ts`), step/adapter catalog (`catalog.ts`, `catalog/cpi-catalog.json`), local workspace & pulled-state management (`workspace.ts`), `.iflw` BPMN XML parsing/modeling/validation/diffing/surgical editing (`iflow/model.ts`, `iflow/validate.ts`, `iflow/diff.ts`, `iflow/edit.ts`, `iflow/batch.ts`, `iflow/adapter-fit.ts`), XSLT execution (`xslt.ts` via `saxon-js`), read-only `.mmap` parsing (`mapping.ts`), externalized parameters (`params.ts`), timer schedules (`schedule.ts`), versioning rules (`versioning.ts`), and SAP CPI OData/HTTP tenant clients (`tenant/*.ts`).
     - **Dependencies**: `@xmldom/xmldom` (`0.9.12`), `fflate` (`0.8.3`), `saxon-js` (`2.7.0`), `zod` (`4.6.7`).
  2. **`cpi-saper-dev-mcp`** ([`packages/mcp-server/package.json`](../packages/mcp-server/package.json)):
     - **Responsibilities**: Stdio MCP server (`src/index.ts`), `textconv` CLI mode for `git diff`, workspace/tenant context caching (`src/context.ts`), project config discovery (`src/project.ts`), safety gates, MCP elicitation confirmations, and JSONL audit logging (`src/safety.ts`), script collection synchronization (`src/collections.ts`), and 10 modular tool registration modules (`src/tools/*.ts`).
     - **Dependencies**: `@modelcontextprotocol/sdk` (`1.32.1`), `@cpi-saper-dev-mcp/core`, `zod`, `@xmldom/xmldom`, `fflate`, `saxon-js`.
- **Current behaviour**: Clean separation between domain logic (`core`) and MCP protocol/safety/transport (`mcp-server`). Bundled for distribution via `scripts/bundle.mjs`.
- **Limitation**: No built-in HTTP/UI serving layer, no structured CPI knowledge base/decision engine, and no browser-based preview/editor package or frontend assets.
- **Proposed improvement**: Add a dedicated knowledge module in `core` (e.g., `packages/core/src/knowledge/` + curated markdown/JSON knowledge data) and an optional local HTTP preview/editor server (either as a sub-module of `mcp-server` or a new `packages/preview-ui` workspace) that reuses `@cpi-saper-dev-mcp/core` directly.

---

## 2. MCP Server Initialization & Tool Registration

- **Source file**: [`packages/mcp-server/src/index.ts`](../packages/mcp-server/src/index.ts)
- **Function/class/tool involved**: `McpServer`, `StdioServerTransport`, `enableToolLog`, `register*Tools(server)`, `server.registerResource('versioning-rules', ...)`
- **Current behaviour**:
  - If `process.argv[2] === 'textconv'`, runs `textconvFile(process.argv[3])` and exits (`git diff` driver).
  - Otherwise instantiates `McpServer` (`name: 'cpi-saper-dev-mcp'`, `version: VERSION`) with agent workflow instructions.
  - Calls `enableToolLog(server)` before registering 10 tool groups: `registerTenantTools`, `registerTenantReadTools`, `registerUnderstandTools`, `registerEditCheckTools`, `registerTenantWriteTools`, `registerScriptCollectionTools`, `registerParamTools`, `registerRuntimeDataTools`, `registerTestTools`, `registerLoginTools`.
  - Registers 1 MCP resource (`cpi://rules/versioning`).
  - Connects over `StdioServerTransport`.
- **Limitation**: Only stdio transport is wired; no MCP tools or resources exist for SAP CPI architectural guidance, native-vs-Groovy decisioning, or launching/managing a local graphical preview/editor.
- **Proposed improvement**: Register new read-only knowledge tools (e.g., `cpi_knowledge`, `cpi_recommend_pattern`) and a local preview/editor launcher tool (e.g., `iflow_preview`) in `src/index.ts` without altering existing tool signatures or `enableToolLog` wrapping.

---

## 3. Lifecycle of `iflow_create`

- **Source file**: [`packages/mcp-server/src/tools/tenant-write.ts`](../packages/mcp-server/src/tools/tenant-write.ts#L93-L148), [`packages/core/src/tenant/write.ts`](../packages/core/src/tenant/write.ts#L52-L55)
- **Function/class/tool involved**: `iflow_create` -> `assertMayChange` -> `confirmAction` -> `createIflow` -> `getIflow` -> `downloadIflow` -> `ctx.workspace.pull`
- **Current behaviour**:
  1. Validates `id` against `IFLOW_ID` (`/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/`).
  2. Resolves package (`resolvePackage`), enforces `development` role, non-`READ_ONLY` package, and `allowedPackages` (`assertMayChange`).
  3. Checks `getIflow` does not already exist on the tenant and local folder `ctx.workspace.iflowDir(pkg.id, id)` is empty/absent.
  4. Requests MCP elicitation confirmation (`confirmAction(..., 'create', ...)`).
  5. Calls `POST /IntegrationDesigntimeArtifacts` (`createIflow`) on the tenant, which scaffolds an empty iFlow (version `1.0.0`, Sender/Receiver participants, `Start -> End`).
  6. Downloads the scaffolded zip and extracts it locally via `ctx.workspace.pull(...)`, recording the baseline in `state/<tenant>/<iflowId>.zip`.
- **Limitation**: `iflow_create` **requires a live development tenant**; there is no offline/local-only iFlow scaffolding capability.
- **Proposed improvement**: Keep `iflow_create` unchanged for tenant-backed creation, and optionally support offline local scaffolding in a future enhancement (using a minimal BPMN template) for tenantless preview/prototyping.

---

## 4. `.iflw` Parsing, Serialization & Modeling

- **Source file**: [`packages/core/src/iflow/model.ts`](../packages/core/src/iflow/model.ts)
- **Function/class/tool involved**: `parseIflw`, `serializeIflw`, `describe`, `describeContainer`, `numberSteps`, `compactConfig`, `decodeTable`, `encodeTable`, `resourceRefs`, `scriptCollectionRefs`, `toMermaid`
- **Current behaviour**:
  - Uses `@xmldom/xmldom` (`DOMParser` / `XMLSerializer`). `serializeIflw` escapes `\r` back to `&#13;` to preserve CRs inside Content Modifier bodies.
  - `describe(doc, { maxLen })` extracts `collaboration` (`ifl:property` settings), `participants`, `messageFlow` (adapters), `process` / `subProcess` containers, `steps`, `flows`, `externalizedParameters` (`{{name}}`), and `resourceRefs`.
  - Decodes escaped XML table strings (`<row><cell id='...'>...</cell></row>`) into structured arrays/objects (`decodeTable`).
  - Assigns deterministic display numbers (`#1, #2, ...`) in flow order (`numberSteps`).
- **Limitation**: `describe()` strips BPMN DI (`bpmndi:BPMNShape`, `bpmndi:BPMNEdge`, `dc:Bounds`, `di:waypoint`) and boilerplate `ifl:property` keys (`BOILERPLATE` set). While ideal for token-efficient LLM consumption, a graphical preview/editor needs both the semantic model (`IflowModel`) and the BPMN DI layout coordinates or raw BPMN XML.
- **Proposed improvement**: Expose a companion helper in `core` (e.g., `extractDiagramLayout(doc)` or pass raw `.iflw` XML alongside `describe(doc)`) to feed `bpmn-js` with SAP BPMN XML while using `describe(doc)` for the properties panel and semantic metadata.

---

## 5. Semantic Editing (`iflow_edit`, `batch.ts`, `edit.ts`)

- **Source file**: [`packages/mcp-server/src/tools/edit-check.ts`](../packages/mcp-server/src/tools/edit-check.ts#L146-L208), [`packages/core/src/iflow/batch.ts`](../packages/core/src/iflow/batch.ts), [`packages/core/src/iflow/edit.ts`](../packages/core/src/iflow/edit.ts)
- **Function/class/tool involved**: `iflow_edit`, `applyEdits`, `insertStepAfter`, `removeStep`, `addAdapter`, `removeAdapter`, `removeBox`, `addExceptionSubprocess`, `removeExceptionSubprocess`, `addLocalProcess`, `removeLocalProcess`, `setStart`, `addRouter`, `addMulticast`, `setRoute`, `removeGateway`, `layoutStraight`, `layoutAround`, `setProperties`, `rename`, `editTable`
- **Current behaviour**:
  - All-or-nothing batch execution: clones/serializes `before`, runs `applyEdits(doc, ops, catalog, effects)`, checks `validate(doc, located)` for new blocking errors (excluding `MISSING_RESOURCE` and `DEPLOY_CHECKS`), and writes `.iflw`, `parameters.prop`/`.propdef` (for timer schedules), and `META-INF/MANIFEST.MF` (`syncCollectionRequirements`) only if validation passes (unless `dryRun: true`).
  - Performs surgical DOM mutations with SAP's 4-space indentation (`prettify`, `insertAfterEl`, `removeEl`) and `&#13;` preservation, keeping git diffs minimal.
  - Supports 18 distinct `EditOp` operations covering steps, adapters, participants, exception subprocesses, local processes, timer/message start events, routers, parallel/sequential multicasts, route conditions, settings, renames, and Content Modifier header/property tables.
- **Limitation**:
  - No built-in undo/redo stack or edit history persistence in `iflow_edit` (it mutates files on disk in one shot; recovery relies on `git` or `pulledState` zip).
  - `layout` (`layoutStraight`) refuses branched flows; `layoutAround` handles branched processes locally.
  - Content Modifier rows only support `constant`, `expression`, `xpath`, `header`, `property` (no global/local variable or number range sources yet).
- **Proposed improvement**: Wrap `applyEdits` + `validate` + `diffIflows` inside an editor session manager (for Phase 3) that maintains an in-memory undo/redo stack of serialized `.iflw` snapshots, exposes model-level diffs per edit, and never writes invalid states.

---

## 6. Catalog (`cpi-catalog.json` & `catalog.ts`)

- **Source file**: [`packages/core/src/catalog.ts`](../packages/core/src/catalog.ts), [`packages/core/catalog/cpi-catalog.json`](../packages/core/catalog/cpi-catalog.json)
- **Function/class/tool involved**: `loadCatalog`, `findEntries`, `searchEntries`, `pickVersion`, `templates_list`
- **Current behaviour**:
  - Bundles **106 entries** harvested from a `palette` iFlow (`version: 1.0.10`, harvested `2026-10-28`):
    - `step`: 60 entries
    - `adapter`: 31 entries
    - `event`: 9 entries
    - `participant`: 3 entries
    - `process`: 2 entries
    - `route`: 1 entry
  - Keys use `cmdVariantUri` without version (e.g., `ctype::FlowstepVariant/cname::Enricher`). `pickVersion` prefers the version already used in the iFlow before falling back to `entry.latest`.
- **Limitation**:
  - Stores raw default `ifl:property` key/value pairs and BPMN sizes, **not** semantic documentation, usage guidance, constraints, native-vs-Groovy rationale, or SAP official doc references.
  - Missing several adapters noted in `KNOWN_LIMITATIONS.md` (e.g., sender AMQP, Kafka, XI, SuccessFactors, Ariba; receiver XI, Kafka, SuccessFactors).
- **Proposed improvement**: Keep `cpi-catalog.json` untouched as the structural/default-property source of truth; link the Phase 1 Knowledge Engine to catalog keys (`cname` / `cmdVariantUri`) to enrich entries with documented behavior, constraints, and decision rules.

---

## 7. Local Workspaces & File Operations

- **Source file**: [`packages/core/src/workspace.ts`](../packages/core/src/workspace.ts)
- **Function/class/tool involved**: `locateIflow`, `readIflow`, `Workspace` (`iflowDir`, `pulledState`, `pulledStateFor`, `pull`, `updatePulledState`, `forgetPulledState`), `localChanges`, `zipChanges`, `iflowFromZip`
- **Current behaviour**:
  - Pulled iFlows live at `<workspace>/<packageId>/<iflowId>/` following SAP's exploded zip layout (`META-INF/MANIFEST.MF`, `src/main/resources/scenarioflows/integrationflow/*.iflw`, `parameters.prop`, `parameters.propdef`, `script/`, `mapping/`).
  - Baseline zips and metadata are stored in `<stateDir>/<tenant>/<iflowId>.zip` and `.json`.
  - `locateIflow` resolves an iFlow by ID, folder path, or `.iflw` file path (loose `.iflw` files outside an iFlow folder are also supported for read/describe/render/diff, with resource/parameter checks skipped).
  - `pull()` refuses to overwrite uncommitted local changes unless `overwrite: true`.
- **Limitation**: File watching / live reload events for external edits are not implemented.
- **Proposed improvement**: Add `fs.watch` (debounced) in the Phase 2/3 local preview/editor server on the target `.iflw` (and `parameters.prop*`) so the browser preview refreshes automatically on local changes.
