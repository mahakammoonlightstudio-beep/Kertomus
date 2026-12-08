/**
 * Remote-local + agent.md GUI test (ASCII only).
 *
 * Boots the BUILT app against an isolated profile and a mock OpenAI-compatible
 * server, then drives the real UI over CDP:
 *   - a provider on a public Base URL can be marked as a local host and the
 *     flag survives a DB round-trip;
 *   - API AI and Local AI are separate lanes with separate stored text;
 *   - saving the Local AI lane writes agentMdLocal only;
 *   - a local server that streams reasoning with Thinking off shows the
 *     dismissible banner, and the request carries reasoning_effort "none";
 *   - the model picker marks local providers and the header badge tooltip
 *     names the active agent.md lane;
 *   - Indonesian copy covers the badge, lane, picker and thinking note.
 *
 * No dev server is used, so the run does not fight a Vite instance on 5173 and
 * does not kill unrelated Electron apps.
 *
 * Run: node scripts/local-gui-test.mjs
 * Shots: SHOTS=1 node scripts/local-gui-test.mjs  (writes .tmp-shots/v1.3.6-local)
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronExe = require('electron');
const PROJ = path.resolve(import.meta.dirname, '..');
const SHOTS = process.env.SHOTS === '1';
const SHOT_DIR = path.join(PROJ, '.tmp-shots', 'v1.3.6-local');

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

// ---------------------------------------------------------------- mock ------
const seen = [];
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'mock-local' }] }));
    return;
  }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let parsed = {};
      try { parsed = JSON.parse(body); } catch { /* hostile body */ }
      const msgs = parsed.messages || [];
      const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
      const text = typeof lastUser?.content === 'string' ? lastUser.content : '';
      const isProbe = /BANNER probe/.test(text);
      if (isProbe) {
        seen.push({
          stream: parsed.stream,
          reasoning_effort: parsed.reasoning_effort,
          system: String(msgs[0]?.content || '')
        });
      }
      if (parsed.stream === false) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const write = (o) => res.write('data: ' + JSON.stringify(o) + '\n\n');
      if (isProbe) {
        // The server IGNORES the thinking-off preference on purpose: the app
        // must notice the reasoning and explain it instead of staying silent.
        write({ choices: [{ delta: { reasoning_content: 'A hidden trace.' }, finish_reason: null }] });
        write({ choices: [{ delta: { content: 'Banner test reply.' }, finish_reason: null }] });
      } else {
        write({ choices: [{ delta: { content: 'OK' }, finish_reason: null }] });
      }
      write({ choices: [{ delta: {}, finish_reason: 'stop' }] });
      res.write('data: [DONE]\n\n');
      res.end();
    });
    return;
  }
  res.writeHead(404);
  res.end('{}');
});

// ---------------------------------------------------------------- CDP -------
async function connectCdp(port) {
  let page;
  for (let i = 0; i < 100; i++) {
    let list = [];
    try { list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch { /* booting */ }
    page = list.find((t) => t.type === 'page' && /\/dist\/index\.html/.test(t.url));
    if (page) break;
    await sleep(250);
  }
  if (!page) throw new Error('no built app page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP websocket failed')); });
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
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.rej(new Error(JSON.stringify(msg.error).slice(0, 200))) : p.res(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    if (dead) return rej(new Error('CDP closed'));
    const id = ++msgId;
    pending.set(id, { res, rej });
    try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { rej(e); }
  });
  return {
    async evalJS(expr) {
      const r = await withTimeout(
        send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }),
        20000, expr.slice(0, 80)
      );
      if (r.exceptionDetails) {
        throw new Error('page error: ' + String(r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
      }
      return r.result?.value;
    },
    cmd: (method, params = {}) => send(method, params),
    async shot(name) {
      if (!SHOTS) return;
      fs.mkdirSync(SHOT_DIR, { recursive: true });
      await sleep(700);
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await withTimeout(send('Page.enable'), 5000, 'Page.enable').catch(() => {});
          const r = await withTimeout(send('Page.captureScreenshot', { format: 'png', fromSurface: true }), 15000, 'screenshot');
          fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(r.data, 'base64'));
          console.log('  shot: .tmp-shots/v1.3.6-local/' + name);
          return;
        } catch (e) {
          if (attempt === 0) { await sleep(1200); continue; }
          console.log('  shot skipped: ' + String(e.message || e).slice(0, 120));
        }
      }
    },
    close: () => { try { ws.close(); } catch { /* gone */ } }
  };
}

