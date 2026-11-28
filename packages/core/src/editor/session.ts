import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { loadCatalog } from '../catalog.js';
import { applyEdits, type EditEffects, type EditOp } from '../iflow/batch.js';
import { diffIflows } from '../iflow/diff.js';
import { describe, parseIflw, serializeIflw } from '../iflow/model.js';
import { DEPLOY_CHECKS, validate, type Issue } from '../iflow/validate.js';
import { inspectDocumentForPreview, type PreviewSnapshot } from '../preview/inspector.js';
import { locateIflow, type LocatedIflow } from '../workspace.js';

export interface EditHistoryEntry {
  index: number;
  timestamp: string;
  kind: 'edit' | 'undo' | 'redo' | 'save';
  summary: string;
  operations?: string[];
  changes: string[];
}

export interface EditorState extends PreviewSnapshot {
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  diff: string[];
  history: EditHistoryEntry[];
}

export class EditorSession {
  readonly located: LocatedIflow;
  readonly workspaceRoot: string;
  private baselineXml: string;
  private currentXml: string;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private history: EditHistoryEntry[] = [];

  constructor(iflowTarget: string, workspaceRoot: string) {
    this.workspaceRoot = workspaceRoot;
    this.located = locateIflow(iflowTarget, workspaceRoot);
    this.baselineXml = readFileSync(this.located.iflwPath, 'utf8');
    this.currentXml = this.baselineXml;
  }

  get dirty(): boolean {
    return this.currentXml !== this.baselineXml;
  }

  private blockingIssues(doc: ReturnType<typeof parseIflw>, baselineDoc?: ReturnType<typeof parseIflw>): Issue[] {
    const known = baselineDoc
      ? new Set(validate(baselineDoc, this.located).map((i) => `${i.code} ${i.msg}`))
      : new Set<string>();
    return validate(doc, this.located).filter(
      (i) => !known.has(`${i.code} ${i.msg}`) && i.severity === 'error' && i.code !== 'MISSING_RESOURCE' && !DEPLOY_CHECKS.has(i.code),
    );
  }

  apply(ops: EditOp[], summary?: string): EditorState {
    if (!ops.length) throw new Error('at least one EditOp is required');
    const before = parseIflw(this.currentXml);
    const doc = parseIflw(this.currentXml);
    const effects: EditEffects = { params: [] };
    const opLogs = applyEdits(doc, ops, loadCatalog(), effects);
    if (effects.params.length && !this.located.dir) {
      throw new Error('a timer schedule requires an iFlow folder, not a loose .iflw file');
    }

    const blocking = this.blockingIssues(doc, before);
    if (blocking.length) {
      throw new Error(`edit rejected (rolled back): ${blocking.map((i) => `${i.code} ${i.msg}`).join('; ')}`);
    }

    const nextXml = serializeIflw(doc);
    const changes = diffIflows(describe(before, { maxLen: 0 }), describe(doc, { maxLen: 0 }), { docA: before, docB: doc });

    this.undoStack.push(this.currentXml);
    this.redoStack = [];
    this.currentXml = nextXml;
    this.history.push({
      index: this.history.length + 1,
      timestamp: new Date().toISOString(),
      kind: 'edit',
      summary: summary ?? opLogs.join('; '),
      operations: opLogs,
      changes,
    });

    return this.state();
  }

  undo(): EditorState {
    const prev = this.undoStack.pop();
    if (prev === undefined) throw new Error('nothing to undo');
    const before = parseIflw(this.currentXml);
    const after = parseIflw(prev);
    const changes = diffIflows(describe(before, { maxLen: 0 }), describe(after, { maxLen: 0 }), { docA: before, docB: after });
    this.redoStack.push(this.currentXml);
    this.currentXml = prev;
    this.history.push({
      index: this.history.length + 1,
      timestamp: new Date().toISOString(),
      kind: 'undo',
      summary: 'Undo last edit',
      changes,
    });
    return this.state();
  }

  redo(): EditorState {
    const next = this.redoStack.pop();
    if (next === undefined) throw new Error('nothing to redo');
    const before = parseIflw(this.currentXml);
    const after = parseIflw(next);
    const changes = diffIflows(describe(before, { maxLen: 0 }), describe(after, { maxLen: 0 }), { docA: before, docB: after });
    this.undoStack.push(this.currentXml);
    this.currentXml = next;
    this.history.push({
      index: this.history.length + 1,
      timestamp: new Date().toISOString(),
      kind: 'redo',
      summary: 'Redo edit',
      changes,
    });
    return this.state();
  }

  save(): EditorState {
    const doc = parseIflw(this.currentXml);
    const blocking = this.blockingIssues(doc);
    if (blocking.length) {
      throw new Error(`cannot save: validation errors present:\n${blocking.map((i) => `  ${i.code} ${i.msg}`).join('\n')}`);
    }
    writeFileSync(this.located.iflwPath, this.currentXml, 'utf8');
    const baseDoc = parseIflw(this.baselineXml);
    const changes = diffIflows(describe(baseDoc, { maxLen: 0 }), describe(doc, { maxLen: 0 }), { docA: baseDoc, docB: doc });
    this.baselineXml = this.currentXml;
    this.history.push({
      index: this.history.length + 1,
      timestamp: new Date().toISOString(),
      kind: 'save',
      summary: `Saved locally to ${relative(this.workspaceRoot, this.located.iflwPath)}`,
      changes,
    });
    return this.state();
  }

  reloadFromDisk(): EditorState {
    const diskXml = readFileSync(this.located.iflwPath, 'utf8');
    this.baselineXml = diskXml;
    this.currentXml = diskXml;
    this.undoStack = [];
    this.redoStack = [];
    return this.state();
  }

  state(): EditorState {
    const baseDoc = parseIflw(this.baselineXml);
    const curDoc = parseIflw(this.currentXml);
    const snap = inspectDocumentForPreview(curDoc, this.currentXml, this.located.iflwPath, this.workspaceRoot, this.located);
    const diff = diffIflows(describe(baseDoc, { maxLen: 0 }), snap.model, { docA: baseDoc, docB: curDoc });
    return {
      ...snap,
      dirty: this.dirty,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      diff,
      history: [...this.history],
    };
  }
}
