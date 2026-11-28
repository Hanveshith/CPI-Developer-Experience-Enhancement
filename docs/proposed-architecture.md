# Proposed Architecture

All enhancements preserve existing MCP tools, schemas, and safety guarantees (`no hardcoded credentials`, `no automatic tenant uploads`, `no production tenant access`, `no breaking changes`).

## 1. High-Level Component Architecture

```
packages/
├── core/                          (@cpi-saper-dev-mcp/core)
│   ├── catalog/cpi-catalog.json   (existing 106-entry catalog, untouched)
│   ├── knowledge/                 [NEW - Phase 1] Structured CPI knowledge modules (JSON/MD)
│   └── src/
│       ├── iflow/                 (existing model, edit, batch, validate, diff, adapter-fit)
│       ├── knowledge/             [NEW - Phase 1]
│       │   ├── index.ts           Knowledge loader, topic search, chunked retrieval
│       │   ├── decision-engine.ts Native-first artifact selection & Groovy justification
│       │   └── types.ts           Fact vs. recommendation schema, constraints, examples
│       ├── preview/               [NEW - Phase 2]
│       │   └── inspector.ts       Combines raw .iflw XML + describe() + validate() for UI
│       └── editor/                [NEW - Phase 3]
│           └── session.ts         Undo/redo snapshot stack, applyEdits wrapper, history, diff
└── mcp-server/                    (cpi-saper-dev-mcp)
    └── src/
        ├── tools/
        │   ├── knowledge.ts       [NEW - Phase 1] cpi_knowledge, cpi_recommend_pattern
        │   └── preview.ts         [NEW - Phase 2/3] iflow_preview (start/stop/status)
        └── preview-server/        [NEW - Phase 2/3]
            ├── server.ts          Lightweight Node HTTP server (localhost only) + fs.watch SSE
            └── public/            Self-contained browser UI (bpmn-js viewer + properties + editor)
```

---

## 2. Phase 1: SAP CPI Knowledge Engine (`packages/core/src/knowledge/`)

- **Extension point**: `packages/core/src/index.ts` exports knowledge APIs; `packages/mcp-server/src/index.ts` registers `registerKnowledgeTools(server)`.
- **Data design**:
  - Curated knowledge topics stored under `packages/core/knowledge/` covering all 16 required domains (fundamentals, message processing, headers & exchange properties, adapters, native steps, Message Mapping, XSLT, JSON/XML conversion, Splitter/Gather, Router/Filter, Multicast, Local Integration Processes, Exception Subprocess, retry/error handling, performance/security, Groovy best practices).
  - Every entry explicitly separates:
    - `documentedFacts` (with SAP official doc topic references and verified `KNOWN_LIMITATIONS.md` measurements)
    - `recommendations` (best practices)
    - `configurationRequirements` & `limitations`
    - `examples` (including `iflow_edit` / XML / Groovy snippets)
    - `catalogKeys` (linked to `cpi-catalog.json`)
- **Artifact Selection & Native-First Decision Engine**:
  - Given a task intent (e.g., `"parse json and route by field"`, `"split array and call odata"`, `"transform xml"`):
    1. Evaluates native CPI steps (`JSON to XML Converter`, `Router`, `Filter`, `Content Modifier`, `General/Iterating Splitter`, `Gather`, `XSLT Mapping`, `Message Mapping`, `Content Enricher`, `Local Integration Process`).
    2. Returns a ranked decision: **Recommended Native Pattern**, why each native option fits or does not fit, and **Groovy Justification** (only when native steps cannot express the logic, e.g., complex stateful loops, custom cryptographic signing, non-trivial JSON-to-JSON restructuring without XML).
- **Targeted Retrieval**:
  - `cpi_knowledge` tool accepts `topic`, `query`, `catalogKey`, or `section` and returns only the relevant knowledge slices (token-efficient).

---

## 3. Phase 2: Local Graphical iFlow Preview (`packages/mcp-server/src/preview-server/`)

- **Builds on existing functionality**:
  - Reuses `locateIflow()`, `readIflow()`, `describe(doc, { maxLen: 0 })`, and `validate(doc, located)` from `@cpi-saper-dev-mcp/core`.
  - Retains `iflow_render` (Mermaid) untouched.
- **Renderer choice**: **`bpmn-js`** (NavigatedViewer) loaded locally/bundled without tenant connection:
  - Renders BPMN 2.0 XML directly using the `.iflw`'s existing `bpmndi:BPMNDiagram` (`dc:Bounds`, `di:waypoint`), preserving SAP-specific `ifl:property` and `ifl:type` extension elements intact.
  - Displays Integration Processes, Local Integration Processes, Exception Subprocesses (`subProcess`), Sender/Receiver participants, native CPI steps, sequence flows, and branches.
  - **Properties Panel**: Clicking any element on the `bpmn-js` canvas looks up its ID in the `describe(doc)` model (`steps`, `adapters`, `participants`, `processes`) and displays its kind, version, `#no`, `config` settings, decoded `headerTable` / `propertyTable`, route conditions, and `validate()` issues.
  - **Live Refresh**: Server watches the `.iflw` (and `parameters.prop*`) with `fs.watch` and pushes reload events via Server-Sent Events (SSE) to the browser.

---

## 4. Phase 3: Lightweight Local Editor (`packages/core/src/editor/session.ts` + Preview UI)

- **Zero arbitrary XML rewriting**:
  - Every UI edit translates to a standard `EditOp[]` array and executes through `applyEdits(doc, ops, catalog, effects)` from `packages/core/src/iflow/batch.ts`.
- **Supported safe edits in UI**:
  - Rename steps/participants/processes (`rename`)
  - Content Modifier `headers` and `properties` tables (`headers`, `properties`)
  - Router route conditions & default route (`set_route`)
  - Splitter XPath (`set` `splitExprValue`) & Filter XPath (`set` `expression`)
  - Supported adapter configurations (`set` on `messageFlow`)
  - Insert & remove supported steps (`insert_step`, `remove_step`)
- **State, Validation & Recovery**:
  - `EditorSession` holds an **undo/redo stack** of serialized `.iflw` snapshots (`undoStack`, `redoStack`) and a **change history** log (each entry storing timestamp, `EditOp[]`, and `diffIflows()` summary).
  - Every edit runs `validate(doc, located)` in-memory first; blocking errors are rejected with clear messages and the previous valid DOM is preserved (**error recovery**).
  - **Model-level diff** panel displays `diffIflows()` against the session baseline or last `cpi_pull`.
  - **Save locally** writes to disk only when the user clicks Save and validation has no blocking errors; **never pushes or deploys automatically**.

---

## 5. Phase 4: Testing Strategy (`packages/core/test/`, `packages/mcp-server/test/`)

- Preserve and run all existing `node --test` suites (`npm test`).
- Add fixture-driven tests (generated via `applyEdits` + manually edited `.iflw` files) for all 9 required scenarios:
  1. Simple HTTPS-to-HTTP iFlow
  2. JSON-to-XML conversion
  3. Splitter with multiple records
  4. Router with multiple conditions
  5. Exception Subprocess (`error` and `message` end)
  6. Local Integration Process (`Process Call` + `Looping Process Call`)
  7. Request-Reply with OData (`adapterMisfit` + `OData V2/V4`)
  8. Content Modifier changes (`headers`, `properties`, `rename`, `undo/redo`, `diffIflows`)
  9. Existing Message Mapping (`.mmap`) artifacts (`readMapping`, `mappingText`, `validate`)
