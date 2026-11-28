import { relative } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { inspectIflowForPreview } from '@cpi-saper-dev-mcp/core';
import { context } from '../context.js';
import { startPreviewServer, type PreviewServerHandle } from '../preview-server/server.js';
import { toolError, toolResult } from '../result.js';

let activePreview: PreviewServerHandle | undefined;

export function registerPreviewTools(server: McpServer) {
  server.registerTool(
    'iflow_preview',
    {
      title: 'Local Graphical iFlow Preview',
      description:
        'Start, inspect, or stop a local browser-based graphical preview for a local .iflw file (no tenant connection required). ' +
        'Renders integration processes, local integration processes, exception subprocesses, senders/receivers, native steps, ' +
        'and branches with a click-to-inspect properties panel and live reload on local file changes.',
      inputSchema: {
        action: z.enum(['start', 'stop', 'status']).default('start'),
        iflow: z.string().optional().describe('Local iFlow (Id, folder, or .iflw path); required for action "start"'),
        port: z.number().int().min(0).max(65535).default(0).describe('Localhost port (0 for automatic)'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ action, iflow, port }) => {
      try {
        if (action === 'status') {
          return toolResult(
            activePreview
              ? { running: true, url: activePreview.url, iflow: activePreview.iflow, file: activePreview.iflwPath }
              : { running: false },
          );
        }
        if (action === 'stop') {
          if (!activePreview) return toolResult({ stopped: false, message: 'no preview server is running' });
          const url = activePreview.url;
          await activePreview.close();
          activePreview = undefined;
          return toolResult({ stopped: true, url });
        }
        if (!iflow) throw new Error('"iflow" is required when action is "start"');
        const ctx = await context(server);
        if (activePreview) {
          await activePreview.close();
          activePreview = undefined;
        }
        activePreview = await startPreviewServer(iflow, ctx.workspace.root, port);
        const snap = inspectIflowForPreview(iflow, ctx.workspace.root);
        return toolResult({
          running: true,
          url: activePreview.url,
          file: relative(ctx.workspace.root, snap.iflwPath),
          processes: snap.model.processes.length,
          adapters: snap.model.adapters.length,
          errors: snap.issues.filter((i) => i.severity === 'error').length,
          warnings: snap.issues.filter((i) => i.severity === 'warning').length,
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
