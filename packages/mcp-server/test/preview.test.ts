import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectIflowForPreview } from '@cpi-saper-dev-mcp/core';
import { startPreviewServer } from '../dist/preview-server/server.js';

const FIXTURES = join(import.meta.dirname, '..', '..', 'core', 'test', 'fixtures');

test('preview inspector and HTTP server serve .iflw snapshot without tenant connection', async () => {
  const snap = inspectIflowForPreview('sample-after', FIXTURES);
  assert.ok(snap.rawXml.includes('ifl:property'));
  assert.ok(snap.model.processes.length >= 1);
  assert.ok(snap.model.adapters.length >= 2);
  assert.ok(Object.keys(snap.elements).length >= 5);

  const handle = await startPreviewServer('sample-after', FIXTURES, 0);
  try {
    const htmlRes = await fetch(`${handle.url}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('SAP CPI Local iFlow Preview'));
    assert.ok(html.includes('bpmn-navigated-viewer'));

    const apiRes = await fetch(`${handle.url}/api/preview`);
    assert.equal(apiRes.status, 200);
    const json = (await apiRes.json()) as { rawXml: string; elements: Record<string, unknown> };
    assert.ok(json.rawXml.includes('Aggregate IP data'));
    assert.ok(Object.keys(json.elements).length >= 5);
  } finally {
    await handle.close();
  }
});

test('lightweight local editor endpoints support edit, undo, redo, error recovery, and local save', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cpi-editor-http-'));
  cpSync(join(FIXTURES, 'empty'), join(root, 'Pkg', 'EditFlow'), { recursive: true });
  const handle = await startPreviewServer('EditFlow', root, 0);
  try {
    // 1. Insert step
    const editRes = await fetch(`${handle.url}/api/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operations: [{ op: 'insert_step', after: 'StartEvent_2', type: 'Content Modifier', name: 'My CM' }] }),
    });
    assert.equal(editRes.status, 200);
    const s1 = (await editRes.json()) as { dirty: boolean; canUndo: boolean; diff: string[] };
    assert.equal(s1.dirty, true);
    assert.equal(s1.canUndo, true);
    assert.ok(s1.diff.length > 0);

    // 2. Invalid edit returns 400 and preserves previous state
    const badRes = await fetch(`${handle.url}/api/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operations: [{ op: 'rename', element: 'MISSING_STEP', name: 'X' }] }),
    });
    assert.equal(badRes.status, 400);

    // 3. Undo & Redo
    const undoRes = await fetch(`${handle.url}/api/undo`, { method: 'POST' });
    assert.equal(undoRes.status, 200);
    const u = (await undoRes.json()) as { canRedo: boolean };
    assert.equal(u.canRedo, true);

    const redoRes = await fetch(`${handle.url}/api/redo`, { method: 'POST' });
    assert.equal(redoRes.status, 200);

    // 4. Save locally
    const saveRes = await fetch(`${handle.url}/api/save`, { method: 'POST' });
    assert.equal(saveRes.status, 200);
    const saved = (await saveRes.json()) as { dirty: boolean };
    assert.equal(saved.dirty, false);
  } finally {
    await handle.close();
    rmSync(root, { recursive: true, force: true });
  }
});
