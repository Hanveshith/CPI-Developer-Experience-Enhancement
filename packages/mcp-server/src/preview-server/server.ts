import { existsSync, readFileSync, statSync, watch, type FSWatcher } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join, resolve, sep } from 'node:path';
import { EditorSession, type EditOp } from '@cpi-saper-dev-mcp/core';
import { renderPreviewHtml } from './ui.js';

export interface PreviewServerHandle {
  url: string;
  port: number;
  iflow: string;
  iflwPath: string;
  close: () => Promise<void>;
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export async function startPreviewServer(
  iflowTarget: string,
  workspaceRoot: string,
  port = 0,
): Promise<PreviewServerHandle> {
  const session = new EditorSession(iflowTarget, workspaceRoot);
  const initial = session.state();
  const clients = new Set<ServerResponse>();
  const watchers: FSWatcher[] = [];

  let timer: NodeJS.Timeout | undefined;
  const broadcastReload = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!session.dirty) {
        try {
          session.reloadFromDisk();
        } catch {
          /* ignore transient read errors while another process writes */
        }
      }
      for (const res of clients) {
        try {
          res.write('event: reload\ndata: {}\n\n');
        } catch {
          clients.delete(res);
        }
      }
    }, 120);
  };

  const watchFile = (filePath: string) => {
    if (!existsSync(filePath)) return;
    try {
      watchers.push(watch(filePath, () => broadcastReload()));
    } catch {
      /* ignore watch failures */
    }
  };

  watchFile(initial.iflwPath);
  if (initial.dir) {
    watchFile(join(initial.dir, 'src', 'main', 'resources', 'parameters.prop'));
    watchFile(join(initial.dir, 'src', 'main', 'resources', 'parameters.propdef'));
  }

  const server: Server = createServer(async (req, res) => {
    const url = (req.url ?? '/').split('?')[0];
    try {
      if (req.method === 'GET' && url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderPreviewHtml());
        return;
      }
      if (req.method === 'GET' && url === '/api/preview') {
        sendJson(res, 200, session.state());
        return;
      }
      if (req.method === 'GET' && url === '/api/resource') {
        const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
        const rel = (reqUrl.searchParams.get('path') ?? '').replace(/^\/+/, '');
        if (!rel || !initial.dir) {
          sendJson(res, 400, { error: 'Missing resource path or iFlow directory' });
          return;
        }
        const resourcesRoot = resolve(initial.dir, 'src', 'main', 'resources');
        const target = resolve(resourcesRoot, rel);
        if (!target.startsWith(resourcesRoot + sep) || !existsSync(target) || !statSync(target).isFile()) {
          sendJson(res, 404, { error: `Resource not found: ${rel}` });
          return;
        }
        sendJson(res, 200, { path: rel, content: readFileSync(target, 'utf8') });
        return;
      }
      if (req.method === 'POST' && url === '/api/edit') {
        const body = await readJsonBody(req);
        const ops = Array.isArray(body.operations) ? (body.operations as EditOp[]) : [];
        const summary = typeof body.summary === 'string' ? body.summary : undefined;
        sendJson(res, 200, session.apply(ops, summary));
        return;
      }
      if (req.method === 'POST' && url === '/api/undo') {
        sendJson(res, 200, session.undo());
        return;
      }
      if (req.method === 'POST' && url === '/api/redo') {
        sendJson(res, 200, session.redo());
        return;
      }
      if (req.method === 'POST' && url === '/api/save') {
        sendJson(res, 200, session.save());
        return;
      }
      if (req.method === 'POST' && url === '/api/reload') {
        sendJson(res, 200, session.reloadFromDisk());
        return;
      }
      if (req.method === 'GET' && url === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(':\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (e) {
      sendJson(res, 400, { error: (e as Error).message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const baseUrl = `http://127.0.0.1:${actualPort}`;

  return {
    url: baseUrl,
    port: actualPort,
    iflow: iflowTarget,
    iflwPath: initial.iflwPath,
    close: async () => {
      clearTimeout(timer);
      for (const w of watchers) w.close();
      for (const c of clients) c.end();
      clients.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
