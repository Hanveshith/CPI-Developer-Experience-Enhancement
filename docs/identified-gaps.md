# Identified Gaps

Each gap below maps directly to the three project objectives and includes the exact source files and symbols investigated.

## Gap 1: No Structured SAP CPI Knowledge Engine or Native-First Decision System

- **Source file**: [`packages/core/src/catalog.ts`](../packages/core/src/catalog.ts), [`packages/core/catalog/cpi-catalog.json`](../packages/core/catalog/cpi-catalog.json), [`packages/mcp-server/src/index.ts`](../packages/mcp-server/src/index.ts)
- **Function/class/tool involved**: `templates_list`, `findEntries`, `searchEntries`, `McpServer` instructions
- **Current behaviour**: `templates_list` returns raw `cpi-catalog.json` entries (key, `bpmn`, `label`, `versions`, default `ifl:property` map). There is no domain knowledge base explaining CPI fundamentals, message processing, headers vs. exchange properties, splitter/gather semantics, router/filter quirks, exception subprocess end-event behavior, retry/error patterns, performance/security rules, or Groovy v1/v2 best practices.
- **Limitation**: Agents have no structured way to retrieve task-specific CPI documentation, distinguish SAP-documented facts from recommendations, or evaluate native CPI artifacts before generating Groovy scripts.
- **Proposed improvement**: Build a structured knowledge engine in `@cpi-saper-dev-mcp/core` (`src/knowledge/`) with indexed topic modules, a native-first artifact selection decision engine, and MCP tools (`cpi_knowledge`, `cpi_recommend_pattern`) that retrieve only relevant chunks per task.

## Gap 2: No Interactive Graphical iFlow Preview (Tenantless)

- **Source file**: [`packages/mcp-server/src/tools/understand.ts`](../packages/mcp-server/src/tools/understand.ts#L38-L56), [`packages/core/src/iflow/model.ts`](../packages/core/src/iflow/model.ts#L289-L320)
- **Function/class/tool involved**: `iflow_render`, `toMermaid`, `describe`
- **Current behaviour**: `iflow_render` converts `describe(doc)` into a static Mermaid `flowchart LR` text block.
- **Limitation**:
  - Mermaid does not use SAP's BPMN DI coordinates (`dc:Bounds`, `di:waypoint`) already present in `.iflw`.
  - No interactive step selection or properties panel showing `ifl:property` settings, decoded header/property tables, or route conditions.
  - Does not auto-refresh when local `.iflw` files change.
  - `README.md` notes "PNG later", but no graphical renderer exists yet.
- **Proposed improvement**: Build a browser-based local graphical preview (`iflow_preview` tool + local HTTP server) using `bpmn-js` (configured to preserve `ifl:*` BPMN extensions) paired with `describe(doc)` for a rich properties panel and `fs.watch` for live refresh, requiring zero tenant connection.

## Gap 3: No Lightweight Local Editor with Undo/Redo, Diff, and Recovery

- **Source file**: [`packages/mcp-server/src/tools/edit-check.ts`](../packages/mcp-server/src/tools/edit-check.ts#L146-L208), [`packages/core/src/iflow/batch.ts`](../packages/core/src/iflow/batch.ts), [`packages/core/src/iflow/edit.ts`](../packages/core/src/iflow/edit.ts)
- **Function/class/tool involved**: `iflow_edit`, `applyEdits`, `validate`, `diffIflows`
- **Current behaviour**: `iflow_edit` is an agent-only MCP tool that applies `EditOp[]` directly to disk after `validate()`.
- **Limitation**:
  - No human-friendly lightweight local UI for safe, common edits (renaming steps, editing Content Modifier headers/properties, editing Router conditions, Splitter XPath, supported adapter configs, inserting/removing supported steps).
  - No session-level undo/redo stack, interactive change history, or pre-save model-level diff preview.
  - No error recovery rollback UI when an edit introduces a validation error.
- **Proposed improvement**: Extend the Phase 2 local HTTP preview server with a safe editing API backed directly by `applyEdits()`, `validate()`, and `diffIflows()`—never rewriting arbitrary BPMN XML, maintaining an undo/redo snapshot stack, validating before saving, and never auto-pushing or auto-deploying.

## Gap 4: Offline / Tenantless iFlow Creation & Test Coverage Gaps

- **Source file**: [`packages/mcp-server/src/tools/tenant-write.ts`](../packages/mcp-server/src/tools/tenant-write.ts#L93-L148), [`packages/core/test/`](../packages/core/test/)
- **Function/class/tool involved**: `iflow_create`, existing test suite (`iflow.test.ts`, `edit.test.ts`, etc.)
- **Current behaviour**: `iflow_create` requires a live development tenant. Existing tests cover `edit`, `iflow`, `config`, `params`, `workspace`, `client`, `safety`, `server`.
- **Limitation**: No dedicated end-to-end test matrix covering all 9 target CPI scenario patterns (HTTPS-to-HTTP, JSON-to-XML, Splitter, Router, Exception Subprocess, Local Integration Process, Request-Reply OData, Content Modifier edits, Message Mapping `.mmap`) across both generated and manually edited iFlows, nor tests for the new Knowledge Engine, Preview, and Editor APIs.
- **Proposed improvement**: Add comprehensive Phase 4 test suites in `packages/core/test/` and `packages/mcp-server/test/` covering all 9 scenarios using local `.iflw` fixtures without touching any tenant.
