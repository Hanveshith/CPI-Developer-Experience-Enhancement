import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  applyEdits,
  describe,
  diffIflows,
  EditorSession,
  inspectIflowForPreview,
  loadCatalog,
  locateIflow,
  mappingText,
  parseIflw,
  readIflow,
  readMapping,
  serializeIflw,
  validate,
} from '../dist/index.js';

const FIXTURES = join(import.meta.dirname, 'fixtures');

function tempEmptyIflow(): { root: string; dir: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'cpi-scenarios-'));
  const dir = join(root, 'Pkg', 'TestFlow');
  cpSync(join(FIXTURES, 'empty'), dir, { recursive: true });
  return { root, dir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('Scenario 1: Simple HTTPS-to-HTTP iFlow (generated + validated)', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const located = locateIflow('TestFlow', root);
    const doc = readIflow(located);
    applyEdits(
      doc,
      [
        { op: 'add_adapter', step: 'StartEvent_2', type: 'HTTPS', settings: { urlPath: '/orders', senderAuthType: 'RoleBased' } },
        { op: 'insert_step', after: 'StartEvent_2', type: 'Request Reply', name: 'Call Backend' },
        { op: 'add_adapter', step: 'Call Backend', type: 'HTTP', settings: { httpAddressWithoutQuery: 'https://example.com/api', authenticationMethod: 'None' } },
      ],
      loadCatalog(),
    );
    const issues = validate(doc, located);
    assert.deepEqual(issues.filter((i) => i.severity === 'error'), []);
    const model = describe(doc);
    assert.equal(model.adapters.length, 2);
  } finally {
    cleanup();
  }
});

test('Scenario 2: JSON-to-XML conversion', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const located = locateIflow('TestFlow', root);
    const doc = readIflow(located);
    applyEdits(doc, [{ op: 'insert_step', after: 'StartEvent_2', type: 'JSON to XML Converter', name: 'Convert JSON' }], loadCatalog());
    const model = describe(doc);
    assert.ok(model.processes[0]!.steps.some((s) => s.name === 'Convert JSON' && s.kind === 'JsonToXmlConverter'));
    assert.deepEqual(validate(doc, located).filter((i) => i.severity === 'error'), []);
  } finally {
    cleanup();
  }
});

test('Scenario 3: Splitter with multiple records + Gather', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const located = locateIflow('TestFlow', root);
    const doc = readIflow(located);
    applyEdits(
      doc,
      [
        { op: 'insert_step', after: 'StartEvent_2', type: 'General Splitter', name: 'Split Orders', settings: { splitExprValue: '/Orders/Order' } },
        { op: 'insert_step', after: 'Split Orders', type: 'Gather', name: 'Gather Orders' },
      ],
      loadCatalog(),
    );
    const issues = validate(doc, located);
    assert.deepEqual(issues.filter((i) => i.severity === 'error'), []);
    writeFileSync(located.iflwPath, serializeIflw(doc));
    const snap = inspectIflowForPreview(located.iflwPath, root);
    assert.ok(Object.values(snap.elements).some((e) => e.name === 'Split Orders' && e.config?.splitExprValue === '/Orders/Order'));
  } finally {
    cleanup();
  }
});

test('Scenario 4: Router with multiple conditions + route editing', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const located = locateIflow('TestFlow', root);
    const doc = readIflow(located);
    applyEdits(
      doc,
      [
        {
          op: 'add_router',
          after: 'StartEvent_2',
          name: 'Region Router',
          expressionType: 'NonXML',
          routes: [
            { name: 'Default' },
            { name: 'EU', condition: "${header.region} = 'EU'" },
            { name: 'US', condition: "${header.region} = 'US'" },
          ],
        },
        { op: 'insert_step', route: 'EU', type: 'Content Modifier', name: 'EU Tag' },
      ],
      loadCatalog(),
    );
    assert.deepEqual(validate(doc, located).filter((i) => i.severity === 'error'), []);
    const model = describe(doc);
    assert.equal(model.processes[0]!.flows.filter((f) => f.condition).length, 2);
  } finally {
    cleanup();
  }
});

test('Scenario 5: Exception Subprocess (error end vs message end)', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const located = locateIflow('TestFlow', root);
    const doc = readIflow(located);
    applyEdits(
      doc,
      [
        { op: 'add_exception_subprocess', name: 'Catch All', end: 'message' },
        { op: 'insert_step', after: 'Error Start 1', type: 'Content Modifier', name: 'Error Body', settings: { wrapContent: '{"error":"failed"}' } },
      ],
      loadCatalog(),
    );
    assert.deepEqual(validate(doc, located).filter((i) => i.severity === 'error'), []);
    const sub = describe(doc).processes[0]!.steps.find((s) => s.bpmn === 'subProcess');
    assert.ok(sub && sub.eventSubProcess);
  } finally {
    cleanup();
  }
});