const setReactArea = `(function(el,val){var p=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value');p.set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));})`;

let electron = null;
let cdp = null;
let cleaningUp = false;
let tmpAppData = '';
function killTree() {
  if (!electron) return;
  const pid = electron.pid;
  try { electron.stdin?.destroy(); } catch { /* ignore */ }
  try { electron.kill(); } catch { /* ignore */ }
  if (process.platform === 'win32' && pid) {
    try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ }
  }
}
function cleanup() {
  cleaningUp = true;
  try { cdp?.close(); } catch { /* ignore */ }
  killTree();
  try { server.close(); } catch { /* ignore */ }
  if (tmpAppData) {
    try { fs.rmSync(tmpAppData, { recursive: true, force: true }); } catch { /* Chromium locks */ }
  }
}

(async () => {
  const watchdog = setTimeout(() => { console.error('WATCHDOG: local GUI test timed out'); cleanup(); process.exit(2); }, 600000);

  // The test drives the real production renderer, not Vite: build once if the
  // checked-in output is missing. This keeps ports free and avoids stale HMR.
  if (!fs.existsSync(path.join(PROJ, 'dist', 'index.html')) || !fs.existsSync(path.join(PROJ, 'dist-electron', 'main.js'))) {
    console.log('build output missing; running npm run build...');
    const build = spawnSync('npm', ['run', 'build'], { cwd: PROJ, stdio: 'inherit', shell: process.platform === 'win32' });
    if (build.status !== 0) { clearTimeout(watchdog); process.exit(1); }
  }

  tmpAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-local-gui-'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const mockPort = server.address().port;
  console.log('mock provider: http://127.0.0.1:' + mockPort + '/v1');
  console.log('isolated profile: ' + tmpAppData + '\n');

  const cdpPort = 9800 + Math.floor(Math.random() * 150);
  electron = spawn(electronExe, [
    '--remote-debugging-port=' + cdpPort,
    '--user-data-dir=' + tmpAppData,
    '.'
  ], {
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: PROJ,
    env: {
      ...process.env,
      APPDATA: tmpAppData,
      OPENPLOT_DATA_DIR: tmpAppData,
      ELECTRON_ENABLE_LOGGING: '1'
    }
  });
  let elOut = '';
  electron.stdout.on('data', (d) => { elOut += d; if (elOut.length > 4000) elOut = elOut.slice(-2000); });
  electron.stderr.on('data', (d) => { elOut += d; if (elOut.length > 4000) elOut = elOut.slice(-2000); });
  electron.on('exit', (code) => {
    if (!cleaningUp) {
      console.error('ELECTRON EXITED code=' + code + '\n' + elOut.slice(-1500));
      process.exit(3);
    }
  });

  await waitUntil(async () => {
    try { return (await fetch('http://127.0.0.1:' + cdpPort + '/json/list')).ok; } catch { return false; }
  }, 60000, 'CDP endpoint');
  cdp = await connectCdp(cdpPort);
  console.log('CDP connected\n');

  const run = async (label, fn) => {
    console.log('[' + label + ']');
    try { await fn(); } catch (e) {
      failures++;
      console.error('  FAIL: ' + label + ' threw: ' + String(e.message || e).slice(0, 300));
    }
  };

  let chatId = '';
  let setupIds = {};

  await run('boot: isolated profile and a local mock provider', async () => {
    await waitUntil(
      () => cdp.evalJS("typeof window.inkwell !== 'undefined' && typeof window.inkwell.dbCall === 'function'"),
      90000, 'app bridge'
    );
    // The profile is a fresh mkdtemp directory, so no resetAll: that call
    // intentionally deletes settings rows (including agent.md) and the running
    // renderer would see empty lanes until the next app start.
    await waitUntil(() => cdp.evalJS("!!window.useData && !!window.useSettings && !!window.useSettings.getState().version"), 60000, 'stores');

    const setup = await cdp.evalJS(`(async()=>{
      const local = await window.inkwell.dbCall('createProvider', {
        name:'Local Mock', baseUrl:'http://127.0.0.1:${mockPort}/v1', apiKey:'',
        enabled:true, models:['mock-local'], kind:'openai', local:true
      });
      const remote = await window.inkwell.dbCall('createProvider', {
        name:'Remote Mock', baseUrl:'https://ollama.example.com/v1', apiKey:'',
        enabled:true, models:[], kind:'openai', local:false
      });
      const chat = await window.inkwell.dbCall('createChat', { title:'Local thinking', workspace:'chat' });
      await window.useData.getState().load();
      await window.useSettings.getState().load();
      await window.useSettings.getState().set('defaultModel','mock-local');
      await window.useSettings.getState().set('thinkingEnabled',false);
      await window.useSettings.getState().set('lastSeenVersion', window.useSettings.getState().version);
      await window.useData.getState().reloadChatRelated();
      window.useData.getState().setActiveChat(chat.data.id);
      return {
        chatId: chat.data.id,
        localId: local.data.id,
        remoteId: remote.data.id,
        route: window.useData.getState().route
      };
    })()`);
    setupIds = setup || {};
    chatId = setupIds.chatId || '';
    check('two providers and one chat exist', !!setup && setup.route === 'chat' && !!chatId, JSON.stringify(setup));
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.comp-box textarea')"), 20000, 'chat composer');
    check('chat composer is ready', true);
  });

  await run('local thinking: request, banner, dismiss', async () => {
    await cdp.evalJS(`(function(){var ta=document.querySelector('.comp-box textarea');${setReactArea}(ta,'BANNER probe');})()`);
    await cdp.evalJS("document.querySelector('.send-btn').click()");
    await waitUntil(
      () => cdp.evalJS("[...document.querySelectorAll('.msg.assistant .content')].some(function(e){return e.textContent.includes('Banner test reply.');})"),
      45000, 'assistant reply'
    );

    const req = seen.filter((r) => r.stream !== false).pop();
    check('thinking off reaches the provider as reasoning_effort "none"',
      !!req && req.reasoning_effort === 'none', JSON.stringify(req || null));
    check('the lean Local AI prompt (not the cloud v3 text) was sent',
      !!req && /local-first story collaborator/.test(req.system) && !/Keep context lean/.test(req.system),
      (req?.system || '').slice(0, 120));

    await waitUntil(() => cdp.evalJS("!!document.querySelector('.local-think-note')"), 10000, 'local thinking banner');
    const banner = await cdp.evalJS("document.querySelector('.local-think-note').textContent.trim()");
    check('banner explains the ignored thinking-off', /reasoning/i.test(banner) && /local/i.test(banner), banner);
    await cdp.evalJS("document.querySelector('.local-think-note button').click()");
    await waitUntil(() => cdp.evalJS("!document.querySelector('.local-think-note')"), 5000, 'banner dismissed');
    check('banner is dismissible', true);
  });

  await run('providers: mark a public endpoint as local', async () => {
    await cdp.evalJS("window.useData.getState().navigate('settings')");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.settings-nav')"), 15000, 'settings shell');
    await cdp.evalJS("(function(){var b=[...document.querySelectorAll('.settings-nav button')].find(function(x){return /providers|penyedia/i.test(x.textContent);});if(b)b.click();return !!b;})()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.provider-card')"), 15000, 'provider cards');

    const toggled = await cdp.evalJS(`(function(){
      var cards=[...document.querySelectorAll('.provider-card')];
      var card=cards.find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(!card) return 'no-card';
      var box=card.querySelector('[data-testid="provider-local"]');
      if(!box) return 'no-toggle';
      box.click();
      return 'clicked';
    })()`);
    check('a public provider exposes the local-host switch', toggled === 'clicked', String(toggled));

    const saved = await cdp.evalJS(`(function(){
      var cards=[...document.querySelectorAll('.provider-card')];
      var card=cards.find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(!card) return 'no-card';
      var btn=card.querySelector('[data-testid="provider-save"]');
      if(!btn) return 'no-save';
      btn.click();
      return 'saved';
    })()`);
    check('the remote provider can be saved', saved === 'saved', String(saved));
    await waitUntil(() => cdp.evalJS(`window.inkwell.dbCall('listProviders').then(function(r){
      var p=(r.data||[]).find(function(x){ return x.name === 'Remote Mock'; });
      return !!p && Number(p.local) === 1;
    })`), 15000, 'remote local flag persisted');
    const flags = await cdp.evalJS("window.inkwell.dbCall('listProviders').then(function(r){return (r.data||[]).map(function(p){return p.name+':'+Number(p.local);}).join('|');})");
    check('both the created and the hand-marked provider are local', /Local Mock:1/.test(flags) && /Remote Mock:1/.test(flags), flags);

    await cdp.evalJS(`(function(){
      var card=[...document.querySelectorAll('.provider-card')].find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(card) card.scrollIntoView({ block: 'center', behavior: 'instant' });
    })()`);
    await sleep(900);
    await cdp.shot('01-provider-lane-local-en.png');
  });

  await run('agent.md: separate API AI and Local AI lanes', async () => {
    await cdp.evalJS("(function(){var b=[...document.querySelectorAll('.settings-nav button')].find(function(x){return /agent\\.md/i.test(x.textContent);});if(b)b.click();return !!b;})()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('#set-agentmd-editor')"), 15000, 'agent.md editor');
    const tabs = await cdp.evalJS("[...document.querySelectorAll('.agentmd-tabs [role=tab]')].map(function(b){return b.textContent.trim();})");
    check('agent.md offers API AI and Local AI tabs',
      tabs.length === 2 && /API AI/.test(tabs[0]) && /Local AI/.test(tabs[1]), JSON.stringify(tabs));

    await cdp.evalJS("document.querySelector('[data-testid=agentmd-tab-local]').click()");
    await waitUntil(() => cdp.evalJS("document.querySelector('[data-testid=agentmd-tab-local]').getAttribute('aria-selected') === 'true'"), 5000, 'local tab');
    const local = await cdp.evalJS(`(function(){
      var ta=document.querySelector('.agentmd-editor');
      return {
        len: ta.value.length,
        text: ta.value,
        buttons: [...document.querySelectorAll('#set-agentmd-editor .card .row button')].map(function(b){return b.textContent.trim();})
      };
    })()`);
    check('Local AI shows the lean default', local.len > 200 && local.len < 1200 && /local-first story collaborator/.test(local.text), JSON.stringify({ len: local.len }));
    check('Local AI hides the cloud template gallery', !local.buttons.some((b) => /Novelist|Editor|Minimal/.test(b)), JSON.stringify(local.buttons));

    await cdp.evalJS(`(function(){var ta=document.querySelector('.agentmd-editor');${setReactArea}(ta,'LOCAL GUI RULES\\n- Keep it short.');})()`);
    await cdp.evalJS("document.querySelector('[data-testid=agentmd-save]').click()");
    await waitUntil(() => cdp.evalJS(`window.inkwell.dbCall('getAllSettings').then(function(r){
      var rows=(r&&r.data)||r||{};
      return JSON.parse(rows.agentMdLocal).indexOf('LOCAL GUI RULES') === 0;
    })`), 10000, 'local prompt saved');
    check('Save writes the Local AI lane', true);

    await cdp.evalJS("document.querySelector('[data-testid=agentmd-tab-api]').click()");
    await waitUntil(() => cdp.evalJS("document.querySelector('[data-testid=agentmd-tab-api]').getAttribute('aria-selected') === 'true'"), 5000, 'api tab');
    const api = await cdp.evalJS("({len:document.querySelector('.agentmd-editor').value.length,text:document.querySelector('.agentmd-editor').value})");
    check('API AI still shows the untouched v3 default',
      api.len > 2500 && /Keep context lean/.test(api.text), JSON.stringify({ len: api.len }));
    const stored = await cdp.evalJS(`window.inkwell.dbCall('getAllSettings').then(function(r){
      var rows=(r&&r.data)||r||{};
      return { api: JSON.parse(rows.agentMd), local: JSON.parse(rows.agentMdLocal) };
    })`);
    check('the two lanes are stored separately',
      /Keep context lean/.test(stored.api) && stored.local.indexOf('LOCAL GUI RULES') === 0 && stored.api !== stored.local,
      JSON.stringify({ apiLen: stored.api.length, localLen: stored.local.length }));
  });

  await run('Indonesian UI: provider lane, chat badge, thinking note', async () => {
    await cdp.evalJS("window.useSettings.getState().set('lang','id')");
    await waitUntil(() => cdp.evalJS("window.useSettings.getState().lang === 'id'"), 5000, 'Indonesian language');

    const clicked = await cdp.evalJS("(function(){var b=[...document.querySelectorAll('.settings-nav button')].find(function(x){return /provider|penyedia/i.test(x.textContent);});if(b){b.click();return b.textContent.trim();}return null;})()");
    check('the Indonesian nav opens the Providers section', !!clicked, String(clicked));
    await waitUntil(() => cdp.evalJS("!!document.querySelector('[data-testid=provider-lane]')"), 15000, 'provider lane cards');
    const page = await cdp.evalJS(`(function(){
      var h=document.querySelector('.settings-content h1');
      var active=document.querySelector('.settings-nav button.active');
      return {
        lang: window.useSettings.getState().lang,
        heading: h ? h.textContent.trim() : null,
        active: active ? active.textContent.trim() : null,
        lanes: document.querySelectorAll('[data-testid=provider-lane]').length,
        navs: [...document.querySelectorAll('.settings-nav button')].map(function(x){return x.textContent.trim();})
      };
    })()`);
    check('the Providers heading is Indonesian', !!page && /Provider AI/.test(page.heading || ''), JSON.stringify(page));

    const laneLocal = await cdp.evalJS(`(function(){
      var cards=[...document.querySelectorAll('.provider-card')];
      var card=cards.find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(!card) return null;
      var lane=card.querySelector('[data-testid="provider-lane"]');
      var toggle=card.querySelector('[data-testid="provider-local"]');
      return lane && toggle ? {
        label: lane.querySelector('.pl-label').textContent.trim(),
        value: lane.querySelector('.pl-value').textContent.trim(),
        toggle: toggle.closest('label') ? toggle.closest('label').textContent.trim() : ''
      } : null;
    })()`);
    check('the provider card labels the lane in Indonesian',
      !!laneLocal && laneLocal.label === 'Jalur prompt', JSON.stringify(laneLocal));
    check('a local host reads Local AI with the lean prompt',
      !!laneLocal && /Local AI/.test(laneLocal.value) && /prompt ringkas/i.test(laneLocal.value), laneLocal && laneLocal.value);
    check('the local-host switch is Indonesian',
      !!laneLocal && /Server model lokal/.test(laneLocal.toggle), laneLocal && laneLocal.toggle);

    await cdp.evalJS(`(function(){
      var card=[...document.querySelectorAll('.provider-card')].find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(card) card.scrollIntoView({ block: 'center', behavior: 'instant' });
    })()`);
    await sleep(900);
    await cdp.shot('02-provider-lane-local-id.png');

    // Flip the flag without saving: the lane chip must follow the switch live.
    await cdp.evalJS(`(function(){
      var cards=[...document.querySelectorAll('.provider-card')];
      var card=cards.find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(card) card.querySelector('[data-testid="provider-local"]').click();
    })()`);
    await waitUntil(() => cdp.evalJS(`(function(){
      var cards=[...document.querySelectorAll('.provider-card')];
      var card=cards.find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      var lane=card && card.querySelector('[data-testid="provider-lane"] .pl-value');
      return !!lane && /API AI/.test(lane.textContent) && /prompt lengkap/i.test(lane.textContent);
    })()`), 5000, 'API AI lane');
    check('clearing the flag switches the card to the API AI lane', true);
    await sleep(900);
    await cdp.shot('03-provider-lane-api-id.png');

    await cdp.evalJS(`(function(){
      var cards=[...document.querySelectorAll('.provider-card')];
      var card=cards.find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(card) card.querySelector('[data-testid="provider-local"]').click();
    })()`);

    await cdp.evalJS("window.useData.getState().navigate('chat')");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('[data-testid=chat-local-badge]')"), 15000, 'local badge');
    const badge = await cdp.evalJS("(function(){var b=document.querySelector('[data-testid=chat-local-badge]');return {text:b.textContent.trim(),title:b.getAttribute('title')};})()");
    check('the chat header badge reads Lokal', !!badge && badge.text === 'Lokal', JSON.stringify(badge));
    check('the badge tooltip names the active lane in Indonesian',
      !!badge && /Jalur prompt/.test(badge.title) && /Local AI/.test(badge.title), badge && badge.title);
    await cdp.shot('04-chat-local-badge-id.png');

    await cdp.evalJS("document.querySelector('.comp-right .model-btn').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.model-picker-menu .mp-provider')"), 10000, 'model picker');
    const picker = await cdp.evalJS(`(function(){
      var head=document.querySelector('.model-picker-menu .mp-provider-head');
      var badge=head && head.querySelector('[data-testid=model-picker-local]');
      return {
        provider: head && head.querySelector('.mp-provider-name') ? head.querySelector('.mp-provider-name').textContent.trim() : null,
        badge: badge ? badge.textContent.trim() : null,
        localGroups: document.querySelectorAll('.model-picker-menu [data-testid=model-picker-local]').length
      };
    })()`);
    check('the model picker marks the local provider',
      !!picker && picker.provider === 'Local Mock' && picker.badge === 'Lokal' && picker.localGroups === 1,
      JSON.stringify(picker));
    await cdp.shot('05-model-picker-local-id.png');
    await cdp.evalJS("document.querySelector('.comp-right .model-btn').click()");

    await waitUntil(() => cdp.evalJS("!!document.querySelector('.comp-box textarea')"), 10000, 'composer (id)');
    await cdp.evalJS(`(function(){var ta=document.querySelector('.comp-box textarea');${setReactArea}(ta,'BANNER probe');})()`);
    await cdp.evalJS("document.querySelector('.send-btn').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.local-think-note')"), 45000, 'Indonesian thinking note');
    const note = await cdp.evalJS("document.querySelector('.local-think-note').textContent.trim()");
    check('the local thinking note is Indonesian', /Server lokal/i.test(note) && /Thinking dimatikan/i.test(note), note);
    await cdp.shot('06-thinking-note-id.png');
  });

  await run('narrow viewport: badge, picker and lane at 900x720', async () => {
    await cdp.evalJS("(function(){var b=document.querySelector('.local-think-note button');if(b)b.click();})()");
    await cdp.cmd('Emulation.setDeviceMetricsOverride', {
      width: 900, height: 720, deviceScaleFactor: 1, mobile: false
    });
    await sleep(700);

    const chat = await cdp.evalJS(`(function(){
      var badge=document.querySelector('[data-testid=chat-local-badge]');
      var model=document.querySelector('.cc-model');
      var header=document.querySelector('.chat-header');
      var r=badge?badge.getBoundingClientRect():null;
      var hr=header?header.getBoundingClientRect():null;
      return {
        vw: window.innerWidth, vh: window.innerHeight,
        scrollW: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
        badge: !!r && r.width > 0 && r.height > 0,
        badgeLeft: r?Math.round(r.left):null, badgeRight: r?Math.round(r.right):null,
        badgeText: badge?badge.textContent.trim():null,
        modelHidden: model?getComputedStyle(model).display==='none':false,
        headerRight: hr?Math.round(hr.right):null,
        headerHeight: hr?Math.round(hr.height):null
      };
    })()`);
    check('the chat header fits 900px and hides the long model name',
      !!chat && chat.vw === 900 && chat.modelHidden && chat.badge
        && chat.badgeRight <= chat.vw && chat.scrollW <= chat.vw + 1,
      JSON.stringify(chat));
    check('the Local badge survives the narrow header',
      !!chat && chat.badgeText === 'Lokal', JSON.stringify(chat));
    await cdp.shot('07-chat-narrow-900.png');

    await cdp.evalJS("document.querySelector('.comp-right .model-btn').click()");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.model-picker-menu .mp-provider')"), 10000, 'narrow model picker');
    const picker = await cdp.evalJS(`(function(){
      var menu=document.querySelector('.model-picker-menu');
      var pop=menu?menu.closest('.ui-popover'):null;
      var badge=menu?menu.querySelector('[data-testid=model-picker-local]'):null;
      var r=(pop||menu).getBoundingClientRect();
      return {
        vw: window.innerWidth, vh: window.innerHeight,
        left: Math.round(r.left), right: Math.round(r.right),
        top: Math.round(r.top), bottom: Math.round(r.bottom),
        local: badge?badge.textContent.trim():null
      };
    })()`);
    check('the model picker stays inside a 900px viewport',
      !!picker && picker.left >= 0 && picker.right <= picker.vw
        && picker.top >= 0 && picker.bottom <= picker.vh,
      JSON.stringify(picker));
    check('the picker keeps the Local marker at 900px',
      !!picker && picker.local === 'Lokal', JSON.stringify(picker));
    await cdp.shot('08-model-picker-narrow-900.png');
    await cdp.evalJS("document.querySelector('.comp-right .model-btn').click()");

    await cdp.evalJS("window.useData.getState().navigate('settings')");
    await waitUntil(() => cdp.evalJS("!!document.querySelector('.settings-nav')"), 15000, 'settings at 900px');
    const nav = await cdp.evalJS("(function(){var b=[...document.querySelectorAll('.settings-nav button')].find(function(x){return /provider|penyedia/i.test(x.textContent);});if(b){b.click();return b.textContent.trim();}return null;})()");
    check('Providers is still reachable at 900px', !!nav, String(nav));
    await waitUntil(() => cdp.evalJS("!!document.querySelector('[data-testid=provider-lane]')"), 15000, 'provider lane at 900px');
    await cdp.evalJS(`(function(){
      var card=[...document.querySelectorAll('.provider-card')].find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      if(card) card.scrollIntoView({ block: 'center', behavior: 'instant' });
    })()`);
    await sleep(600);
    const lane = await cdp.evalJS(`(function(){
      var card=[...document.querySelectorAll('.provider-card')].find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      var chip=card?card.querySelector('[data-testid=provider-lane] .pl-value'):null;
      var label=card?card.querySelector('[data-testid=provider-lane] .pl-label'):null;
      var r=chip?chip.getBoundingClientRect():null;
      return {
        vw: window.innerWidth,
        scrollW: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
        label: label?label.textContent.trim():null,
        value: chip?chip.textContent.trim():null,
        left: r?Math.round(r.left):null, right: r?Math.round(r.right):null,
        cardRight: card?Math.round(card.getBoundingClientRect().right):null
      };
    })()`);
    check('the provider lane fits the narrow settings pane',
      !!lane && lane.left >= 0 && lane.right <= lane.vw && lane.scrollW <= lane.vw + 1,
      JSON.stringify(lane));
    check('the lane stays localized at 900px',
      !!lane && lane.label === 'Jalur prompt' && /Local AI/.test(lane.value || ''),
      JSON.stringify(lane));
    const fields = await cdp.evalJS(`(function(){
      var card=[...document.querySelectorAll('.provider-card')].find(function(c){
        return [...c.querySelectorAll('input')].some(function(i){ return i.value === 'Remote Mock'; });
      });
      var name=card?card.querySelector('.head input:not([type=checkbox])'):null;
      var url=card?card.querySelector('.grid input'):null;
      var content=document.querySelector('.settings-content');
      return {
        nameWidth: name?Math.round(name.getBoundingClientRect().width):null,
        nameFits: name?name.scrollWidth <= name.clientWidth + 1:false,
        urlWidth: url?Math.round(url.getBoundingClientRect().width):null,
        urlFits: url?url.scrollWidth <= url.clientWidth + 1:false,
        contentWidth: content?Math.round(content.getBoundingClientRect().width):null
      };
    })()`);
    check('the provider fields are wide enough at 900px',
      !!fields && fields.nameFits && fields.urlFits && fields.contentWidth >= 500,
      JSON.stringify(fields));
    await cdp.shot('09-provider-lane-narrow-900.png');

    await cdp.cmd('Emulation.clearDeviceMetricsOverride');
    await sleep(400);
  });

  clearTimeout(watchdog);
  cleanup();
  console.log(failures === 0 ? '\nALL LOCAL GUI TESTS PASSED' : '\n' + failures + ' LOCAL GUI TEST(S) FAILED');
  if (SHOTS && failures === 0) console.log('screenshots: .tmp-shots/v1.3.6-local');
  await sleep(300);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('FATAL:', e);
  cleanup();
  process.exit(1);
});
