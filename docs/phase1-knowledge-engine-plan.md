# Phase 1: SAP CPI Knowledge Engine — Detailed Plan

> **Status**: Planning only — awaiting approval before implementation.  
> **Constraints respected**: `cpi-catalog.json` unmodified, existing 51 MCP tools/schemas untouched, no graphical preview implementation yet, no invented SAP behavior.

---

## 1. Inspection Summary (Existing Baseline)

- **[`packages/core/src/catalog.ts`](../packages/core/src/catalog.ts)** & **[`packages/core/catalog/cpi-catalog.json`](../packages/core/catalog/cpi-catalog.json)**:
  - Format `1`, harvested `2026-10-28` from `palette` `1.0.10`, containing **106 entries**: `31` adapters, `60` steps, `9` events, `3` participants, `2` processes, `1` route.
  - Provides structural defaults (`cmdVariantUri`, `properties`, `size`) and lookup (`findEntries`, `searchEntries`, `pickVersion`), but **no domain semantics, constraints, or decision guidance**.
- **[`docs/KNOWN_LIMITATIONS.md`](KNOWN_LIMITATIONS.md)**:
  - Contains empirically measured tenant behaviors (e.g., `Send` vs. `Request Reply` vs. `Content Enricher` adapter compatibility, `Filter` storing XPath in `wrapContent`, `Groovy 2.4` vs `Groovy 4.0` package differences, `allowedHeaderList` pipe delimiter, `Simple` `=` vs `==`, `Exception Subprocess` `End` vs `Error End`, timer schedule tables).
- **[`packages/mcp-server/src/index.ts`](../packages/mcp-server/src/index.ts)**:
  - Registers 10 tool modules via `register*Tools(server)` wrapped by `enableToolLog(server)`. New knowledge tools can be added cleanly as `registerKnowledgeTools(server)` in `src/tools/knowledge.ts` without modifying existing tools or schemas.

---

## 2. Proposed Knowledge Schema (`packages/core/src/knowledge/types.ts`)

Every knowledge entry is stored as structured JSON (validated at build/test time with `zod`) rather than unstructured Markdown prose.

```ts
export type EpistemicStatus =
  | 'documented_fact'       // Verified from official SAP Help Portal docs or SAP API/model check
  | 'measured_behavior'     // Empirically observed on a BTP trial/dev tenant (e.g., KNOWN_LIMITATIONS.md)
  | 'recommendation'        // Engineering best practice (not a hard runtime rule)
  | 'unverified_assumption';// Inferred or untested; explicitly flagged

export interface SapDocRef {
  title: string;            // Official SAP Help Portal page title
  url: string;              // Canonical help.sap.com URL
  section?: string;         // Specific section/anchor
  lastVerified: string;     // ISO date (YYYY-MM-DD)
}

export interface KnowledgeClaim {
  id: string;               // e.g., "filter-wrapcontent-xpath"
  statement: string;        // Concise factual or advisory statement
  status: EpistemicStatus;  // Explicit epistemic tag
  basis: string;            // Citation: SAP doc section or tenant measurement note
  docRef?: SapDocRef;
}

export interface ConfigRequirement {
  settingKey: string;       // Exact ifl:property key or edit op field
  requirement: 'required' | 'conditional' | 'recommended';
  description: string;
  validValues?: string[];
  commonMistake?: string;   // e.g., "Putting XPath in xpathType instead of wrapContent"
}

export interface KnowledgeExample {
  title: string;
  scenario: string;
  iflowEditOps?: unknown[]; // Valid iflow_edit operations for immediate reuse
  snippet?: { language: 'xml' | 'xsl' | 'groovy' | 'simple' | 'xpath'; code: string };
}

export interface KnowledgeEntry {
  id: string;               // Stable slug, e.g., "step.content-modifier"
  domain: KnowledgeDomain;  // One of the 16 required CPI domains
  title: string;
  summary: string;          // 1-2 sentence token-efficient overview
  keywords: string[];       // Indexed search terms
  catalogKeys: string[];    // Exact keys in cpi-catalog.json (0..N, validated by tests!)
  claims: KnowledgeClaim[]; // Separated facts, measurements, recommendations, assumptions
  configRequirements: ConfigRequirement[];
  limitations: string[];    // Known constraints & tenant/local differences
  nativeAlternatives?: string[]; // Related native entry IDs
  examples: KnowledgeExample[];
  docRefs: SapDocRef[];
}
```

