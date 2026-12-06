/**
 * Notes + Chat isolation GUI test (ASCII only).
 *
 * Boots vite + electron against an isolated profile and a mock OpenAI server,
 * then proves in the REAL interface:
 *   - Chat is offered only read_notes/save_note, its system prompt is the
 *     note-tool prompt, and a hallucinated create_story_entry is refused
 *     without writing a story row;
 *   - the plan reply is captured as a note linked to that chat;
 *   - the Chat header opens Notes filtered to the chat, and the linked note
 *     opens the chat again;
 *   - Agent is offered the full story-tool registry, so the isolation is a
 *     scope, not a missing feature.
 * Export/import buttons are mounted here; their parsing lives in the headless
 * notes suite because a native save dialog cannot be driven over CDP.
 *
 * Run: node scripts/notes-gui-test.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronExe = require('electron');
const PROJ = path.resolve(import.meta.dirname, '..');

let failures = 0;
const check = (name, cond, detail = '') => {
  if (cond) console.log('  PASS: ' + name);
  else { failures++; console.error('  FAIL: ' + name + ' ' + detail); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, timeoutMs, label) {
  const t0 = Date.now();
  let lastErr = '';
  while (Date.now() - t0 < timeoutMs) {
    try { if (await fn()) return; } catch (e) { lastErr = String(e.message || e).slice(0, 120); }
    await sleep(250);
  }
  throw new Error('timeout: ' + label + (lastErr ? ' (last: ' + lastErr + ')' : ''));
}
function withTimeout(p, ms, label) {
  return Promise.race([
    p,
    sleep(ms).then(() => { throw new Error('eval timeout after ' + ms + 'ms: ' + label); })
  ]);
}

// ---------- mock provider: records the tools each turn was offered ----------
const requests = [];
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'mock-notes' }] }));
    return;
  }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let parsed;
      try { parsed = JSON.parse(body); } catch { res.writeHead(400); res.end('{}'); return; }
      const msgs = parsed.messages || [];
      const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
      const lastUserText = typeof lastUser?.content === 'string' ? lastUser.content : '';
      const tools = (parsed.tools || []).map((t) => t?.function?.name).filter(Boolean);
      requests.push({
        tools,
        hasToolMsg: msgs.some((m) => m.role === 'tool'),
        lastUser: lastUserText,
        system: String(msgs[0]?.content || '')
      });
      if (parsed.stream === false) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const write = (o) => res.write('data: ' + JSON.stringify(o) + '\n\n');
      // Chat asks for a story tool by name. The main process must refuse it,
      // and the follow-up round must still produce a normal reply.
      if (/ISOLATION/.test(lastUserText) && !msgs.some((m) => m.role === 'tool')) {
        write({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_notes_1', type: 'function', function: { name: 'create_story_entry', arguments: '' } }] }, finish_reason: null }] });
        write({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify({ kind: 'character', title: 'Should Not Exist', content: 'blocked' }) } }] }, finish_reason: null }] });
        write({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] });
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      // The Agent starts with no mode; let the model switch itself on, then
      // prove the transcript carries the Write divider.
      if (/AGENT_MODE/.test(lastUserText) && !msgs.some((m) => m.role === 'tool')) {
        write({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_mode_1', type: 'function', function: { name: 'set_mode', arguments: JSON.stringify({ mode: 'write', reason: 'Draft the scene now' }) } }] }, finish_reason: null }] });
        write({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] });
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      const text = /AGENT_TOOLS/.test(lastUserText)
        ? 'Agent keeps the full tool set.'
        : /AGENT_MODE/.test(lastUserText)
          ? 'Agent switched itself into Write.'
          : 'Chat stayed inside its note tools.';
      write({ choices: [{ delta: { content: text }, finish_reason: null }] });
      write({ choices: [{ delta: {}, finish_reason: 'stop' }] });
      res.write('data: [DONE]\n\n');
      res.end();
    });
    return;
  }
  res.writeHead(404);
  res.end('{}');
});

// ------------------------------- CDP (same lifecycle discipline as gui-test) --
async function connectCdp(port) {
  let list = [];
  const findAppPage = () => list.find((t) => t.type === 'page' && /^http:\/\/localhost:5173/.test(t.url));
  for (let i = 0; i < 80; i++) {
    try { list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch { /* not ready */ }
    if (findAppPage()) break;
    await sleep(250);
  }
  const page = findAppPage();
  if (!page) throw new Error('no app page target after polling');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); });
  let msgId = 0;
  const pending = new Map();
  let dead = false;
  ws.onclose = () => {
    dead = true;
    for (const [, p] of pending) p.rej(new Error('CDP connection closed'));
    pending.clear();
  };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.rej(new Error(JSON.stringify(msg.error).slice(0, 200))) : p.res(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    if (dead) return rej(new Error('CDP closed'));
    const id = ++msgId; pending.set(id, { res, rej });
    try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { rej(e); }
  });
  return {
    async evalJS(expr) {
      const r = await withTimeout(
        send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }),
        15000, expr.slice(0, 80)
      );
      if (r.exceptionDetails) throw new Error('page error: ' + String(r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
      return r.result?.value;
    },
    async shot(name) {
      try {
        const dir = path.join(PROJ, '.tmp-shots', 'v1.3.5');
        fs.mkdirSync(dir, { recursive: true });
        await withTimeout(send('Page.enable'), 5000, 'Page.enable').catch(() => {});
        const r = await withTimeout(send('Page.captureScreenshot', { format: 'png', fromSurface: true }), 12000, 'screenshot');
        fs.writeFileSync(path.join(dir, name), Buffer.from(r.data, 'base64'));
        console.log('  shot: .tmp-shots/v1.3.5/' + name);
      } catch (e) {
        // Screenshot capture is best-effort: a slow frame must not hide a pass.
        console.log('  shot skipped: ' + String(e.message || e).slice(0, 120));
      }
    },
    close: () => { try { ws.close(); } catch { /* already closed */ } }
  };
}

const setReactArea = `(function(el,val){var p=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value');p.set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));})`;
// null = this chat inherits the desk defaults; [] = explicit none.
const activeChatCategoriesExpr = `(function(){
  var s=window.useData.getState();
  var c=s.chats.find(function(x){return x.id===s.activeChatId;});
  var raw=c?c.tool_categories:null;
  if(raw===null||raw===undefined||raw==='') return null;
  try { return JSON.parse(raw); } catch(e) { return raw; }
})()`;
const setReactInput = `(function(el,val){var p=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value');p.set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));})`;

