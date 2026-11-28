import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { describe, type Container, type IflowModel, type Step } from '../iflow/model.js';
import { validate, type Issue } from '../iflow/validate.js';
import { locateIflow, readIflow } from '../workspace.js';

export interface PreviewElementMeta {
  id: string;
  category: 'process' | 'participant' | 'adapter' | 'step' | 'gateway' | 'event' | 'subprocess' | 'flow';
  name: string;
  bpmn?: string;
  kind?: string;
  version?: string;
  no?: number;
  direction?: string;
  adapter?: string;
  from?: string;
  to?: string;
  condition?: string;
  config?: Record<string, unknown>;
}

export interface PreviewSnapshot {
  file: string;
  iflwPath: string;
  dir?: string;
  rawXml: string;
  model: IflowModel;
  issues: Issue[];
  elements: Record<string, PreviewElementMeta>;
}

function buildElementIndex(model: IflowModel): Record<string, PreviewElementMeta> {
  const out: Record<string, PreviewElementMeta> = {};

  for (const p of model.participants) {
    out[p.id] = {
      id: p.id,
      category: 'participant',
      name: p.name || p.id,
      kind: p.type,
    };
  }

  for (const a of model.adapters) {
    out[a.id] = {
      id: a.id,
      category: 'adapter',
      name: a.name || a.adapter || a.id,
      ...(a.adapter ? { adapter: a.adapter } : {}),
      ...(a.direction ? { direction: a.direction } : {}),
      ...(a.version ? { version: a.version } : {}),
      from: a.from,
      to: a.to,
      config: a.config,
    };
  }

  const walk = (c: Container) => {
    for (const s of c.steps) {
      const category: PreviewElementMeta['category'] =
        s.bpmn === 'subProcess'
          ? 'subprocess'
          : s.bpmn.endsWith('Gateway')
            ? 'gateway'
            : s.bpmn.endsWith('Event')
              ? 'event'
              : 'step';
      out[s.id] = {
        id: s.id,
        category,
        name: s.name || s.kind || s.id,
        bpmn: s.bpmn,
        ...(s.kind ? { kind: s.kind } : {}),
        ...(s.version ? { version: s.version } : {}),
        ...(s.no !== undefined ? { no: s.no } : {}),
        ...(s.config ? { config: s.config } : {}),
      };
      if (s.steps) walk(s as Step & Container);
    }
    for (const f of c.flows) {
      out[f.id] = {
        id: f.id,
        category: 'flow',
        name: f.name || f.id,
        from: f.from,
        to: f.to,
        ...(f.condition ? { condition: f.condition } : {}),
      };
    }
  };

  for (const proc of model.processes) {
    out[proc.id] = {
      id: proc.id,
      category: 'process',
      name: proc.name || proc.id,
      ...(proc.kind ? { kind: proc.kind } : {}),
    };
    walk(proc);
  }

  return out;
}

export function inspectDocumentForPreview(
  doc: ReturnType<typeof readIflow>,
  rawXml: string,
  iflwPath: string,
  workspaceRoot: string,
  located?: { dir?: string; resourceFiles?: Set<string>; declaredParameters?: Set<string> },
): PreviewSnapshot {
  const model = describe(doc, { maxLen: 0 });
  const issues = validate(doc, located);
  return {
    file: relative(workspaceRoot, iflwPath),
    iflwPath,
    ...(located?.dir ? { dir: located.dir } : {}),
    rawXml,
    model,
    issues,
    elements: buildElementIndex(model),
  };
}

export function inspectIflowForPreview(iflowTarget: string, workspaceRoot: string): PreviewSnapshot {
  const located = locateIflow(iflowTarget, workspaceRoot);
  const rawXml = readFileSync(located.iflwPath, 'utf8');
  const doc = readIflow(located);
  return inspectDocumentForPreview(doc, rawXml, located.iflwPath, workspaceRoot, located);
}