### Epistemic Separation Guarantee
- Tool outputs (`cpi_knowledge`, `cpi_recommend_pattern`) group claims explicitly under `documentedFacts`, `measuredBehaviors`, `recommendations`, and `unverifiedAssumptions` so the agent never confuses a best practice or assumption with an SAP runtime guarantee.

---

## 3. Connection to the 106 Catalog Entries

- `cpi-catalog.json` remains **100% unmodified**.
- Each `KnowledgeEntry.catalogKeys` holds an array of exact keys from `cpi-catalog.json` (e.g., `ctype::FlowstepVariant/cname::Enricher`).
- **Coverage Mapping**:
  - **Adapters (31 entries)**: Grouped by protocol family (`HTTP/HTTPS`, `OData V2/V4 & ODataSender`, `SOAP 1.x`, `SFTP/FTP`, `JMS`, `AMQP`, `Mail IMAP/SMTP`, `IDoc`, `RFC`, `JDBC`, `ProcessDirect`, `AS2`, `AdvancedEventMesh`, `Partner/Cloud adapters: AdobeSign, AI, Amazon*, Anaplan`). Each links all matching Sender/Receiver catalog keys.
  - **Flow Steps (60 entries)**: Mapped to dedicated entries for core steps (`Content Modifier`, `Router`, `Filter`, `General/Iterating/IDoc/Zip/PKCS#7 Splitter`, `Gather`, `Aggregator`, `JSON<->XML`, `XML<->CSV`, `XML<->EDI`, `XML Validator/Modifier`, `Message Mapping`, `XSLT Mapping`, `Request Reply`, `Send`, `Content Enricher`, `Poll Enrich`, `Process Call`, `Looping Process Call`, `Persist`, `Write Variables`, `Data Store Get/Select/Write/Delete`, `Security/Signer/Encryptor/Decryptor/Digest`, `Base64/GZIP/ZIP/MIME`, `Groovy Script`, `JavaScript`, `ID Mapping`, `Operation Mapping`).
  - **Events (9), Processes (2), Participants (3), Route (1)**: Mapped into `cpi-fundamentals`, `local-integration-processes`, `exception-subprocess`, `router-and-filter`, and `scheduler-timer`.
- A **build/test-time integrity check** verifies that every key in `catalogKeys` exists in `cpi-catalog.json` and that all 106 catalog entries are referenced by at least one `KnowledgeEntry`.

---

## 4. Initial Topic Inventory (16 Required Domains)

