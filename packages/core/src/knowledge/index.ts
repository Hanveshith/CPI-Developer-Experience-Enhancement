import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  KnowledgeBaseSchema,
  type KnowledgeClaim,
  type KnowledgeEntry,
  type KnowledgeQuery,
  type KnowledgeSlice,
  type PartitionedClaims,
} from './types.js';

export * from './types.js';

export function partitionClaims(claims: KnowledgeClaim[]): PartitionedClaims {
  return {
    documentedFacts: claims.filter((c) => c.status === 'documented_fact'),
    measuredBehaviors: claims.filter((c) => c.status === 'measured_behavior'),
    recommendations: claims.filter((c) => c.status === 'recommendation'),
    unverifiedAssumptions: claims.filter((c) => c.status === 'unverified_assumption'),
  };
}

export function toKnowledgeSlice(entry: KnowledgeEntry, includeExamples = true): KnowledgeSlice {
  return {
    id: entry.id,
    domain: entry.domain,
    title: entry.title,
    summary: entry.summary,
    catalogKeys: entry.catalogKeys,
    claims: partitionClaims(entry.claims),
    configRequirements: entry.configRequirements,
    limitations: entry.limitations,
    ...(entry.nativeAlternatives ? { nativeAlternatives: entry.nativeAlternatives } : {}),
    ...(includeExamples ? { examples: entry.examples } : {}),
    docRefs: entry.docRefs,
  };
}

export class KnowledgeIndex {
  readonly entries: KnowledgeEntry[];
  private readonly byId: Map<string, KnowledgeEntry>;
  private readonly byCatalogKey: Map<string, KnowledgeEntry[]>;

  constructor(entries: KnowledgeEntry[]) {
    this.entries = entries;
    this.byId = new Map();
    this.byCatalogKey = new Map();
    for (const e of entries) {
      if (this.byId.has(e.id)) throw new Error(`duplicate knowledge entry id: ${e.id}`);
      this.byId.set(e.id, e);
      for (const key of e.catalogKeys) {
        const list = this.byCatalogKey.get(key) ?? [];
        list.push(e);
        this.byCatalogKey.set(key, list);
      }
    }
  }

  get(id: string): KnowledgeEntry | undefined {
    return this.byId.get(id);
  }

  byCatalog(catalogKey: string): KnowledgeEntry[] {
    return this.byCatalogKey.get(catalogKey) ?? [];
  }

  search({ query, domain, catalogKey, includeExamples = true, maxEntries = 3 }: KnowledgeQuery): KnowledgeSlice[] {
    let candidates = catalogKey ? this.byCatalog(catalogKey) : this.entries;
    if (domain) candidates = candidates.filter((e) => e.domain === domain);

    if (query?.trim()) {
      const tokens = query
        .toLowerCase()
        .split(/[\s:/_.-]+/)
        .filter(Boolean);
      const scored = candidates
        .map((e) => {
          const titleL = e.title.toLowerCase();
          const summaryL = e.summary.toLowerCase();
          const kw = e.keywords.map((k) => k.toLowerCase());
          const keys = e.catalogKeys.join(' ').toLowerCase();
          let score = 0;
          for (const t of tokens) {
            if (kw.some((k) => k === t)) score += 6;
            else if (kw.some((k) => k.includes(t))) score += 4;
            if (titleL.includes(t)) score += 4;
            if (keys.includes(t)) score += 3;
            if (summaryL.includes(t)) score += 2;
            if (e.claims.some((c) => c.statement.toLowerCase().includes(t))) score += 1;
          }
          return { entry: e, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      candidates = scored.map((x) => x.entry);
    }

    return candidates.slice(0, Math.max(1, maxEntries)).map((e) => toKnowledgeSlice(e, includeExamples));
  }
}

export function loadKnowledgeFromDir(dir: string): KnowledgeIndex {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (!files.length) throw new Error(`no knowledge JSON files found in ${dir}`);
  const all: KnowledgeEntry[] = [];
  for (const f of files) {
    const raw = JSON.parse(readFileSync(join(dir, f), 'utf8')) as unknown;
    const parsed = KnowledgeBaseSchema.parse(raw);
    all.push(...parsed.entries);
  }
  return new KnowledgeIndex(all);
}
