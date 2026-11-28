import { z } from 'zod';

export const KNOWLEDGE_DOMAINS = [
  'fundamentals',
  'message-processing',
  'headers-and-properties',
  'adapters',
  'native-steps',
  'message-mapping',
  'xslt',
  'json-xml-conversion',
  'splitter-and-gather',
  'router-and-filter',
  'multicast',
  'local-integration-processes',
  'exception-subprocess',
  'retry-and-error-handling',
  'performance-and-security',
  'groovy-best-practices',
] as const;

export const KnowledgeDomainSchema = z.enum(KNOWLEDGE_DOMAINS);
export type KnowledgeDomain = z.infer<typeof KnowledgeDomainSchema>;

export const EpistemicStatusSchema = z.enum([
  'documented_fact',
  'measured_behavior',
  'recommendation',
  'unverified_assumption',
]);
export type EpistemicStatus = z.infer<typeof EpistemicStatusSchema>;

export const SapDocRefSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
  section: z.string().optional(),
  lastVerified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type SapDocRef = z.infer<typeof SapDocRefSchema>;

export const KnowledgeClaimSchema = z.object({
  id: z.string().min(1),
  statement: z.string().min(1),
  status: EpistemicStatusSchema,
  basis: z.string().min(1),
  docRef: SapDocRefSchema.optional(),
});
export type KnowledgeClaim = z.infer<typeof KnowledgeClaimSchema>;

export const ConfigRequirementSchema = z.object({
  settingKey: z.string().min(1),
  requirement: z.enum(['required', 'conditional', 'recommended']),
  description: z.string().min(1),
  validValues: z.array(z.string()).optional(),
  commonMistake: z.string().optional(),
});
export type ConfigRequirement = z.infer<typeof ConfigRequirementSchema>;

export const KnowledgeExampleSchema = z.object({
  title: z.string().min(1),
  scenario: z.string().min(1),
  iflowEditOps: z.array(z.record(z.string(), z.unknown())).optional(),
  snippet: z
    .object({
      language: z.enum(['xml', 'xsl', 'groovy', 'simple', 'xpath', 'json']),
      code: z.string().min(1),
    })
    .optional(),
});
export type KnowledgeExample = z.infer<typeof KnowledgeExampleSchema>;

export const KnowledgeEntrySchema = z.object({
  id: z.string().min(1),
  domain: KnowledgeDomainSchema,
  title: z.string().min(1),
  summary: z.string().min(1),
  keywords: z.array(z.string().min(1)).min(1),
  catalogKeys: z.array(z.string()),
  claims: z.array(KnowledgeClaimSchema).min(1),
  configRequirements: z.array(ConfigRequirementSchema),
  limitations: z.array(z.string()),
  nativeAlternatives: z.array(z.string()).optional(),
  examples: z.array(KnowledgeExampleSchema),
  docRefs: z.array(SapDocRefSchema),
});
export type KnowledgeEntry = z.infer<typeof KnowledgeEntrySchema>;

export const KnowledgeBaseSchema = z.object({
  format: z.literal(1),
  version: z.string().min(1),
  entries: z.array(KnowledgeEntrySchema).min(1),
});
export type KnowledgeBase = z.infer<typeof KnowledgeBaseSchema>;

export interface PartitionedClaims {
  documentedFacts: KnowledgeClaim[];
  measuredBehaviors: KnowledgeClaim[];
  recommendations: KnowledgeClaim[];
  unverifiedAssumptions: KnowledgeClaim[];
}

export interface KnowledgeQuery {
  query?: string;
  domain?: KnowledgeDomain;
  catalogKey?: string;
  includeExamples?: boolean;
  maxEntries?: number;
}

export interface KnowledgeSlice {
  id: string;
  domain: KnowledgeDomain;
  title: string;
  summary: string;
  catalogKeys: string[];
  claims: PartitionedClaims;
  configRequirements: ConfigRequirement[];
  limitations: string[];
  nativeAlternatives?: string[];
  examples?: KnowledgeExample[];
  docRefs: SapDocRef[];
}

export interface NativeEvaluation {
  artifact: string;
  catalogKey?: string;
  suitable: boolean;
  suitability: 'suitable' | 'conditional' | 'unsuitable';
  reason: string;
  limitations: string[];
}

export interface PatternRecommendation {
  task: string;
  matchedCapabilities: string[];
  recommendedPattern: {
    summary: string;
    steps: Array<{
      role: string;
      artifact: string;
      catalogKey?: string;
      notes: string;
    }>;
  };
  evaluatedNativeOptions: NativeEvaluation[];
  groovyDecision: {
    justified: boolean;
    reason: string;
    recommendedRuntime?: 'v2 (Groovy 4)' | 'v1 (Groovy 2.4)';
    constraints?: string[];
  };
  relevantKnowledge: KnowledgeSlice[];
}