| # | Domain ID | Key Topics Covered | Linked Catalog Scope |
|---|---|---|---|
| 1 | `fundamentals` | Tenants, packages, artifacts, runtime vs design-time, Camel Exchange model | `IntegrationProcess`, `Sender`, `Receiver` |
| 2 | `message-processing` | Exchange lifecycle (In/Out, body streams, headers, properties, attachments), MIME | `MIME*`, `Persist`, `StartEvent`, `EndEvent` |
| 3 | `headers-and-properties` | Message headers vs exchange properties, `allowedHeaderList` (`\|` delimiter), Camel Simple | `Enricher` (Content Modifier) |
| 4 | `adapters` | Sender/Receiver capability matrix (`Send` vs `Request Reply` vs `Content Enricher`), auth types | All 31 `adapter` entries |
| 5 | `native-steps` | Native step catalog overview, data store (`put/get/select/delete`), variables, XML/ZIP/Base64/Security | `put`, `get`, `select`, `delete`, `Variables`, `Base64*`, `ZIP*`, `GZIP*`, `Encrypt/Decrypt/Sign*` |
| 6 | `message-mapping` | `.mmap` structure, `mappinguri/path/name` triplet, XSD schemas, context/queue functions, read-only limits | `MessageMapping`, `OperationMapping`, `IDMapper` |
| 7 | `xslt` | XSLT 1.0–3.0, `xsl:param` for headers/properties, Saxon Java vs local SaxonJS differences | `XSLTMapping` |
| 8 | `json-xml-conversion` | `JsonToXmlConverter`, `XmlToJsonConverter`, `CsvToXmlConverter`, `XmlToCsvConverter`, streaming/root limits | `JsonToXmlConverter`, `XmlToJsonConverter`, `CsvToXmlConverter`, `XmlToCsvConverter`, `EDI*` |
| 9 | `splitter-and-gather` | `GeneralSplitter` vs `IteratingSplitter` vs `IDoc` vs `ZipSplitter`, `Gather` + `Join`, `Aggregator` | `GeneralSplitter`, `Camel`, `IDoc`, `ZipSplitter`, `Gather`, `Aggregator` |
| 10 | `router-and-filter` | `ExclusiveGateway` (`XML` XPath vs `NonXML` Simple `=` not `==`), default route, `Filter` (`wrapContent` vs `xpathType`, `Nodelist` multi-root trap) | `ExclusiveGateway`, `GatewayRoute`, `Filter`, `XmlValidator`, `XmlModifier` |
| 11 | `multicast` | `Multicast` (parallel) vs `SequentialMulticast`, `Join` + `Gather`, branch isolation | `Multicast`, `SequentialMulticast`, `Join` |
| 12 | `local-integration-processes` | `LocalIntegrationProcess` (`directCall`), `NonLoopingProcess`, `LoopingProcess` (quoted Simple condition, `loopMaximum`) | `LocalIntegrationProcess`, `NonLoopingProcess`, `LoopingProcess` |
| 13 | `exception-subprocess` | `ErrorEventSubProcessTemplate`, `ErrorStartEvent`, `ErrorEndEvent` (fails MPL) vs `MessageEndEvent` (HTTP 200 COMPLETED) | `ErrorEventSubProcessTemplate`, `ErrorStartEvent`, `ErrorEndEvent`, `EscalationEndEvent` |
| 14 | `retry-and-error-handling` | JMS dead-letter/retry, `Persist`, `TerminateEndEvent`, HTTP/OData error propagation | `sap:JMS`, `Persist`, `TerminateEndEvent` |
| 15 | `performance-and-security` | Streaming vs DOM memory, payload limits, `ClientCertificate`/`RoleBased`, PKCS7/PGP/XMLDSig, `SimpleSignMessage` | `SimpleSignMessage`, `XMLDigital*`, `Pgp*`, `SignMessage`, `VerifySign` |
| 16 | `groovy-best-practices` | Groovy 2.4 (`v1`) vs Groovy 4 (`v2` under `script/v2/`, `groovy.xml.*`), `MessageLog`, `scriptCollection`, when Groovy is justified | `GroovyScript`, `JavaScript` |

---

## 5. Native-First Artifact Decision Engine (`packages/core/src/knowledge/decision-engine.ts`)

### Algorithm
Given a structured or natural-language task request (`intent`, optional `inputFormat`, `outputFormat`, `constraints`):

1. **Intent Classification & Normalization**:
   - Tokenize `intent` and match against a curated rule table of CPI integration capabilities (e.g., *header/property mutation*, *format conversion*, *payload filtering*, *splitting/batching*, *routing/branching*, *external lookup*, *mapping*, *error handling*, *cryptography/encoding*, *custom logic*).
