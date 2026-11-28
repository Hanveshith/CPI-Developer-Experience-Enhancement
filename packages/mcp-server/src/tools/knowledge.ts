import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { KNOWLEDGE_DOMAINS, loadKnowledge, recommendPattern } from '@cpi-saper-dev-mcp/core';
import { toolError, toolResult } from '../result.js';

export function registerKnowledgeTools(server: McpServer) {
  server.registerTool(
    'cpi_knowledge',
    {
      title: 'Query SAP CPI Knowledge Engine',
      description:
        'Retrieve targeted SAP Cloud Integration (CPI) knowledge for a specific domain, search query, or catalog key. ' +
        'Explicitly separates SAP-documented facts, empirically measured tenant behaviors, engineering recommendations, ' +
        'and unverified assumptions, with configuration requirements and iflow_edit examples.',
      inputSchema: {
        query: z.string().optional().describe('Search terms (e.g. "filter", "splitter", "odata", "groovy v2")'),
        domain: z.enum(KNOWLEDGE_DOMAINS).optional().describe('Filter by one of the 16 CPI knowledge domains'),
        catalogKey: z.string().optional().describe('Exact catalog key from templates_list (e.g. "ctype::FlowstepVariant/cname::Enricher")'),
        includeExamples: z.boolean().default(true).describe('Include iflow_edit / code examples'),
        maxEntries: z.number().int().min(1).max(10).default(3).describe('Maximum number of matching knowledge entries to return'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, domain, catalogKey, includeExamples, maxEntries }) => {
      try {
        const index = loadKnowledge();
        const results = index.search({
          ...(query !== undefined ? { query } : {}),
          ...(domain !== undefined ? { domain } : {}),
          ...(catalogKey !== undefined ? { catalogKey } : {}),
          includeExamples,
          maxEntries,
        });
        return toolResult({ count: results.length, entries: results });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'cpi_recommend_pattern',
    {
      title: 'Native-First CPI Pattern Decision Engine',
      description:
        'Evaluate native SAP CPI artifacts before generating Groovy scripts. Returns the recommended native pattern, ' +
        'suitability evaluation of standard CPI steps/adapters, whether Groovy is justified (with runtime guidance if so), ' +
        'and relevant knowledge slices.',
      inputSchema: {
        task: z.string().describe('Integration requirement or transformation task to evaluate'),
        inputFormat: z.enum(['xml', 'json', 'csv', 'edi', 'text', 'unknown']).default('unknown'),
        outputFormat: z.enum(['xml', 'json', 'csv', 'edi', 'text', 'unknown']).default('unknown'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ task, inputFormat, outputFormat }) => {
      try {
        const index = loadKnowledge();
        const recommendation = recommendPattern(index, { task, inputFormat, outputFormat });
        return toolResult({ ...recommendation });
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
