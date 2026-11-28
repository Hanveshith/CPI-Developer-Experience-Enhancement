import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog, loadKnowledge, recommendPattern } from '../dist/index.js';

test('knowledge base covers all 106 catalog entries with valid keys', () => {
  const catalog = loadCatalog();
  const knowledge = loadKnowledge();
  const catalogKeys = new Set(Object.keys(catalog.entries));
  const covered = new Set<string>();

  for (const entry of knowledge.entries) {
    for (const key of entry.catalogKeys) {
      assert.ok(catalogKeys.has(key), `unknown catalogKey "${key}" in knowledge entry "${entry.id}"`);
      covered.add(key);
    }
  }

  const missing = [...catalogKeys].filter((k) => !covered.has(k));
  assert.deepEqual(missing, [], `catalog entries not covered by knowledge base: ${missing.join(', ')}`);
  assert.equal(covered.size, 106);
});

test('knowledge search returns targeted slices with partitioned claims', () => {
  const knowledge = loadKnowledge();
  const results = knowledge.search({ query: 'filter wrapContent', maxEntries: 2 });
  assert.ok(results.length >= 1 && results.length <= 2);
  const filterEntry = results.find((r) => r.id === 'cpi.routing.router-and-filter');
  assert.ok(filterEntry, 'expected router-and-filter entry');
  assert.ok(filterEntry.claims.measuredBehaviors.some((c) => c.statement.includes('wrapContent')));

  const byKey = knowledge.search({ catalogKey: 'ctype::FlowstepVariant/cname::Enricher' });
  assert.equal(byKey.length, 1);
  assert.equal(byKey[0]!.id, 'cpi.headers-properties.content-modifier');
});

test('decision engine: native-first recommendations for core CPI scenarios', () => {
  const knowledge = loadKnowledge();

  // 1. JSON to XML
  const jsonToXml = recommendPattern(knowledge, { task: 'Convert inbound JSON payload to XML', inputFormat: 'json', outputFormat: 'xml' });
  assert.equal(jsonToXml.groovyDecision.justified, false);
  assert.ok(jsonToXml.recommendedPattern.steps.some((s) => s.artifact === 'JSON to XML Converter'));

  // 2. Splitter + Gather
  const split = recommendPattern(knowledge, { task: 'Split XML order with multiple records and gather responses' });
  assert.equal(split.groovyDecision.justified, false);
  assert.ok(split.recommendedPattern.steps.some((s) => s.artifact === 'General Splitter'));
  assert.ok(split.recommendedPattern.steps.some((s) => s.artifact === 'Gather'));

  // 3. Router
  const router = recommendPattern(knowledge, { task: 'Route orders based on region condition' });
  assert.equal(router.groovyDecision.justified, false);
  assert.ok(router.recommendedPattern.steps.some((s) => s.artifact === 'Router'));

  // 4. Request-Reply with OData
  const odata = recommendPattern(knowledge, { task: 'Call SAP OData V2 service with Request-Reply' });
  assert.equal(odata.groovyDecision.justified, false);
  assert.ok(odata.recommendedPattern.steps.some((s) => s.artifact === 'Request Reply'));
  assert.ok(odata.evaluatedNativeOptions.some((o) => o.artifact === 'Send' && !o.suitable));

  // 5. Exception Subprocess
  const exc = recommendPattern(knowledge, { task: 'Handle exception and return structured error reply' });
  assert.equal(exc.groovyDecision.justified, false);
  assert.ok(exc.recommendedPattern.steps.some((s) => s.artifact === 'Exception Subprocess'));

  // 6. Local Integration Process / Loop
  const lip = recommendPattern(knowledge, { task: 'Paginate OData results using a reusable local subprocess loop' });
  assert.equal(lip.groovyDecision.justified, false);
  assert.ok(lip.recommendedPattern.steps.some((s) => s.artifact === 'Local Integration Process'));

  // 7. Justified Groovy v2 (JSON-to-JSON / custom HMAC)
  const groovy = recommendPattern(knowledge, { task: 'Restructure complex JSON to JSON and compute custom HMAC signature', inputFormat: 'json', outputFormat: 'json' });
  assert.equal(groovy.groovyDecision.justified, true);
  assert.equal(groovy.groovyDecision.recommendedRuntime, 'v2 (Groovy 4)');

  // 8. XML-to-XML / OData $batch without Groovy -> XSLT Mapping (not Splitter or Groovy)
  const xsltBatch = recommendPattern(knowledge, {
    task: 'Build OData V2 $batch XML payload from validated XML request and Batch GET response XML without Groovy script',
    inputFormat: 'xml',
    outputFormat: 'xml',
  });
  assert.equal(xsltBatch.groovyDecision.justified, false);
  assert.ok(xsltBatch.recommendedPattern.steps.some((s) => s.artifact === 'XSLT Mapping'));
  assert.ok(!xsltBatch.matchedCapabilities.includes('split-and-gather'));
  assert.ok(!xsltBatch.matchedCapabilities.includes('complex-custom-logic-or-json-to-json'));
});