2. **Native Candidate Evaluation**:
   - For each matched capability, look up candidate native CPI entries (linked to `cpi-catalog.json` + `adapter-fit.ts` constraints).
   - Evaluate **Suitability**:
     - **Suitable**: Native step handles the requirement directly (e.g., `Content Modifier` for static/XPath/Simple headers/properties; `JSON to XML Converter` + `Router` for JSON field routing; `Filter` for single-node XPath extraction).
     - **Conditionally Suitable / Caveat**: Native step works with known constraints (e.g., `Filter` with `Nodelist` requires wrapping before XML steps; `Send` only accepts one-way adapters like SFTP/JMS/AMQP/Mail/AS2, whereas `Request Reply` is required for HTTP/OData/SOAP/JDBC).
     - **Unsuitable**: Explain *specifically why* native steps fail (e.g., arbitrary JSON-to-JSON restructuring without intermediate XML, dynamic key-based JSON iteration, complex multi-field date/math algorithms not expressible in XSLT/Simple, custom HMAC/JWT signing).
3. **Native-First Policy Gate**:
   - **Rule**: Always return the highest-ranked native pattern first.
   - Only emit `useGroovy: true` with `groovyJustification` when **no** native step or combination (e.g., Converter + XSLT + Content Modifier) satisfies the requirement, or when native composition would cause unacceptable complexity/performance degradation (explicitly tagged as `recommendation`).
4. **Output**:
   - `recommendedPattern`: Ordered steps with `catalogKey`s and `iflow_edit` readiness.
   - `evaluatedNativeOptions`: List of `{ artifact, suitable: boolean, reason, limitations }`.
   - `groovyDecision`: `{ justified: boolean, reason, recommendedRuntime?: 'v2 (Groovy 4)' | 'v1 (Groovy 2.4)' }`.
   - `relevantKnowledgeIds`: IDs for follow-up lookup if deeper detail is needed.

---

## 6. Targeted Retrieval Design (`cpi_knowledge` & `cpi_recommend_pattern`)

To avoid dumping large Markdown files into the agent's context window:

1. **In-Memory Indexed Store**: Loaded lazily once from bundled JSON (`packages/core/knowledge/*.json`) into an inverted index (`domain`, `catalogKey`, `keywords`, `cname`).
2. **New MCP Tools** (in `packages/mcp-server/src/tools/knowledge.ts`, `readOnlyHint: true`):
   - **`cpi_knowledge`**:
     - Inputs: `query?: string`, `domain?: KnowledgeDomain`, `catalogKey?: string`, `includeExamples?: boolean` (default `true`), `maxEntries?: number` (default `3`).
     - Returns only the top-N matching `KnowledgeEntry` objects, with claims partitioned by `EpistemicStatus` and truncated/concise examples.
   - **`cpi_recommend_pattern`**:
     - Inputs: `task: string`, `inputFormat?: 'xml' | 'json' | 'csv' | 'edi' | 'text' | 'unknown'`, `outputFormat?: ...`, `context?: string`.
     - Runs the Native-First Decision Engine and returns the ranked native pattern, native suitability explanations, Groovy justification (if any), and only the top 1–2 relevant `KnowledgeEntry` summaries.

---

## 7. Implementation Plan (Once Approved)

1. **Step 1**: Define `packages/core/src/knowledge/types.ts` and Zod validation schema.
2. **Step 2**: Author curated JSON knowledge data in `packages/core/knowledge/` across all 16 domains, referencing official SAP docs and `KNOWN_LIMITATIONS.md`, mapping all 106 catalog entries.
3. **Step 3**: Implement `packages/core/src/knowledge/index.ts` (loader, index, targeted search/retrieval) and `decision-engine.ts` (native-first evaluator). Export from `packages/core/src/index.ts`.
4. **Step 4**: Implement `packages/mcp-server/src/tools/knowledge.ts` (`cpi_knowledge`, `cpi_recommend_pattern`) and register in `packages/mcp-server/src/index.ts`. Update `scripts/bundle.mjs` if needed so `knowledge/` assets are included in package/bundle checks.
5. **Step 5**: Add unit & scenario tests in `packages/core/test/knowledge.test.ts` and `packages/mcp-server/test/server.test.ts`, then run `npm test` and `npm run pack:check`.

---