/** Warm Vite's module graph so Electron's first paint is not a 30s transform. */
async function prewarmVite(base) {
  const origin = new URL(base).origin;
  const seen = new Set();
  const queue = ['/src/main.tsx'];
  const workers = Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const url = queue.shift();
      if (!url || seen.has(url) || seen.size > 400) continue;
      seen.add(url);
      try {
        const res = await fetch(origin + url);
        if (!res.ok) continue;
        const text = await res.text();
        const re = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
        let m;
        while ((m = re.exec(text))) {
          const spec = m[1];
          if (spec.startsWith('/')) { queue.push(spec); continue; }
          if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
          const abs = new URL(spec, origin + url);
          if (abs.origin === origin) queue.push(abs.pathname + abs.search);
        }
      } catch { /* warm-up only */ }
    }
  });
  await Promise.all(workers);
}

// ---------------------------------------------------------------- main ------
(async () => {
  const watchdog = setTimeout(() => { console.error('WATCHDOG: notes GUI test timed out'); process.exit(2); }, 600000);
  const { execSync } = await import('node:child_process');
  if (process.platform === 'win32') {
    try {
      const out = execSync('netstat -ano | findstr :5173 | findstr LISTENING', { shell: 'cmd.exe' }).toString();
      const pids = [...new Set(out.split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((p) => /^\d+$/.test(p)))];
      for (const pid of pids) { try { execSync('taskkill /F /PID ' + pid, { shell: 'cmd.exe' }); } catch { /* gone */ } }
    } catch { /* nothing listening */ }
    try { execSync('taskkill /F /IM electron.exe /T', { shell: 'cmd.exe' }); } catch { /* none */ }
  }

  const tmpAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-notes-gui-'));
  // Native save/open dialogs are answered from this directory (dev-only seam),
  // so the GUI can click Export/Import and read the real files back.
  const dialogDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-notes-files-'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const mockPort = server.address().port;
  console.log('mock provider: http://127.0.0.1:' + mockPort + '/v1');
  console.log('isolated APPDATA: ' + tmpAppData + '\n');

  const vite = spawn(process.execPath, [path.join(PROJ, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '5173', '--strictPort'], { stdio: 'ignore', cwd: PROJ });
  await waitUntil(async () => { try { return (await fetch('http://localhost:5173/')).ok; } catch { return false; } }, 180000, 'vite ready');
  console.log('vite ready');
  const t0 = Date.now();
  await prewarmVite('http://localhost:5173');
  console.log('vite prewarmed in ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');

  const cdpPort = 9700 + Math.floor(Math.random() * 200);
  const electron = spawn(electronExe, ['--remote-debugging-port=' + cdpPort, '--user-data-dir=' + tmpAppData, '.'], {
    stdio: ['ignore', 'pipe', 'pipe'], cwd: PROJ,
    env: {
      ...process.env, INKWELL_DEV: '1', APPDATA: tmpAppData, OPENPLOT_DATA_DIR: tmpAppData,
      INKWELL_E2E_DIALOG_DIR: dialogDir, ELECTRON_ENABLE_LOGGING: '1'
    }
  });
  let elOut = '';
  electron.stdout.on('data', (d) => { elOut += d; if (elOut.length > 4000) elOut = elOut.slice(-2000); });
  electron.stderr.on('data', (d) => { elOut += d; if (elOut.length > 4000) elOut = elOut.slice(-2000); });

  let cleaningUp = false;
  electron.on('exit', (code) => {
    if (!cleaningUp) { console.error('ELECTRON EXITED code=' + code + '\n' + elOut.slice(-1500)); process.exit(3); }
  });

  await waitUntil(async () => { try { return (await fetch('http://127.0.0.1:' + cdpPort + '/json/list')).ok; } catch { return false; } }, 60000, 'CDP endpoint');
  const cdp = await connectCdp(cdpPort);
  console.log('CDP connected\n');

  const run = async (label, fn) => {
    console.log('[' + label + ']');
    try { await fn(); } catch (e) { failures++; console.error('  FAIL: ' + label + ' threw: ' + String(e.message || e).slice(0, 300)); }
  };

  let chatId = '';

  await run('boot: isolated profile, mock provider, one chat', async () => {
    await waitUntil(
      () => cdp.evalJS("typeof window.inkwell !== 'undefined' && typeof window.inkwell.dbCall === 'function'"),
      90000, 'app bridge'
    );
    await cdp.evalJS("(async()=>{await window.inkwell.dbCall('resetAll');return 'fresh';})()");
    await waitUntil(() => cdp.evalJS("!!window.useData && !!window.useSettings && !!window.useSettings.getState().version"), 60000, 'stores');

    const setup = await cdp.evalJS(`(async()=>{
      await window.inkwell.dbCall('createProvider',{name:'Mock Notes',baseUrl:'http://127.0.0.1:${mockPort}/v1',apiKey:'sk-notes',enabled:true,models:['mock-notes'],kind:'openai'});
      await window.useData.getState().load();
      await window.useSettings.getState().load();
      await window.useSettings.getState().set('defaultModel','mock-notes');
      await window.useSettings.getState().set('lastSeenVersion', window.useSettings.getState().version);
      return { model: window.useSettings.getState().defaultModel, providers: window.useData.getState().providers.length };
    })()`);
    check('mock model is the default provider', setup && setup.model === 'mock-notes' && setup.providers === 1, JSON.stringify(setup));

    chatId = await cdp.evalJS(`(async()=>{
      const r = await window.inkwell.dbCall('createChat',{title:'Isolation chat',workspace:'chat'});
      await window.useData.getState().reloadChatRelated();
      window.useData.getState().setActiveChat(r.data.id);
      return r.data.id;
    })()`);
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.comp-box textarea')"), 20000, 'chat composer');
    check('chat opens with a composer', !!chatId);
  });

  await run('tools: per-desk switch, categories and the composer menu', async () => {
    const state = await cdp.evalJS(`(function(){
      var b=document.querySelector('.tool-toggle');
      var s=window.useSettings.getState();
      return {
        exists:!!b, label:b?b.textContent.trim():'', on:b?b.className.includes('on'):null,
        chat:s.chatToolsEnabled, agent:s.agentToolsEnabled, categories:s.chatToolCategories,
        override:${activeChatCategoriesExpr}
      };
    })()`);
    check('tools: Chat composer ships with Chat tool calling off and no per-chat override',
      !!state && state.exists === true && state.on === false && state.chat === false
      && state.agent === false && JSON.stringify(state.categories) === JSON.stringify(['notes'])
      && state.override === null, JSON.stringify(state));

    await cdp.evalJS("document.querySelector('.tool-toggle').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.tool-menu')"), 5000, 'tool menu');
    await cdp.shot('01-tool-menu-off.png');
    const menu = await cdp.evalJS(`(function(){
      var m=document.querySelector('.tool-menu');
      var s=m?m.querySelector('.ui-switch'):null;
      var cats=m?[...m.querySelectorAll('.tool-cat')].map(function(b){return b.getAttribute('data-cat')+':'+b.getAttribute('aria-pressed');}):[];
      return { open:!!m, title:m?m.textContent:'', checked:s?s.getAttribute('aria-checked'):null, cats:cats };
    })()`);
    check('tools: the menu mirrors the off state and only shows Chat categories',
      !!menu && menu.open === true && menu.checked === 'false' && /Tool calling/.test(menu.title)
      && menu.cats.includes('notes:true') && menu.cats.includes('web:false')
      && !menu.cats.some((c) => c.indexOf('story:') === 0 || c.indexOf('chapters:') === 0),
      JSON.stringify(menu));

    await cdp.evalJS("document.querySelector('.tool-menu .ui-switch').click()");
    await waitUntil(() => cdp.evalJS("window.useSettings.getState().chatToolsEnabled === true"), 5000, 'chat tools enabled');
    await cdp.shot('02-tool-menu-on.png');
    const on = await cdp.evalJS(`(function(){
      var b=document.querySelector('.tool-toggle');
      var s=document.querySelector('.tool-menu .ui-switch');
      var st=window.useSettings.getState();
      return { on:b?b.className.includes('on'):false, label:b?b.textContent.trim():'', checked:s?s.getAttribute('aria-checked'):null, agent:st.agentToolsEnabled };
    })()`);
    check('tools: the Chat switch opts in and leaves Agent untouched',
      !!on && on.on === true && on.checked === 'true' && /On/.test(on.label) && on.agent === false, JSON.stringify(on));

    await cdp.evalJS("document.querySelector('.tool-cat[data-cat=\"notes\"]').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} && ${activeChatCategoriesExpr}.includes('notes') === false`), 5000, 'per-chat notes off');
    const catOff = await cdp.evalJS("document.querySelector('.tool-cat[data-cat=\"notes\"]').getAttribute('aria-pressed')");
    const defaultsAfterOff = await cdp.evalJS("window.useSettings.getState().chatToolCategories");
    check('tools: a category button writes a per-chat override, not the Settings default',
      catOff === 'false' && JSON.stringify(defaultsAfterOff) === JSON.stringify(['notes']), JSON.stringify({ catOff, defaultsAfterOff }));

    const resetVisible = await cdp.evalJS("!!document.querySelector('.tool-menu-reset')");
    check('tools: a chat override offers Use desk defaults', resetVisible === true);
    await cdp.evalJS("document.querySelector('.tool-menu-reset').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} === null`), 5000, 'per-chat categories reset');
    const notesBack = await cdp.evalJS("document.querySelector('.tool-cat[data-cat=\"notes\"]').getAttribute('aria-pressed')");
    check('tools: reset returns this chat to the desk default', notesBack === 'true', String(notesBack));

    await cdp.evalJS("document.querySelector('.tool-toggle').click()");
    await waitUntil(() => cdp.evalJS("!document.querySelector('.tool-menu')"), 5000, 'tool menu closed');

    // Modes are a menu and start off. Chat offers Plan and Brainstorm only.
    const modeOff = await cdp.evalJS(`(function(){
      var b=document.querySelector('.mode-trigger');
      var s=window.useData.getState();
      var c=s.chats.find(function(x){return x.id===s.activeChatId;});
      return { label:b?b.textContent.trim():'', cls:b?b.className:'', db:c?c.chat_mode:null };
    })()`);
    check('modes: Chat starts with no mode and a quiet menu trigger',
      !!modeOff && /No mode/.test(modeOff.label) && modeOff.cls.includes('off') && modeOff.db === null,
      JSON.stringify(modeOff));
    await cdp.evalJS("document.querySelector('.mode-trigger').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.mode-menu')"), 5000, 'mode menu');
    const chatModes = await cdp.evalJS("[...document.querySelectorAll('.mode-option')].map(function(b){return b.getAttribute('data-mode');})");
    check('modes: Chat offers Off, Plan and Brainstorm',
      JSON.stringify(chatModes) === JSON.stringify(['none', 'plan', 'brainstorm']), JSON.stringify(chatModes));
    await cdp.shot('05-mode-menu.png');
    await cdp.evalJS("document.querySelector('.mode-option[data-mode=\"plan\"]').click()");
    await waitUntil(() => cdp.evalJS(`(function(){var s=window.useData.getState();var c=s.chats.find(function(x){return x.id===s.activeChatId;});return c&&c.chat_mode==='plan';})()`), 5000, 'plan mode persisted');
    const modeOn = await cdp.evalJS("document.querySelector('.mode-trigger').textContent.trim()");
    check('modes: picking Plan persists on the chat and updates the trigger', /Plan/.test(modeOn), modeOn);

    // Web is a category per chat: the top shortcut writes an override, never
    // the Settings default, and the Tools summary follows it.
    await cdp.evalJS("document.querySelector('.comp-modes > .web-toggle').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} && ${activeChatCategoriesExpr}.includes('web')`), 5000, 'per-chat web on');
    const webOn = await cdp.evalJS(`({
      defaults:window.useSettings.getState().chatToolCategories,
      pressed:document.querySelector('.comp-modes > .web-toggle').getAttribute('aria-pressed'),
      override:${activeChatCategoriesExpr}
    })`);
    check('web: turning Web on opts this chat in without changing Settings',
      !!webOn && webOn.pressed === 'true' && webOn.override.includes('web')
      && !webOn.defaults.includes('web'), JSON.stringify(webOn));
    await cdp.evalJS("document.querySelector('.tool-toggle').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.tool-menu')"), 5000, 'tool menu for web summary');
    const webMenu = await cdp.evalJS(`(function(){
      var m=document.querySelector('.tool-menu');
      var w=m?m.querySelector('.tool-cat[data-cat="web"]'):null;
      var sum=m?m.querySelector('.tool-menu-summary'):null;
      return { pressed:w?w.getAttribute('aria-pressed'):null, summary:sum?sum.textContent:'' };
    })()`);
    check('web: the tool menu shows Web on and a category summary',
      !!webMenu && webMenu.pressed === 'true' && /2 of 2 categories on/.test(webMenu.summary)
      && /Planning notes/.test(webMenu.summary) && /Web research/.test(webMenu.summary),
      JSON.stringify(webMenu));
    await cdp.evalJS("document.querySelector('.tool-toggle').click()");
    await waitUntil(() => cdp.evalJS("!document.querySelector('.tool-menu')"), 5000, 'tool menu closed after web');
    await cdp.evalJS("document.querySelector('.comp-modes > .web-toggle').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} && ${activeChatCategoriesExpr}.includes('web') === false`), 5000, 'per-chat web off');
    const webOff = await cdp.evalJS(`({
      defaults:window.useSettings.getState().chatToolCategories,
      pressed:document.querySelector('.comp-modes > .web-toggle').getAttribute('aria-pressed')
    })`);
    check('web: turning Web off stays local to the chat',
      !!webOff && webOff.pressed === 'false' && !webOff.defaults.includes('web'), JSON.stringify(webOff));
  });

  await run('notes: import/export controls render and explain an empty export', async () => {
    await cdp.evalJS("window.useData.getState().navigate('notes')");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.notes-page')"), 10000, 'notes page');
    const buttons = await cdp.evalJS("[...document.querySelectorAll('.notes-head-actions button')].map(function(b){return b.textContent.trim();}).join('|')");
    check('notes: import, Markdown and JSON controls are mounted',
      /Import/.test(buttons) && /Export Markdown/.test(buttons) && /Export JSON/.test(buttons), buttons);
    const clicked = await cdp.evalJS(`(function(){
      var b=[...document.querySelectorAll('.notes-head-actions button')].find(function(x){return /Export JSON|Ekspor JSON/.test(x.textContent);});
      if(!b) return false; b.click(); return true;
    })()`);
    check('notes: Export JSON is clickable', clicked === true);
    await waitUntil(() => cdp.evalJS("[...document.querySelectorAll('.toast')].some(function(t){return /no notes to export|belum ada catatan/i.test(t.textContent);})"), 8000, 'empty export toast');
    check('notes: an empty library reports why nothing was written', true);
    await cdp.evalJS(`window.useData.getState().setActiveChat('${chatId}')`);
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.comp-box textarea')"), 10000, 'chat composer again');
  });

  await run('chat: tools are isolated to notes and a story tool is refused', async () => {
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.comp-box textarea')"), 15000, 'composer before send');
    await cdp.evalJS(`(function(){var ta=document.querySelector('.comp-box textarea');${setReactArea}(ta,'ISOLATION probe');})()`);
    await cdp.evalJS("document.querySelector('.send-btn').click()");
    await waitUntil(() => cdp.evalJS("[...document.querySelectorAll('.msg.assistant .content')].some(function(e){return e.textContent.includes('Chat stayed inside its note tools');})"), 45000, 'chat reply');

    const chatTurns = requests.filter((r) => /ISOLATION/.test(r.lastUser));
    const first = chatTurns.find((r) => !r.hasToolMsg);
    check('chat: the provider is offered ONLY read_notes and save_note',
      !!first && JSON.stringify([...first.tools].sort()) === JSON.stringify(['read_notes', 'save_note']),
      first ? first.tools.join(',') : 'no request');
    check('chat: no Agent or web tool leaked into the advertised list',
      !!first && !first.tools.some((n) => ['create_story_entry', 'create_chapter', 'web_search', 'web_fetch'].includes(n)),
      first ? first.tools.join(',') : '');
    check('chat: the system prompt is the note-tool prompt, not the story-tool one',
      !!first && /# Note tools/.test(first.system) && !/# Story tools/.test(first.system));

    const story = await cdp.evalJS("window.inkwell.dbCall('listStory').then(function(r){return r.data;})");
    check('chat: a hallucinated create_story_entry wrote no story row',
      Array.isArray(story) && story.length === 0, JSON.stringify(story));
    const saved = await cdp.evalJS(`window.inkwell.dbCall('getMessages',{chatId:'${chatId}'}).then(function(r){
      var a=(r.data||[]).filter(function(m){return m.role==='assistant';}).pop();
      return a ? { content:a.content, mode:a.mode, steps:a.toolSteps||[] } : null;
    })`);
    check('chat: the refusal is persisted as a failed tool step',
      !!saved && saved.steps.some((s) => s.name === 'create_story_entry' && s.ok === false), JSON.stringify(saved));
    const modeDivider = await cdp.evalJS("document.querySelectorAll('.msg.assistant .mode-separator.mode-plan').length");
    check('modes: a Plan reply carries its coloured transcript divider',
      modeDivider >= 1 && saved.mode === 'plan', JSON.stringify({ modeDivider, mode: saved.mode }));
    const activityOrder = await cdp.evalJS(`(function(){
      var b=[...document.querySelectorAll('.msg.assistant .bubble')].find(function(x){return x.querySelector('.ai-activity');});
      if(!b) return null;
      var c=b.querySelector('.content'), a=b.querySelector('.ai-activity');
      return { hasContent:!!c, hasActivity:!!a, below:!!(c && a && (c.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)) };
    })()`);
    check('activity: tool and web work sits below the reply text',
      !!activityOrder && activityOrder.hasContent && activityOrder.hasActivity && activityOrder.below === true,
      JSON.stringify(activityOrder));
    await cdp.shot('06-chat-plan-reply.png');

    await waitUntil(() => cdp.evalJS(`window.inkwell.dbCall('listNotes',{chatId:'${chatId}'}).then(function(r){return (r.data||[]).length===1;})`), 10000, 'captured note');
    const note = await cdp.evalJS(`window.inkwell.dbCall('listNotes',{chatId:'${chatId}'}).then(function(r){
      var n=(r.data||[])[0];
      return n ? { id:n.id, kind:n.kind, source:n.source, chat_id:n.chat_id, content:n.content } : null;
    })`);
    check('chat: the plan reply is captured as a note linked to this chat',
      !!note && note.kind === 'plan' && note.source === 'chat' && note.chat_id === chatId
      && /Chat stayed inside its note tools/.test(note.content), JSON.stringify(note));

    const badge = await cdp.evalJS("document.querySelector('.chat-header .notes-link .notes-link-count') ? document.querySelector('.chat-header .notes-link .notes-link-count').textContent : ''");
    check('chat header: the notes link counts this chat\'s notes', String(badge).trim() === '1', badge);
  });

  await run('chat: any reply can be kept with Save to Notes', async () => {
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.msg.assistant [data-testid=save-note]')"), 8000, 'save-note action');
    await cdp.evalJS("document.querySelector('.msg.assistant [data-testid=save-note]').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.ui-modal-card')"), 5000, 'save-note modal');
    const prefilled = await cdp.evalJS("document.querySelector('[data-testid=note-save-title]').value");
    check('save note: the title is prefilled from the chat', prefilled === 'Isolation chat', prefilled);
    await cdp.evalJS(`(function(){var i=document.querySelector('[data-testid=note-save-title]');${setReactInput}(i,'Manual plan note');})()`);
    await cdp.evalJS("document.querySelector('.ui-modal-foot button.primary').click()");
    await waitUntil(() => cdp.evalJS(`window.inkwell.dbCall('listNotes',{chatId:'${chatId}'}).then(function(r){return (r.data||[]).some(function(n){return n.title==='Manual plan note';});})`), 8000, 'manual note saved');
    const manual = await cdp.evalJS(`window.inkwell.dbCall('listNotes',{chatId:'${chatId}'}).then(function(r){
      var n=(r.data||[]).find(function(x){return x.title==='Manual plan note';});
      return n ? { source:n.source, chat_id:n.chat_id, included:Number(n.included), content:n.content } : null;
    })`);
    check('save note: the full reply is stored as a manual note linked to the chat',
      !!manual && manual.source === 'manual' && manual.chat_id === chatId
      && manual.included === 1 && /Chat stayed inside its note tools/.test(manual.content), JSON.stringify(manual));
    const badge = await cdp.evalJS("document.querySelector('.chat-header .notes-link .notes-link-count') ? document.querySelector('.chat-header .notes-link .notes-link-count').textContent : ''");
    check('save note: the header count follows the new note', String(badge).trim() === '2', badge);
  });

  await run('link: chat header opens Notes scoped to the chat, and back', async () => {
    await cdp.evalJS("document.querySelector('.chat-header .notes-link').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.notes-page')"), 8000, 'notes page from chat');
    const filterText = await cdp.evalJS("document.querySelector('.notes-chat-filter') ? document.querySelector('.notes-chat-filter').textContent : ''");
    check('notes: the page is scoped to the chat that opened it', /Isolation chat/.test(filterText), filterText);

    const row = await cdp.evalJS("document.querySelector('.note-row') ? document.querySelector('.note-row').textContent : ''");
    check('notes: the linked note is listed with its chat', /Isolation chat/.test(row), row);

    await cdp.evalJS("document.querySelector('.note-row').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.note-editor')"), 5000, 'note editor');
    const linked = await cdp.evalJS(`(function(){
      var meta=document.querySelector('.note-editor .note-meta');
      return { meta: meta ? meta.textContent : '', open: !!document.querySelector('.note-open-chat') };
    })()`);
    check('notes: the editor names the chat and offers Open chat',
      !!linked && linked.open && /Isolation chat/.test(linked.meta), JSON.stringify(linked));

    await cdp.evalJS("document.querySelector('.note-open-chat').click()");
    await waitUntil(() => cdp.evalJS(`window.useData.getState().route==='chat' && window.useData.getState().activeChatId==='${chatId}'`), 8000, 'back to chat');
    check('notes: Open chat returns to the exact conversation', true);

    await cdp.evalJS(`window.useData.getState().setNotesChatFilter('${chatId}'); window.useData.getState().navigate('notes');`);
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.notes-chat-filter')"), 8000, 'chat filter');
    await cdp.evalJS("document.querySelector('.notes-chat-filter button').click()");
    await waitUntil(() => cdp.evalJS("!document.querySelector('.notes-chat-filter')"), 5000, 'chat filter cleared');
    check('notes: the chat filter can be cleared back to all notes', true);
  });

  await run('notes: native export writes real files, import reads JSON and Markdown', async () => {
    await cdp.evalJS("window.useData.getState().navigate('notes')");
    await waitUntil(() => cdp.evalJS("document.querySelectorAll('.note-row').length===2"), 8000, 'two notes listed');

    const clickAction = (pattern) => cdp.evalJS(`(function(){
      var b=[...document.querySelectorAll('.notes-head-actions button')].find(function(x){return ${pattern}.test(x.textContent);});
      if(!b || b.disabled) return false;
      b.click();
      return true;
    })()`);

    check('export: Export JSON is enabled', (await clickAction('/Export JSON|Ekspor JSON/')) === true);
    const jsonPath = path.join(dialogDir, 'kertomus-notes.json');
    await waitUntil(() => fs.existsSync(jsonPath), 10000, 'JSON export file');
    const bundle = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    check('export: the native save path wrote a valid bundle with both notes',
      bundle.app === 'kertomus' && bundle.type === 'notes' && bundle.notes.length === 2,
      JSON.stringify(bundle.notes?.map((n) => n.title)));
    check('export: the bundle keeps the chat link by name',
      bundle.notes.some((n) => n.chat === 'Isolation chat'), JSON.stringify(bundle.notes?.map((n) => n.chat)));

    await waitUntil(() => cdp.evalJS("[...document.querySelectorAll('.notes-head-actions button')].every(function(b){return !b.disabled;})"), 5000, 'export controls idle');
    check('export: Export Markdown is enabled', (await clickAction('/Export Markdown|Ekspor Markdown/')) === true);
    const mdPath = path.join(dialogDir, 'kertomus-notes.md');
    await waitUntil(() => fs.existsSync(mdPath), 10000, 'Markdown export file');
    const md = fs.readFileSync(mdPath, 'utf8');
    check('export: the native save path wrote readable Markdown',
      /^# Planning notes/m.test(md) && /## Plan · Manual plan note/.test(md)
      && /Chat: Isolation chat/.test(md), md.slice(0, 160));

    // Remove the library rows but keep the exported files, so the import has
    // something real to restore. The Markdown export is left in the directory
    // too: it must de-duplicate against the JSON import.
    await cdp.evalJS(`(async()=>{
      const r = await window.inkwell.dbCall('listNotes');
      for (const n of (r.data||[])) await window.inkwell.dbCall('deleteNote',{id:n.id});
      await window.useData.getState().reloadNotes();
      return 1;
    })()`);
    await waitUntil(() => cdp.evalJS("document.querySelectorAll('.note-row').length===0"), 5000, 'notes cleared');

    fs.writeFileSync(path.join(dialogDir, 'imported-note.md'), [
      '# Planning notes', '',
      '## Brainstorm · Imported Markdown', '',
      '_Project: All projects · Not in prompt · Manual_', '',
      'The harbor hides a second ledger.', ''
    ].join('\n'), 'utf8');

    await waitUntil(() => cdp.evalJS("[...document.querySelectorAll('.notes-head-actions button')].every(function(b){return !b.disabled;})"), 5000, 'import control idle');
    check('import: Import is enabled', (await clickAction('/Import|Impor/')) === true);
    await waitUntil(() => cdp.evalJS("window.inkwell.dbCall('listNotes').then(function(r){return (r.data||[]).length===3;})"), 15000, 'imported notes');
    const rows = await cdp.evalJS("window.inkwell.dbCall('listNotes').then(function(r){return (r.data||[]).map(function(n){return { title:n.title, kind:n.kind, included:Number(n.included), content:n.content }; });})");
    check('import: the JSON bundle and the extra Markdown file both land',
      rows.some((n) => n.title === 'Manual plan note') && rows.some((n) => n.title === 'Imported Markdown'),
      JSON.stringify(rows.map((n) => n.title)));
    const imported = rows.find((n) => n.title === 'Imported Markdown');
    check('import: Markdown headings and meta line restore kind, content and prompt flag',
      !!imported && imported.kind === 'brainstorm' && imported.included === 0
      && /second ledger/.test(imported.content), JSON.stringify(imported));
    check('import: the Markdown export duplicate was skipped, not doubled',
      rows.filter((n) => n.title === 'Isolation chat').length === 1,
      JSON.stringify(rows.map((n) => n.title)));
  });

  await run('agent: its own switch and a filtered story-tool registry', async () => {
    const before = await cdp.evalJS("({chat:window.useSettings.getState().chatToolsEnabled,agent:window.useSettings.getState().agentToolsEnabled})");
    check('agent: Chat\'s opt-in did not turn Agent on',
      !!before && before.chat === true && before.agent === false, JSON.stringify(before));

    await cdp.evalJS(`(async()=>{
      const r = await window.inkwell.dbCall('createChat',{title:'Agent scope',workspace:'agent'});
      await window.useData.getState().reloadChatRelated();
      window.useData.getState().setActiveChat(r.data.id);
      return r.data.id;
    })()`);
    await waitUntil(() => cdp.evalJS("window.useData.getState().route==='agent' && !!document.querySelector('.comp-box textarea')"), 15000, 'agent composer');
    const agentModeOff = await cdp.evalJS(`(function(){
      var s=window.useData.getState();
      var c=s.chats.find(function(x){return x.id===s.activeChatId;});
      var b=document.querySelector('.mode-trigger');
      return { db:c?c.chat_mode:null, label:b?b.textContent.trim():'' };
    })()`);
    check('agent: a new Agent chat also starts with no mode',
      !!agentModeOff && agentModeOff.db === null && /No mode/.test(agentModeOff.label), JSON.stringify(agentModeOff));
    await cdp.evalJS("document.querySelector('.mode-trigger').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.mode-menu')"), 5000, 'agent mode menu');
    const agentModes = await cdp.evalJS("[...document.querySelectorAll('.mode-option')].map(function(b){return b.getAttribute('data-mode');})");
    check('agent: the mode menu offers Off plus all four working modes',
      JSON.stringify(agentModes) === JSON.stringify(['none', 'plan', 'brainstorm', 'write', 'edit']), JSON.stringify(agentModes));
    await cdp.evalJS("document.querySelector('.mode-trigger').click()");
    await waitUntil(() => cdp.evalJS("!document.querySelector('.mode-menu')"), 5000, 'agent mode menu closed');
    await cdp.evalJS("document.querySelector('.tool-toggle').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.tool-menu')"), 5000, 'agent tool menu');
    await cdp.evalJS("document.querySelector('.tool-menu .ui-switch').click()");
    await waitUntil(() => cdp.evalJS("window.useSettings.getState().agentToolsEnabled === true"), 5000, 'agent tools enabled');
    // Keep the review frame readable; toasts auto-dismiss, so wait them out
    // rather than removing React-owned nodes.
    await waitUntil(() => cdp.evalJS("!document.querySelector('.toast')"), 12000, 'toasts cleared').catch(() => {});
    await sleep(150);
    await cdp.shot('03-agent-tool-menu-on.png');
    const cats = await cdp.evalJS("[...document.querySelectorAll('.tool-cat')].map(function(b){return b.getAttribute('data-cat')+':'+b.textContent.trim();}).join('|')");
    check('agent: the menu exposes the full studio categories with labels',
      ['notes', 'story', 'chapters', 'projects', 'memory', 'workflow', 'web', 'mcp']
        .every((c) => cats.split('|').some((x) => x.indexOf(c + ':') === 0))
      && /mcp:MCP/.test(cats), cats);

    await cdp.evalJS("document.querySelector('.tool-cat[data-cat=\"mcp\"]').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} && ${activeChatCategoriesExpr}.includes('mcp') === false`), 5000, 'per-chat MCP off');
    const mcpOff = await cdp.evalJS(`({ pressed:document.querySelector('.tool-cat[data-cat="mcp"]').getAttribute('aria-pressed'), defaults:window.useSettings.getState().agentToolCategories })`);
    check('agent: MCP is a real per-chat category',
      !!mcpOff && mcpOff.pressed === 'false' && mcpOff.defaults.includes('mcp'), JSON.stringify(mcpOff));
    await cdp.evalJS("document.querySelector('.tool-cat[data-cat=\"mcp\"]').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} && ${activeChatCategoriesExpr}.includes('mcp')`), 5000, 'per-chat MCP on');

    await cdp.evalJS("document.querySelector('.tool-cat[data-cat=\"chapters\"]').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} && ${activeChatCategoriesExpr}.includes('chapters') === false`), 5000, 'per-chat chapters off');
    const chapterDefault = await cdp.evalJS("window.useSettings.getState().agentToolCategories.includes('chapters')");
    check('agent: category changes stay on this chat, not the desk default', chapterDefault === true, String(chapterDefault));
    await cdp.evalJS("document.querySelector('.tool-toggle').click()");
    await waitUntil(() => cdp.evalJS("!document.querySelector('.tool-menu')"), 5000, 'agent tool menu closed');

    await cdp.evalJS(`(function(){var ta=document.querySelector('.comp-box textarea');${setReactArea}(ta,'AGENT_TOOLS probe');})()`);
    await cdp.evalJS("document.querySelector('.send-btn').click()");
    await waitUntil(() => cdp.evalJS("[...document.querySelectorAll('.msg.assistant .content')].some(function(e){return e.textContent.includes('Agent keeps the full tool set');})"), 45000, 'agent reply');

    const agentTurn = requests.filter((r) => /AGENT_TOOLS/.test(r.lastUser) && !r.hasToolMsg).pop();
    const tools = agentTurn ? agentTurn.tools : [];
    check('agent: story and note tools are offered after categories narrow the set',
      ['create_story_entry', 'update_story_entry', 'search_story', 'read_story_bible', 'read_notes', 'save_note'].every((n) => tools.includes(n)),
      tools.join(','));
    check('agent: the chapters category really removed its tools',
      !tools.includes('create_chapter') && !tools.includes('append_to_chapter'), tools.join(','));
    check('agent: Web stays out until its own switch is on',
      !tools.includes('web_search') && !tools.includes('web_fetch'), tools.join(','));
    check('agent: its system prompt carries the filtered tool block',
      !!agentTurn && /# Available tools/.test(agentTurn.system) && !/# Note tools/.test(agentTurn.system));

    // Auto-mode: no mode was chosen, so the model calls set_mode itself. The
    // tool writes the chat row and the live/replayed reply gets the Write line.
    await cdp.evalJS(`(function(){var ta=document.querySelector('.comp-box textarea');${setReactArea}(ta,'AGENT_MODE probe');})()`);
    await cdp.evalJS("document.querySelector('.send-btn').click()");
    await waitUntil(() => cdp.evalJS("[...document.querySelectorAll('.msg.assistant .content')].some(function(e){return e.textContent.includes('Agent switched itself into Write');})"), 45000, 'agent auto-mode reply');
    await waitUntil(() => cdp.evalJS(`(function(){var s=window.useData.getState();var c=s.chats.find(function(x){return x.id===s.activeChatId;});return c&&c.chat_mode==='write';})()`), 8000, 'agent auto-mode row');
    const autoMode = await cdp.evalJS(`(function(){
      var s=window.useData.getState();
      var c=s.chats.find(function(x){return x.id===s.activeChatId;});
      return {
        db:c?c.chat_mode:null,
        trigger:document.querySelector('.mode-trigger')?.textContent.trim()||'',
        divider:document.querySelectorAll('.msg.assistant .mode-separator.mode-write').length
      };
    })()`);
    check('agent: the AI can turn a mode on itself and the reply gets its divider',
      !!autoMode && autoMode.db === 'write' && /Write/.test(autoMode.trigger) && autoMode.divider >= 1,
      JSON.stringify(autoMode));
  });

  await run('visual: per-desk tool settings card', async () => {
    await cdp.evalJS("window.useData.getState().navigate('settings')");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.settings-nav')"), 10000, 'settings shell');
    await cdp.evalJS("(function(){var b=[...document.querySelectorAll('.settings-nav button')].find(function(x){return /behav/i.test(x.textContent);}); if(b) b.click(); return !!b;})()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('#set-chat-tool-calling') && !!document.querySelector('#set-agent-tool-calling') && !!document.querySelector('#set-chat-tool-categories') && !!document.querySelector('#set-agent-tool-categories')"), 10000, 'behavior tool card');
    await waitUntil(() => cdp.evalJS("!document.querySelector('.toast')"), 12000, 'settings toasts cleared').catch(() => {});
    await cdp.evalJS("document.querySelector('#set-chat-tool-categories').scrollIntoView({block:'center'})");
    await sleep(400);
    await cdp.shot('04-settings-tools.png');
    const card = await cdp.evalJS(`(function(){
      var c=document.querySelector('#set-chat-tool-calling');
      var a=document.querySelector('#set-agent-tool-calling');
      var cc=document.querySelector('#set-chat-tool-categories');
      var ac=document.querySelector('#set-agent-tool-categories');
      return { chat:!!c, agent:!!a, cats:!!cc && !!ac, text:(c?c.textContent:'')+(a?a.textContent:'')+(cc?cc.textContent:'')+(ac?ac.textContent:'') };
    })()`);
    check('settings: the card shows both desk switches and category grids',
      !!card && card.chat === true && card.agent === true && card.cats === true
      && /Chat tool calling/.test(card.text) && /Agent tool calling/.test(card.text)
      && /Default Chat categories/.test(card.text) && /Default Agent categories/.test(card.text)
      && /MCP/.test(card.text), JSON.stringify(card));
    const summaries = await cdp.evalJS(`(function(){
      var c=document.querySelector('#set-chat-tool-categories .settings-cat-count');
      var a=document.querySelector('#set-agent-tool-categories .settings-cat-count');
      return { chat:c?c.textContent:'', agent:a?a.textContent:'' };
    })()`);
    check('settings: each category grid carries a live summary',
      !!summaries && /1 of 2/.test(summaries.chat) && /7 of 8/.test(summaries.agent), JSON.stringify(summaries));

    await cdp.evalJS("document.querySelector('#set-agent-tool-categories .tool-cat[data-cat=\"projects\"]').click()");
    await waitUntil(() => cdp.evalJS("window.useSettings.getState().agentToolCategories.includes('projects') === false"), 5000, 'settings projects off');
    const settingsCatOff = await cdp.evalJS(`(function(){
      var b=document.querySelector('#set-agent-tool-categories .tool-cat[data-cat="projects"]');
      var c=document.querySelector('#set-agent-tool-categories .settings-cat-count');
      return { pressed:b?b.getAttribute('aria-pressed'):null, summary:c?c.textContent:'' };
    })()`);
    check('settings: category buttons change the Agent default and its summary',
      !!settingsCatOff && settingsCatOff.pressed === 'false' && /6 of 8/.test(settingsCatOff.summary), JSON.stringify(settingsCatOff));
    await cdp.evalJS("document.querySelector('#set-agent-tool-categories .settings-cat-reset').click()");
    await waitUntil(() => cdp.evalJS("window.useSettings.getState().agentToolCategories.includes('projects')"), 5000, 'settings projects reset');
    const settingsReset = await cdp.evalJS(`(function(){
      var b=document.querySelector('#set-agent-tool-categories .tool-cat[data-cat="projects"]');
      var c=document.querySelector('#set-agent-tool-categories .settings-cat-count');
      return { pressed:b?b.getAttribute('aria-pressed'):null, summary:c?c.textContent:'', cats:window.useSettings.getState().agentToolCategories };
    })()`);
    check('settings: Reset defaults restores the shipped Agent categories',
      !!settingsReset && settingsReset.pressed === 'true' && /7 of 8/.test(settingsReset.summary)
      && settingsReset.cats.includes('projects') && settingsReset.cats.includes('mcp'), JSON.stringify(settingsReset));

    const activeCat = await cdp.evalJS(`(function(){
      var box=document.querySelector('#set-active-chat-categories');
      var reset=box?box.querySelector('.settings-active-reset'):null;
      return { text:box?box.textContent:'', hasReset:!!reset };
    })()`);
    check('settings: the active chat override is summarised with its own reset',
      !!activeCat && /Active chat/.test(activeCat.text) && /6 of 8/.test(activeCat.text) && activeCat.hasReset === true,
      JSON.stringify(activeCat));
    await cdp.evalJS("document.querySelector('#set-active-chat-categories .settings-active-reset').click()");
    await waitUntil(() => cdp.evalJS(`${activeChatCategoriesExpr} === null`), 5000, 'active chat categories reset');
    const afterActiveReset = await cdp.evalJS(`({
      defaults:window.useSettings.getState().agentToolCategories,
      text:document.querySelector('#set-active-chat-categories')?.textContent||''
    })`);
    check('settings: resetting the active chat leaves the desk defaults intact',
      !!afterActiveReset && afterActiveReset.defaults.includes('chapters')
      && /inherits the desk defaults/.test(afterActiveReset.text), JSON.stringify(afterActiveReset));
    await cdp.evalJS("window.useData.getState().navigate('agent')");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.comp-box textarea')"), 15000, 'agent composer after settings');
  });

  await run('rail: Flow and shared pages keep their desk, AI requests go to Agent', async () => {
    // Keep each CDP evaluation small: one long async expression can be garbage
    // collected by the renderer while the project/flow reload is in flight.
    const railProject = await cdp.evalJS("window.inkwell.dbCall('createProject',{name:'Rail probe'}).then(function(r){return r.data.id;})");
    await cdp.evalJS(`window.inkwell.dbCall('createFlowBeat',{projectId:'${railProject}',act:1,title:'Opening beat'})`);
    await cdp.evalJS("window.useData.getState().load()");
    await cdp.evalJS(`(function(){window.useData.getState().setActiveProject('${railProject}');window.useData.getState().navigate('flow');return true;})()`);
    await waitUntil(() => cdp.evalJS("window.useData.getState().route==='flow' && !!document.querySelector('.flow-page')"), 15000, 'flow page');
    const flowRail = await cdp.evalJS("[...document.querySelectorAll('.sidebar .nav-item')].some(function(n){return /Flow/.test(n.textContent);})");
    check('rail: Flow keeps its Agent sidebar instead of switching to Chat', flowRail === true);

    const clicked = await cdp.evalJS("(function(){var b=[...document.querySelectorAll('.flow-page button')].find(function(x){return /Ask AI about the outline/i.test(x.textContent);}); if(!b||b.disabled) return false; b.click(); return true;})()");
    check('ai: the Flow outline action is available', clicked === true);
    await waitUntil(() => cdp.evalJS("window.useData.getState().route==='agent'"), 10000, 'agent route');
    const activeAgent = await cdp.evalJS("window.useData.getState().activeChatId");
    const agentRow = await cdp.evalJS(`window.inkwell.dbCall('listChats').then(function(r){
      var c=(r.data||[]).find(function(x){return x.id==='${activeAgent}';});
      return c ? { workspace:c.workspace } : null;
    })`);
    check('ai: the outline review opens an Agent session, not Chat',
      !!agentRow && agentRow.workspace === 'agent', JSON.stringify(agentRow));
    await waitUntil(() => cdp.evalJS(`window.inkwell.dbCall('getMessages',{chatId:'${activeAgent}'}).then(function(r){
      return (r.data||[]).some(function(m){return m.role==='user' && /story outline|konsultan struktur cerita/i.test(m.content);});
    })`), 15000, 'queued agent prompt');
    check('ai: the prompt reaches the Agent session', true);

    await cdp.evalJS("window.useData.getState().navigate('notes')");
    await waitUntil(() => cdp.evalJS("window.useData.getState().route==='notes' && !!document.querySelector('.notes-page')"), 10000, 'notes page');
    const notesRail = await cdp.evalJS("[...document.querySelectorAll('.sidebar .nav-item')].some(function(n){return /Flow/.test(n.textContent);})");
    check('rail: Notes opened from Agent keeps the Agent rail', notesRail === true);
  });

  await run('visual: thinking, web research and tool activity', async () => {
    await cdp.evalJS(`(async()=>{
      await window.inkwell.dbCall('addMessage', {
        chatId:'${chatId}', role:'assistant', mode:'plan',
        content:'The harbor lighthouse first appeared in 1767. The keepers logged every winter crossing, which gives the scene its weather.',
        thinking:'Check the lighthouse dates against a source. A search is faster than guessing; then read one page and keep the answer short.',
        toolSteps:[
          { name:'web_search', kind:'web', detail:'harbor lighthouse 1767 · 3 results', ok:true },
          { name:'web_fetch', kind:'web', detail:'Harbor Lights — local history archive', ok:true },
          { name:'create_chapter', kind:'chapter', detail:'Low Tide', ok:true }
        ]
      });
      window.useData.getState().navigate('chat');
      window.useData.getState().setActiveChat('${chatId}');
      return true;
    })()`);
    await waitUntil(() => cdp.evalJS("[...document.querySelectorAll('.msg.assistant .content')].some(function(e){return e.textContent.includes('harbor lighthouse first appeared');})"), 15000, 'visual reply');
    await cdp.evalJS("document.querySelector('.thinking-block .tb-head').click()");
    await cdp.evalJS("document.querySelector('.search-log .sl-bar').click()");
    await cdp.evalJS("document.querySelector('.tool-log .tl-head').click()");
    await sleep(300);
    await cdp.shot('07-activity-and-thinking.png');
  });

  cleaningUp = true;
  cdp.close();
  console.log('\ncleanup: killing processes...');
  try { electron.kill(); } catch { /* gone */ }
  try { if (process.platform === 'win32') spawn('taskkill', ['/F', '/IM', 'electron.exe'], { shell: true }); } catch { /* none */ }
  try { vite.kill(); } catch { /* gone */ }
  try { server.close(); } catch { /* gone */ }
  clearTimeout(watchdog);
  console.log(failures === 0 ? '\nALL NOTES GUI TESTS PASSED' : '\n' + failures + ' NOTES GUI TEST(S) FAILED');
  await sleep(300);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('FATAL:', e); process.exit(1); });