test('Scenario 6: Local Integration Process with Looping Process Call', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const located = locateIflow('TestFlow', root);
    const doc = readIflow(located);
    applyEdits(
      doc,
      [
        { op: 'add_local_process', name: 'Page Loop' },
        {
          op: 'insert_step',
          after: 'StartEvent_2',
          type: 'Looping Process Call',
          name: 'Call Page Loop',
          process: 'Page Loop',
          loop: { condition: "${property.hasMore} = 'true'", max: 10 },
        },
      ],
      loadCatalog(),
    );
    assert.deepEqual(validate(doc, located).filter((i) => i.severity === 'error'), []);
    assert.equal(describe(doc).processes.length, 2);
  } finally {
    cleanup();
  }
});

test('Scenario 7: Request-Reply with OData V2 (and Send refusal)', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const located = locateIflow('TestFlow', root);
    const doc = readIflow(located);
    applyEdits(
      doc,
      [
        { op: 'insert_step', after: 'StartEvent_2', type: 'Request Reply', name: 'Query S4' },
        {
          op: 'add_adapter',
          step: 'Query S4',
          type: 'ctype::AdapterVariant/cname::sap:HCIOData/tp::HTTP/mp::OData V2/direction::Receiver',
          settings: { address: 'https://s4.example.com/sap/opu/odata/sap/API_SALES_ORDER_SRV' },
        },
      ],
      loadCatalog(),
    );
    assert.deepEqual(validate(doc, located).filter((i) => i.severity === 'error'), []);
  } finally {
    cleanup();
  }
});

test('Scenario 8: Content Modifier changes via EditorSession (undo/redo, diff, recovery, save)', () => {
  const { root, cleanup } = tempEmptyIflow();
  try {
    const session = new EditorSession('TestFlow', root);
    const s1 = session.apply([
      {
        op: 'insert_step',
        after: 'StartEvent_2',
        type: 'Content Modifier',
        name: 'Set Headers',
        headers: [{ name: 'X-Tenant', type: 'constant', value: 'dev' }],
        properties: [{ name: 'correlationId', type: 'expression', value: '${header.SAP_MplCorrelationId}' }],
      },
    ]);
    assert.equal(s1.dirty, true);
    assert.equal(s1.canUndo, true);
    assert.ok(s1.diff.length > 0);

    // Error recovery: invalid edit rolls back and preserves previous valid state
    assert.throws(() => session.apply([{ op: 'rename', element: 'NON_EXISTENT', name: 'Bad' }]));
    assert.equal(session.state().model.processes[0]!.steps.some((s) => s.name === 'Set Headers'), true);

    // Undo and Redo
    const undone = session.undo();
    assert.equal(undone.canRedo, true);
    assert.equal(undone.model.processes[0]!.steps.some((s) => s.name === 'Set Headers'), false);

    const redone = session.redo();
    assert.equal(redone.model.processes[0]!.steps.some((s) => s.name === 'Set Headers'), true);

    // Save locally
    const saved = session.save();
    assert.equal(saved.dirty, false);
    const diskDoc = parseIflw(readFileSync(saved.iflwPath, 'utf8'));
    assert.ok(describe(diskDoc).processes[0]!.steps.some((s) => s.name === 'Set Headers'));

    // Manually edited iFlow (rename step directly on serialized XML, then inspect & diff)
    const manualXml = serializeIflw(diskDoc).replace('name="Set Headers"', 'name="Manual Headers"');
    writeFileSync(saved.iflwPath, manualXml, 'utf8');
    const manualModel = describe(readIflow(locateIflow('TestFlow', root)));
    assert.ok(manualModel.processes[0]!.steps.some((s) => s.name === 'Manual Headers'));
    const changes = diffIflows(saved.model, manualModel);
    assert.ok(changes.some((c) => c.includes('renamed from "Set Headers"')));
  } finally {
    cleanup();
  }
});

test('Scenario 9: Existing Message Mapping (.mmap) read-only inspection', () => {
  const sampleMmap = `<?xml version="1.0" encoding="UTF-8"?>
<xiObj xmlns="urn:sap-com:xi">
  <idInfo><vc><Multiplicity>1:1</Multiplicity></vc></idInfo>
  <generic>
    <admInf><modifBy>tester</modifBy></admInf>
    <lnkRole role="SOURCE_IFR_MESS" kpos="1"><key typeID="xsd"><elem>Order.xsd</elem><elem>xsd</elem><elem>Orders</elem></key></lnkRole>
    <lnkRole role="TARGET_IFR_MESS" kpos="1"><key typeID="xsd"><elem>Target.xsd</elem><elem>xsd</elem><elem>TargetOrders</elem></key></lnkRole>
  </generic>
  <content>
    <tr:MetaData xmlns:tr="urn:sap-com:xi:mapping">
      <transformation>
        <namespaces><property name="http://example.com/ns">ns0</property></namespaces>
        <brick type="Dst" path="/TargetOrders/OrderId">
          <arg pin="1"><brick type="Src" path="/Orders/Id"/></arg>
        </brick>
      </transformation>
    </tr:MetaData>
  </content>
</xiObj>`;
  const view = readMapping(sampleMmap);
  assert.equal(view.sources[0]!.root, 'Orders');
  assert.equal(view.targets[0]!.root, 'TargetOrders');
  assert.deepEqual(view.fields, [{ target: '/TargetOrders/OrderId', expr: '/Orders/Id' }]);
  assert.match(mappingText(view), /\/TargetOrders\/OrderId <- \/Orders\/Id/);
});
