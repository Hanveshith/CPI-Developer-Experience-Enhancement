import { fileURLToPath } from 'node:url';
import { loadKnowledgeFromDir, type KnowledgeIndex } from './knowledge/index.js';

export * from './knowledge/index.js';
export * from './knowledge/decision-engine.js';

export const BUNDLED_KNOWLEDGE_DIR = fileURLToPath(new URL('../knowledge', import.meta.url));

let cachedIndex: KnowledgeIndex | undefined;

export function loadKnowledge(dir: string = BUNDLED_KNOWLEDGE_DIR): KnowledgeIndex {
  if (dir === BUNDLED_KNOWLEDGE_DIR) {
    cachedIndex ??= loadKnowledgeFromDir(dir);
    return cachedIndex;
  }
  return loadKnowledgeFromDir(dir);
}
