export function renderPreviewHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SAP CPI Local iFlow Preview &amp; Editor</title>
  <link rel="stylesheet" href="https://unpkg.com/bpmn-js@17.11.1/dist/assets/diagram-js.css" />
  <style>
    :root {
      --bg: #0f172a; --panel: #1e293b; --border: #334155; --text: #f8fafc;
      --muted: #94a3b8; --accent: #38bdf8; --err: #ef4444; --warn: #f59e0b; --ok: #22c55e;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); height: 100vh; display: flex; flex-direction: column; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 10px 16px; background: var(--panel); border-bottom: 1px solid var(--border); gap: 12px; flex-wrap: wrap; }
    header .title { font-weight: 600; font-size: 14px; display: flex; align-items: center; gap: 10px; }
    header .badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #0284c7; color: #fff; }
    header .dirty-badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--warn); color: #0f172a; font-weight: 600; display: none; }
    header .status { font-size: 12px; color: var(--muted); display: flex; align-items: center; gap: 8px; }
    main { flex: 1; display: grid; grid-template-columns: 1fr 410px; min-height: 0; }
    #canvas { position: relative; background: #ffffff; color: #0f172a; overflow: auto; }
    #fallback-svg { width: 100%; height: 100%; display: block; }
    aside { background: var(--panel); border-left: 1px solid var(--border); display: flex; flex-direction: column; min-height: 0; }
    .tabs { display: flex; border-bottom: 1px solid var(--border); }
    .tab { flex: 1; padding: 8px 4px; text-align: center; font-size: 12px; cursor: pointer; background: transparent; color: var(--muted); border: none; border-bottom: 2px solid transparent; }
    .tab.active { color: var(--text); border-bottom-color: var(--accent); font-weight: 600; }
    .panel-body { flex: 1; overflow-y: auto; padding: 14px; font-size: 13px; }
    h3 { margin: 0 0 8px; font-size: 14px; color: var(--accent); }
    .kv { display: grid; grid-template-columns: 115px 1fr; gap: 4px 8px; margin-bottom: 12px; font-size: 12px; }
    .kv .k { color: var(--muted); word-break: break-word; }
    .kv .v { word-break: break-word; font-family: ui-monospace, monospace; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 11px; }
    th, td { border: 1px solid var(--border); padding: 4px 6px; text-align: left; word-break: break-word; }
    th { background: #0f172a; color: var(--muted); }
    .issue { padding: 8px; border-radius: 6px; margin-bottom: 8px; font-size: 12px; border-left: 3px solid; background: rgba(15,23,42,0.6); }
    .issue.error { border-color: var(--err); }
    .issue.warning { border-color: var(--warn); }
    .btn { background: #334155; color: var(--text); border: 1px solid #475569; padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 12px; }
    .btn:hover:not(:disabled) { background: #475569; }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn.primary { background: #0284c7; border-color: #0369a1; }
    .btn.danger { background: #991b1b; border-color: #7f1d1d; }
    .edit-box { border: 1px solid var(--border); border-radius: 6px; padding: 10px; margin-top: 12px; background: rgba(15,23,42,0.45); }
    .edit-row { display: flex; gap: 6px; margin-bottom: 8px; align-items: center; }
    input, select { background: #0f172a; color: var(--text); border: 1px solid var(--border); border-radius: 4px; padding: 5px 8px; font-size: 12px; width: 100%; }
    #error-banner { display: none; background: #7f1d1d; color: #fecaca; padding: 8px 16px; font-size: 12px; border-bottom: 1px solid var(--err); }
    pre.diff { background: #0f172a; padding: 8px; border-radius: 4px; font-size: 11px; overflow-x: auto; white-space: pre-wrap; }
    pre.code-preview { background: #0f172a; border: 1px solid var(--border); padding: 10px; border-radius: 6px; font-size: 11px; line-height: 1.45; max-height: 360px; overflow: auto; white-space: pre; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; margin: 6px 0 12px; }
  </style>
</head>
<body>
  <header>
    <div class="title">
      <span>SAP CPI Local iFlow Preview</span>
      <span class="badge" id="file-label">Loading...</span>
      <span class="dirty-badge" id="dirty-badge">Unsaved changes</span>
    </div>
    <div class="status">
      <span id="renderer-label"></span>
      <span id="validation-summary"></span>
      <button class="btn" id="undo-btn" disabled>Undo</button>
      <button class="btn" id="redo-btn" disabled>Redo</button>
      <button class="btn primary" id="save-btn" disabled>Save Locally</button>
      <button class="btn" id="fit-btn">Fit</button>
      <button class="btn" id="refresh-btn">Reload</button>
    </div>
  </header>
  <div id="error-banner"></div>
  <main>
    <div id="canvas"></div>
    <aside>
      <div class="tabs">
        <button class="tab active" data-tab="props">Properties</button>
        <button class="tab" data-tab="issues">Validation (<span id="issue-count">0</span>)</button>
        <button class="tab" data-tab="diff">Diff &amp; History</button>
        <button class="tab" data-tab="params">Params</button>
      </div>
      <div class="panel-body" id="panel-body">Select any step, adapter, gateway, or process on the diagram.</div>
    </aside>
  </main>

  <script src="https://unpkg.com/bpmn-js@17.11.1/dist/bpmn-navigated-viewer.production.min.js"></script>
  <script>
    let snapshot = null;
    let viewer = null;
    let selectedId = null;
    let activeTab = 'props';

    const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

    function showError(msg) {
      const b = document.getElementById('error-banner');
      if (!msg) { b.style.display = 'none'; b.textContent = ''; return; }
      b.style.display = 'block';
      b.textContent = 'Edit error (previous valid state preserved): ' + msg;
    }

    async function postJson(path, body) {
      showError('');
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || 'Operation failed');
        return null;
      }
      await applySnapshot(data);
      return data;
    }

    document.querySelectorAll('.tab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeTab = btn.dataset.tab;
        renderSidebar();
      });
    });

    function renderConfigValue(val) {
      if (Array.isArray(val)) {
        if (!val.length) return '<em>(empty)</em>';
        const cols = Array.isArray(val[0]) ? val[0].map((_, i) => '#' + (i+1)) : Object.keys(val[0]);
        return '<table><thead><tr>' + cols.map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
          val.map(r => '<tr>' + (Array.isArray(r) ? r : cols.map(c => r[c] ?? '')).map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') +
          '</tbody></table>';
      }
      if (val && typeof val === 'object') {
        return '<div class="kv">' + Object.entries(val).map(([k, v]) => '<div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div>').join('') + '</div>';
      }
      return '<span class="v">' + esc(val) + '</span>';
    }

    function renderEditControls(el) {
      let html = '<div class="edit-box"><h3>Safe Edit</h3>';
      html += '<div class="edit-row"><input id="edit-rename" value="' + esc(el.name) + '" placeholder="Name"/><button class="btn" id="btn-rename">Rename</button></div>';

      if (el.kind === 'Enricher') {
        html += '<div style="margin-top:8px;font-size:12px;color:var(--muted)">Add/Update Header or Property</div>';
        html += '<div class="edit-row"><select id="cm-kind"><option value="headers">Header</option><option value="properties">Property</option></select><input id="cm-name" placeholder="Name"/></div>';
        html += '<div class="edit-row"><select id="cm-type"><option value="constant">constant</option><option value="expression">expression</option><option value="xpath">xpath</option><option value="header">header</option><option value="property">property</option></select><input id="cm-val" placeholder="Value"/><button class="btn primary" id="btn-cm-set">Set</button></div>';
      }

      if (el.category === 'flow' && el.condition !== undefined) {
        html += '<div class="edit-row"><input id="edit-cond" value="' + esc(el.condition) + '" placeholder="Route condition"/><button class="btn primary" id="btn-cond">Set Condition</button></div>';
      }

      if (el.kind === 'GeneralSplitter' || el.kind === 'Camel') {
        const curExpr = (el.config && el.config.splitExprValue) || '';
        html += '<div class="edit-row"><input id="edit-split" value="' + esc(curExpr) + '" placeholder="Splitter XPath"/><button class="btn primary" id="btn-split">Set XPath</button></div>';
      }

      if (el.category === 'step' || el.category === 'gateway') {
        html += '<div class="edit-row"><select id="ins-type"><option value="Content Modifier">Content Modifier</option><option value="JSON to XML Converter">JSON to XML Converter</option><option value="XML to JSON Converter">XML to JSON Converter</option><option value="Filter">Filter</option><option value="General Splitter">General Splitter</option><option value="Gather">Gather</option></select><button class="btn" id="btn-insert">Insert After</button></div>';
        if (el.category === 'step') {
          html += '<div class="edit-row"><button class="btn danger" id="btn-remove">Remove Step</button></div>';
        }
      }

      html += '</div>';
      return html;
    }

    function wireEditControls(el) {
      const btnRename = document.getElementById('btn-rename');
      if (btnRename) btnRename.onclick = () => postJson('/api/edit', { operations: [{ op: 'rename', element: el.id, name: document.getElementById('edit-rename').value }] });

      const btnCm = document.getElementById('btn-cm-set');
      if (btnCm) btnCm.onclick = () => {
        const op = document.getElementById('cm-kind').value;
        const name = document.getElementById('cm-name').value.trim();
        const type = document.getElementById('cm-type').value;
        const value = document.getElementById('cm-val').value;
        if (name) postJson('/api/edit', { operations: [{ op, step: el.id, set: [{ name, type, value }] }] });
      };

      const btnCond = document.getElementById('btn-cond');
      if (btnCond) btnCond.onclick = () => postJson('/api/edit', { operations: [{ op: 'set_route', route: el.id, condition: document.getElementById('edit-cond').value }] });

      const btnSplit = document.getElementById('btn-split');
      if (btnSplit) btnSplit.onclick = () => postJson('/api/edit', { operations: [{ op: 'set', element: el.id, settings: { splitExprValue: document.getElementById('edit-split').value } }] });

      const btnInsert = document.getElementById('btn-insert');
      if (btnInsert) btnInsert.onclick = () => {
        const type = document.getElementById('ins-type').value;
        const extra = type === 'Filter' ? { expression: '/Root/Item' } : type === 'General Splitter' ? { settings: { splitExprValue: '/Root/Item' } } : {};
        postJson('/api/edit', { operations: [{ op: 'insert_step', after: el.id, type, ...extra }] });
      };

      const btnRemove = document.getElementById('btn-remove');
      if (btnRemove) btnRemove.onclick = () => postJson('/api/edit', { operations: [{ op: 'remove_step', step: el.id }] }).then((d) => { if (d) selectedId = null; });
    }

    function renderSidebar() {
      const body = document.getElementById('panel-body');
      if (!snapshot) return;
      if (activeTab === 'issues') {
        if (!snapshot.issues.length) { body.innerHTML = '<p style="color:var(--ok)">No structural or deploy-check issues found.</p>'; return; }
        body.innerHTML = snapshot.issues.map(i =>
          '<div class="issue ' + esc(i.severity) + '"><strong>[' + esc(i.severity.toUpperCase()) + '] ' + esc(i.code) + '</strong><div>' + esc(i.msg) + '</div></div>'
        ).join('');
        return;
      }
      if (activeTab === 'diff') {
        const diffLines = snapshot.diff || [];
        const hist = snapshot.history || [];
        body.innerHTML = '<h3>Model-Level Diff (Unsaved)</h3>' +
          '<pre class="diff">' + esc(diffLines.length ? diffLines.join('\\n') : 'No unsaved model changes.') + '</pre>' +
          '<h3>Change History (' + hist.length + ')</h3>' +
          (hist.length ? hist.slice().reverse().map(h => '<div class="issue"><strong>#' + h.index + ' [' + esc(h.kind) + ']</strong><div>' + esc(h.summary) + '</div></div>').join('') : '<p>No edits in this session yet.</p>');
        return;
      }
      if (activeTab === 'params') {
        const params = snapshot.model.externalizedParameters || [];
        body.innerHTML = '<h3>Externalized Parameters (' + params.length + ')</h3>' +
          (params.length ? '<ul>' + params.map(p => '<li><code>{{' + esc(p) + '}}</code></li>').join('') + '</ul>' : '<p>No {{parameters}} referenced in this iFlow.</p>');
        return;
      }
      const el = selectedId ? snapshot.elements[selectedId] : null;
      if (!el) {
        body.innerHTML = '<h3>Integration Flow</h3><div class="kv">' +
          '<div class="k">Processes</div><div class="v">' + snapshot.model.processes.length + '</div>' +
          '<div class="k">Participants</div><div class="v">' + snapshot.model.participants.length + '</div>' +
          '<div class="k">Adapters</div><div class="v">' + snapshot.model.adapters.length + '</div>' +
          '</div><p style="color:var(--muted)">Click any step, adapter, or route on the canvas to inspect and edit.</p>';
        return;
      }
      let html = '<h3>' + (el.no ? '#' + el.no + ' ' : '') + esc(el.name) + '</h3>';
      html += '<div class="kv">';
      html += '<div class="k">ID</div><div class="v">' + esc(el.id) + '</div>';
      html += '<div class="k">Category</div><div class="v">' + esc(el.category) + '</div>';
      if (el.kind) html += '<div class="k">Kind</div><div class="v">' + esc(el.kind) + '</div>';
      if (el.adapter) html += '<div class="k">Adapter</div><div class="v">' + esc(el.adapter) + ' (' + esc(el.direction || '') + ')</div>';
      if (el.version) html += '<div class="k">Version</div><div class="v">' + esc(el.version) + '</div>';
      if (el.condition !== undefined) html += '<div class="k">Condition</div><div class="v">' + esc(el.condition || '(default)') + '</div>';
      html += '</div>';
      if (el.config && Object.keys(el.config).length) {
        html += '<h3>Configuration</h3>';
        for (const [k, v] of Object.entries(el.config)) {
          html += '<div style="margin-bottom:8px"><div style="color:var(--muted);font-size:11px">' + esc(k) + '</div>' + renderConfigValue(v) + '</div>';
        }
      }
      const connectedAdapters = Object.values(snapshot.elements).filter(
        a => a.category === 'adapter' && (a.from === el.id || a.to === el.id)
      );
      if (connectedAdapters.length) {
        html += '<h3>Connected Adapter' + (connectedAdapters.length > 1 ? 's' : '') + '</h3>';
        for (const a of connectedAdapters) {
          html += '<div class="edit-box" style="margin-top:6px;margin-bottom:10px">';
          html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><strong>' + esc(a.name || a.id) + '</strong>';
          html += '<button class="btn select-el-btn" data-select-id="' + esc(a.id) + '">Inspect Adapter</button></div>';
          html += '<div class="kv" style="margin-bottom:0">';
          if (a.config && a.config.address) html += '<div class="k">Address</div><div class="v">' + esc(a.config.address) + '</div>';
          if (a.config && a.config.urlPath) html += '<div class="k">URL Path</div><div class="v">' + esc(a.config.urlPath) + '</div>';
          if (a.config && a.config.operation) html += '<div class="k">Operation</div><div class="v">' + esc(a.config.operation) + '</div>';
          if (a.config && a.config.resourcePath) html += '<div class="k">Resource Path</div><div class="v">' + esc(a.config.resourcePath) + '</div>';
          if (a.config && a.config.queryOptions) html += '<div class="k">Query Options</div><div class="v">' + esc(a.config.queryOptions) + '</div>';
          html += '</div></div>';
        }
      }
      let resourcePath = null;
      let resourceLabel = 'Resource Source';
      if (el.config && el.config.script) {
        resourcePath = el.config.script.startsWith('script/') ? el.config.script : 'script/' + el.config.script;
        resourceLabel = 'Script Source (' + el.config.script + ')';
      } else if (el.config && el.config.xsd) {
        resourcePath = el.config.xsd.replace(/^\\/+/, '');
        resourceLabel = 'XSD Schema (' + el.config.xsd + ')';
      } else if (el.config && (el.config.mappingpath || el.config.mappinguri)) {
        const rawMap = el.config.mappingpath || el.config.mappinguri;
        resourcePath = String(rawMap).replace(/^\\/+/, '');
        resourceLabel = 'Mapping Source (' + rawMap + ')';
      }
      if (resourcePath) {
        html += '<h3>' + esc(resourceLabel) + '</h3><pre class="code-preview" id="resource-code">Loading...</pre>';
      }
      html += renderEditControls(el);
      body.innerHTML = html;
      wireEditControls(el);
      body.querySelectorAll('.select-el-btn').forEach(btn => {
        btn.onclick = () => {
          selectedId = btn.getAttribute('data-select-id');
          renderPanel();
          if (typeof renderFallback === 'function' && snapshot && !window.bpmnViewer) renderFallback();
        };
      });
      if (resourcePath) {
        const codeEl = document.getElementById('resource-code');
        fetch('/api/resource?path=' + encodeURIComponent(resourcePath))
          .then(r => r.json())
          .then(d => {
            if (!codeEl) return;
            codeEl.textContent = d.content !== undefined ? d.content : ('Error: ' + (d.error || 'Unable to load resource'));
          })
          .catch(e => {
            if (codeEl) codeEl.textContent = 'Error loading resource: ' + e.message;
          });
      }
    }

    function renderFallbackSvg(rawXml) {
      document.getElementById('renderer-label').textContent = 'Renderer: Built-in BPMN-DI SVG';
      const parser = new DOMParser();
      const xml = parser.parseFromString(rawXml, 'text/xml');
      const shapes = Array.from(xml.getElementsByTagName('*')).filter(n => n.localName === 'BPMNShape');
      const edges = Array.from(xml.getElementsByTagName('*')).filter(n => n.localName === 'BPMNEdge');
      let maxX = 900, maxY = 500;
      const shapeItems = shapes.map(s => {
        const b = Array.from(s.getElementsByTagName('*')).find(n => n.localName === 'Bounds');
        if (!b) return null;
        const id = s.getAttribute('bpmnElement');
        const x = Number(b.getAttribute('x') || 0), y = Number(b.getAttribute('y') || 0);
        const w = Number(b.getAttribute('width') || 100), h = Number(b.getAttribute('height') || 60);
        maxX = Math.max(maxX, x + w + 80); maxY = Math.max(maxY, y + h + 80);
        return { id, x, y, w, h };
      }).filter(Boolean);

      const svgParts = ['<svg id="fallback-svg" viewBox="0 0 ' + maxX + ' ' + maxY + '" xmlns="http://www.w3.org/2000/svg">'];
      svgParts.push('<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/></marker></defs>');
      for (const s of shapeItems) {
        const meta = snapshot.elements[s.id] || { name: s.id, category: 'step' };
        const isPool = meta.category === 'process' || meta.category === 'subprocess';
        const isParticipant = meta.category === 'participant';
        const fill = isPool ? '#f8fafc' : isParticipant ? '#e2e8f0' : meta.category === 'gateway' ? '#fef3c7' : meta.category === 'event' ? '#dcfce7' : '#e0f2fe';
        const stroke = s.id === selectedId ? '#0284c7' : isPool ? '#64748b' : '#0284c7';
        svgParts.push('<g data-el="' + esc(s.id) + '" style="cursor:pointer">');
        svgParts.push('<rect x="' + s.x + '" y="' + s.y + '" width="' + s.w + '" height="' + s.h + '" rx="6" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (s.id === selectedId ? '3' : '1.5') + '"/>');
        svgParts.push('<text x="' + (s.x + s.w/2) + '" y="' + (isPool ? s.y + 18 : s.y + s.h/2 + 4) + '" text-anchor="middle" font-size="11" fill="#0f172a">' + esc((meta.no ? '#' + meta.no + ' ' : '') + meta.name) + '</text>');
        svgParts.push('</g>');
      }
      for (const e of edges) {
        const id = e.getAttribute('bpmnElement');
        const pts = Array.from(e.getElementsByTagName('*')).filter(n => n.localName === 'waypoint').map(w => w.getAttribute('x') + ',' + w.getAttribute('y'));
        if (pts.length >= 2) {
          svgParts.push('<polyline data-el="' + esc(id) + '" points="' + pts.join(' ') + '" fill="none" stroke="#475569" stroke-width="1.5" marker-end="url(#arrow)" style="cursor:pointer"/>');
        }
      }
      svgParts.push('</svg>');
      const canvas = document.getElementById('canvas');
      canvas.innerHTML = svgParts.join('');
      canvas.querySelectorAll('[data-el]').forEach(node => {
        node.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectedId = node.getAttribute('data-el');
          renderSidebar();
        });
      });
    }

    async function applySnapshot(data) {
      snapshot = data;
      document.getElementById('file-label').textContent = snapshot.file;
      document.getElementById('dirty-badge').style.display = snapshot.dirty ? 'inline-block' : 'none';
      document.getElementById('undo-btn').disabled = !snapshot.canUndo;
      document.getElementById('redo-btn').disabled = !snapshot.canRedo;
      document.getElementById('save-btn').disabled = !snapshot.dirty;
      const errs = snapshot.issues.filter(i => i.severity === 'error').length;
      const warns = snapshot.issues.filter(i => i.severity === 'warning').length;
      document.getElementById('issue-count').textContent = String(snapshot.issues.length);
      document.getElementById('validation-summary').textContent = errs + ' errors, ' + warns + ' warnings';

      if (window.BpmnJS) {
        document.getElementById('renderer-label').textContent = 'Renderer: bpmn-js';
        if (!viewer) {
          viewer = new window.BpmnJS({ container: '#canvas' });
          viewer.on('element.click', (ev) => {
            selectedId = ev.element && ev.element.id ? ev.element.id : null;
            renderSidebar();
          });
        }
        try {
          await viewer.importXML(snapshot.rawXml);
          viewer.get('canvas').zoom('fit-viewport');
        } catch (err) {
          renderFallbackSvg(snapshot.rawXml);
        }
      } else {
        renderFallbackSvg(snapshot.rawXml);
      }
      renderSidebar();
    }

    async function loadPreview() {
      const res = await fetch('/api/preview');
      await applySnapshot(await res.json());
    }

    document.getElementById('undo-btn').addEventListener('click', () => postJson('/api/undo'));
    document.getElementById('redo-btn').addEventListener('click', () => postJson('/api/redo'));
    document.getElementById('save-btn').addEventListener('click', () => postJson('/api/save'));
    document.getElementById('refresh-btn').addEventListener('click', () => postJson('/api/reload'));
    document.getElementById('fit-btn').addEventListener('click', () => {
      if (viewer) viewer.get('canvas').zoom('fit-viewport');
    });

    const evt = new EventSource('/api/events');
    evt.addEventListener('reload', () => loadPreview());
    loadPreview();
  </script>
</body>
</html>`;
}