## 8. Testing Strategy & CPI Scenario Test Cases

1. **Structural & Integrity Tests**:
   - Validate all `packages/core/knowledge/*.json` against the Zod schema.
   - Assert every `catalogKey` in knowledge entries exists in `cpi-catalog.json`, and **100% of the 106 catalog entries** are covered.
   - Assert every `KnowledgeClaim` has a valid `EpistemicStatus` and non-empty `basis`.
2. **Targeted Retrieval Tests**:
   - Querying `"filter"` returns `step.filter` (and `wrapContent` vs `xpathType` fact) without unrelated adapter docs.
   - Querying by `catalogKey` returns the exact linked entry.
3. **Native-First Decision Engine Scenario Tests**:
   - **Case 1 (HTTPS -> HTTP passthrough + header)**: Recommends `HTTPS` sender + `Content Modifier` + `Request Reply` (`HTTP`); rejects Groovy.
   - **Case 2 (JSON to XML conversion)**: Recommends `JSON to XML Converter`; rejects Groovy `JsonSlurper` + `MarkupBuilder`.
   - **Case 3 (Split XML array + OData lookup + Gather)**: Recommends `General Splitter` / `Iterating Splitter` -> `Request Reply` (`OData V2/V4`) -> `Gather`; explains `Send` cannot use `OData`.
   - **Case 4 (Content-based routing on XML/header)**: Recommends `Router` (`ExclusiveGateway`) with `XML` XPath or `NonXML` Simple `=` (warns against `==`).
   - **Case 5 (Error handling with custom HTTP 200 reply vs failed MPL)**: Recommends `Exception Subprocess` with `MessageEndEvent` vs `ErrorEndEvent` based on monitoring requirement.
   - **Case 6 (Reusable subflow / pagination)**: Recommends `Local Integration Process` + `Process Call` / `Looping Process Call` (with quoted Simple condition).
   - **Case 7 (Complex JSON-to-JSON transformation or custom crypto)**: Justifies `Groovy Script` v2 (`script/v2/`, `groovy.xml.*` / `JsonSlurper`) after evaluating native converters/XSLT.
4. **Backwards Compatibility**:
   - Run full existing test suite (`npm test`) and verify all 51 existing MCP tool schemas remain unchanged.

---

## 9. Official SAP Documentation Sources Required

To ground `documented_fact` claims during Phase 1 implementation:
1. **SAP Help Portal — Cloud Integration (SAP Integration Suite)**:
   - *Designing and Managing Integration Flows* (Integration Process, Local Integration Process, Exception Subprocess, Start/End Events, Timers)
   - *Define Content Modifier* (Headers, Exchange Properties, Message Body, `allowedHeaderList`, Camel Simple Expression Language)
   - *Define Router* & *Define Filter* (XPath, Value Types `Boolean`/`Integer`/`Node`/`Nodelist`/`String`, Non-XML Simple syntax)
   - *Define Splitter* (`General`, `Iterating`, `IDoc`, `Zip`, `PKCS#7/CMS`) & *Define Gather* / *Define Aggregator*
   - *Define Multicast* (`Parallel`, `Sequential`) & *Define Join*
   - *Define Request Reply*, *Send*, *Content Enricher*, *Poll Enrich* & *Process Call* / *Looping Process Call*
   - *Mapping* (*Message Mapping*, *XSLT Mapping*, *Converters*: JSON/XML, CSV/XML, EDI/XML)
   - *Security Elements* (*PKCS#7*, *PGP*, *XML Digital Signature*, *Simple Signer*, *Message Digest*)
   - *Adapters* (*HTTPS*, *HTTP*, *OData V2/V4*, *SOAP 1.x*, *SFTP*, *FTP*, *JMS*, *AMQP*, *Mail*, *IDoc*, *RFC*, *JDBC*, *ProcessDirect*, *AS2*)
   - *Scripting in Cloud Integration* (*Groovy SDK v1 vs v2*, *Message Processing Log*, *Script Collections*, *Design Guidelines*)
