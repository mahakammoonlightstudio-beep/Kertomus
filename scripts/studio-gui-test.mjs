/**
 * v1.3.5 project studio GUI test (ASCII only).
 *
 * Boots Vite + Electron against an isolated profile, seeds two books, then
 * drives the REAL interface:
 *   - the global New project dialog (title, genre, chapter target, cover);
 *   - the Writing shelf and the Bible rail, including Markdown reading;
 *   - Focus mode (side panels hidden, Escape restores them);
 *   - importing MD + TXT files straight into the Bible rail through the
 *     dev-only dialog seam (no OS dialog needed).
 *
 * Screenshots are captured for visual review into .tmp-shots/v1.3.5/ by
 * default. Override with STUDIO_SHOT_DIR.
 *
 * Run: node scripts/studio-gui-test.mjs
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronExe = require('electron');
const PROJ = path.resolve(import.meta.dirname, '..');
const OUT = process.env.STUDIO_SHOT_DIR
  ? path.resolve(process.env.STUDIO_SHOT_DIR)
  : path.join(PROJ, '.tmp-shots', 'v1.3.5');
const VITE_PORT = Number(process.env.STUDIO_VITE_PORT) || (5200 + Math.floor(Math.random() * 200));

let failures = 0;
const check = (name, cond, detail = '') => {
  if (cond) console.log('  PASS: ' + name);
  else { failures++; console.error('  FAIL: ' + name + (detail ? ' — ' + detail : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, timeoutMs, label) {
  const t0 = Date.now();
  let lastErr = '';
  while (Date.now() - t0 < timeoutMs) {
    try { if (await fn()) return; } catch (e) { lastErr = String(e.message || e).slice(0, 140); }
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

// --------------------------------------------------------------- CDP client ---
async function connectCdp(port) {
  let list = [];
  const findAppPage = () => list.find((t) => t.type === 'page' && t.url.startsWith(`http://localhost:${VITE_PORT}`));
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
    const id = ++msgId;
    const timer = setTimeout(() => { pending.delete(id); rej(new Error('CDP timeout: ' + method)); }, 30000);
    pending.set(id, {
      res: (v) => { clearTimeout(timer); res(v); },
      rej: (e) => { clearTimeout(timer); rej(e); }
    });
    try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { clearTimeout(timer); rej(e); }
  });
  await send('Page.enable').catch(() => {});
  return {
    send,
    async evalJS(expr) {
      const r = await withTimeout(
        send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }),
        25000, expr.slice(0, 80)
      );
      if (r.exceptionDetails) throw new Error('page error: ' + String(r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
      return r.result?.value;
    },
    async shot(file) {
      fs.mkdirSync(OUT, { recursive: true });
      let lastErr;
      // A plain surface capture follows the OS window, which is smaller than
      // the emulated 1360x880 viewport on a scaled desktop and crops the right
      // edge. Capture the whole emulated viewport instead, with a clip fallback.
      const attempts = [
        { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1360, height: 880, scale: 1.5 } },
        { format: 'png', captureBeyondViewport: true },
        { format: 'png', captureBeyondViewport: false, fromSurface: false }
      ];
      for (const params of attempts) {
        try {
          const r = await send('Page.captureScreenshot', params);
          fs.writeFileSync(path.join(OUT, file), Buffer.from(r.data, 'base64'));
          return;
        } catch (e) { lastErr = e; await sleep(400); }
      }
      throw lastErr;
    },
    close: () => { try { ws.close(); } catch { /* closed */ } }
  };
}

const setReactInput = `(function(el,val){var p=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value');p.set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));})`;

async function prewarmVite(base) {
  const seen = new Set();
  const queue = ['/src/main.tsx'];
  const workers = Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const url = queue.shift();
      if (!url || seen.has(url) || seen.size > 400) continue;
      seen.add(url);
      try {
        const res = await fetch(base + url);
        if (!res.ok) continue;
        const text = await res.text();
        const re = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
        let m;
        while ((m = re.exec(text))) {
          const spec = m[1];
          if (spec.startsWith('/')) { queue.push(spec); continue; }
          if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
          const abs = new URL(spec, base + url);
          if (abs.origin === new URL(base).origin) queue.push(abs.pathname + abs.search);
        }
      } catch { /* warm-up only */ }
    }
  });
  await Promise.all(workers);
}

// ------------------------------------------------------------------- main -----
(async () => {
  const watchdog = setTimeout(() => { console.error('WATCHDOG: studio GUI test timed out'); process.exit(2); }, 600000);
  fs.mkdirSync(OUT, { recursive: true });

  const dialogDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-studio-files-'));
  fs.writeFileSync(path.join(dialogDir, 'lore-notes.md'), [
    '# The Salt Archive',
    'A drowned **archive** below the customs house, older than the town.',
    '',
    '## Rules',
    '- Names are shelved, not burned.',
    '- The tide may read a ledger, but never edit one.',
    '',
    '# The Tide Ledger',
    'Every debt the harbour forgets is written here in water.',
    '',
    '## Rumour',
    'The ledger has a page for each keeper, and Mira\'s is still blank.'
  ].join('\n'));
  fs.writeFileSync(path.join(dialogDir, 'field-notes.txt'),
    'The seventh lantern was seen burning on the mole long after midnight. No keeper admits to trimming it.');

  const tmpAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-studio-gui-'));
  const base = `http://localhost:${VITE_PORT}`;
  const vite = spawn(process.execPath, [path.join(PROJ, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(VITE_PORT), '--strictPort'], {
    stdio: 'ignore', cwd: PROJ
  });
  let electron = null;
  let cdp = null;
  let cleaningUp = false;

  try {
    await waitUntil(async () => { try { return (await fetch(base)).ok; } catch { return false; } }, 120000, 'vite ready');
    console.log('vite ready on ' + VITE_PORT);
    const warm = Date.now();
    await prewarmVite(base);
    console.log('vite prewarmed in ' + ((Date.now() - warm) / 1000).toFixed(1) + 's');

    const cdpPort = 10600 + Math.floor(Math.random() * 250);
    electron = spawn(electronExe, ['--remote-debugging-port=' + cdpPort, '--user-data-dir=' + tmpAppData, '.'], {
      stdio: ['ignore', 'pipe', 'pipe'], cwd: PROJ,
      env: {
        ...process.env,
        INKWELL_DEV: '1',
        OPENPLOT_DEV_URL: base,
        APPDATA: tmpAppData,
        OPENPLOT_DATA_DIR: tmpAppData,
        INKWELL_E2E_DIALOG_DIR: dialogDir,
        ELECTRON_ENABLE_LOGGING: '1'
      }
    });
    let elLog = '';
    electron.stdout.on('data', (d) => { elLog = (elLog + d).slice(-2000); });
    electron.stderr.on('data', (d) => { elLog = (elLog + d).slice(-4000); });
    let consoleErrors = [];
    electron.stderr.on('data', (d) => {
      const s = d.toString();
      if (/ERROR:CONSOLE\(\d+\)/.test(s) && !/Autofill|React DevTools|Electron Security Warning/.test(s)) {
        consoleErrors.push(s.slice(0, 220));
      }
    });
    electron.on('exit', (code) => {
      if (!cleaningUp) { console.error('ELECTRON EXITED code=' + code + '\n' + elLog.slice(-1500)); process.exit(3); }
    });

    await waitUntil(async () => { try { return (await fetch('http://127.0.0.1:' + cdpPort + '/json/list')).ok; } catch { return false; } }, 60000, 'CDP endpoint');
    cdp = await connectCdp(cdpPort);
    console.log('CDP connected\n');

    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 880, deviceScaleFactor: 1.5, mobile: false }).catch(() => {});

    const runJS = (expr) => cdp.evalJS(expr);
    const db = (op, payload = {}) => runJS(
      `(async()=>{const r=await window.inkwell.dbCall(${JSON.stringify(op)}, ${JSON.stringify(payload)});`
      + `if(r&&r.error)throw new Error(r.error);return r&&r.data!==undefined?r.data:r;})()`
    );
    const nav = (route) => runJS(`window.useData.getState().navigate(${JSON.stringify(route)})`);
    const bodyText = () => runJS("(document.body && document.body.innerText) || ''");
    const shot = async (file) => {
      await sleep(450);
      await runJS("document.querySelectorAll('.toast').forEach(function(t){t.click();})");
      await runJS("document.activeElement && document.activeElement.blur && document.activeElement.blur()");
      await cdp.shot(file);
      console.log('  shot ' + file);
    };

    // ---------------------------------------------------------------- boot ----
    await waitUntil(() => runJS("!!document.querySelector('.app')"), 120000, 'app shell');
    await waitUntil(() => runJS("!!window.useSettings && !!window.useSettings.getState().version"), 30000, 'settings');
    await runJS("window.useSettings.getState().set('lastSeenVersion', window.useSettings.getState().version)");
    await runJS("window.useSettings.getState().set('theme', 'scriptorium')");
    // Deterministic layout: the sidebar-slide transition otherwise leaves the
    // capture mid-flight in a backgrounded Electron window.
    await runJS("window.useSettings.getState().set('motion', 'reduced')");

    // ---------------------------------------------------------- first run ----
    await waitUntil(() => runJS("!!document.querySelector('.setup-card')"), 20000, 'setup checklist');
    const setupInfo = await runJS(`JSON.stringify({
      title: (document.querySelector('.setup-title')||{}).textContent || '',
      rows: document.querySelectorAll('.setup-step').length,
      done: document.querySelectorAll('.setup-step.is-done').length,
      progress: (document.querySelector('.setup-progress')||{}).textContent || ''
    })`);
    const si = JSON.parse(setupInfo);
    check('first run: the checklist starts with three undone steps',
      si.title === 'Set up your studio' && si.rows === 3 && si.done === 0 && /0 of 3/.test(si.progress), setupInfo);
    await shot('00-home-setup.png');
    await runJS("document.querySelector('.setup-dismiss').click()");
    await waitUntil(() => runJS("!document.querySelector('.setup-card')"), 8000, 'setup dismissed');
    check('first run: dismissing the checklist is remembered locally',
      (await runJS("localStorage.getItem('openplot.setupChecklist.v1')")) === '1');
    // Re-enable it for the post-seed auto-detect check. The dismissed React
    // state belongs to the screen we are about to unmount, so this is safe.
    await runJS("localStorage.removeItem('openplot.setupChecklist.v1')");

    // ---------------------------------------------------------- empty pages --
    await nav('notes');
    await waitUntil(() => runJS("!!document.querySelector('.notes-list .empty-panel')"), 20000, 'notes empty state');
    const emptyNotes = JSON.parse(await runJS(`JSON.stringify({
      panel: document.querySelector('.notes-list .empty-panel').innerText,
      duplicate: !!document.querySelector('.note-placeholder .primary')
    })`));
    check('empty: Notes explains where notes come from and offers one New note',
      /Plan, then write/.test(emptyNotes.panel) && /New note/.test(emptyNotes.panel) && emptyNotes.duplicate === false, JSON.stringify(emptyNotes));
    await shot('09-empty-notes.png');

    await nav('story');
    await waitUntil(() => runJS("!!document.querySelector('.story-list .empty-panel')"), 20000, 'bible empty state');
    const emptyStory = JSON.parse(await runJS(`JSON.stringify({
      panel: document.querySelector('.story-list .empty-panel').innerText,
      actions: (document.querySelector('.story-actions')||{}).innerText || ''
    })`));
    check('empty: the Bible names the first entry and keeps its actions above',
      /The first entry starts here/.test(emptyStory.panel) && /New entry/.test(emptyStory.actions) && /Import/.test(emptyStory.actions), JSON.stringify(emptyStory));
    await shot('10-empty-bible.png');

    await nav('chapters');
    await waitUntil(() => runJS("!!document.querySelector('.chapter-empty')"), 20000, 'chapters empty state');
    const emptyChapters = JSON.parse(await runJS(`JSON.stringify({
      panel: document.querySelector('.chapter-empty').innerText,
      action: (document.querySelector('.chapter-list .primary')||{}).innerText || ''
    })`));
    check('empty: Chapters explains the first page while New chapter stays in the list',
      /A blank manuscript/.test(emptyChapters.panel) && /New chapter/.test(emptyChapters.action), JSON.stringify(emptyChapters));
    await shot('11-empty-chapters.png');

    await nav('flow');
    await waitUntil(() => runJS("!!document.querySelector('.flow-empty')"), 20000, 'flow empty state');
    const emptyFlow = await runJS("document.querySelector('.flow-empty').innerText");
    check('empty: Flow names the missing book and offers to create one',
      /The board needs a book/.test(emptyFlow) && /New book/.test(emptyFlow), emptyFlow);
    await shot('12-empty-flow.png');

    await db('resetAll');
    await db('createProvider', {
      name: 'Local story model', baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'sk-studio-demo',
      enabled: true, models: ['story-writer-8b'], kind: 'openai'
    });

    const p1 = await db('createProject', {
      name: 'The Lantern Keeper',
      description: 'A harbour mystery about a lantern-keeper whose exact count is the only honest ledger in a city that trades in borrowed names.',
      context: 'Cold sea-margin fantasy. Quiet dread over gore. Past tense default.',
      format: 'novel', rating: 'teen', genre: 'Fantasy',
      target_chapters: 18, target_words: 80000
    });
    await db('createProject', {
      name: 'Salt & Orchard',
      description: 'Three sisters, one orchard, and the summer the sea came inland.',
      format: 'book', rating: 'family', genre: 'Literary',
      target_chapters: 24, target_words: 65000
    });

    const entries = [
      ['character', 'Mira Calloway', [
        '**Lantern-keeper** of Pale Harbours for fifteen years.',
        '',
        '## Wants',
        '- To keep the count exact.',
        '',
        '## Secret',
        'She has seen the seventh lantern answer in her own handwriting.'
      ].join('\n'), ['lead', 'keeper']],
      ['location', 'Pale Harbours', 'Grey water, crowstep roofs, and fourteen keeper lanterns along the south mole.', ['setting']],
      ['item', 'The Seventh Lantern', 'Kept dark by rule. Its wick is shaped like a strip of ledger paper.', ['mystery']],
      ['lore', 'The Tide of Names', 'Names arrive on the morning tide and must be paid for, in work or memory.', ['canon']],
      ['world', 'The Ashen Reach', 'A cold sea-margin province where names are currency.', ['worldbuilding']]
    ];
    for (const [kind, title, content, tags] of entries) {
      await db('createStory', { projectId: p1.id, kind, title, content, tags });
    }

    const ch1 = await db('createChapter', {
      projectId: p1.id,
      title: 'Chapter 1 — Low Tide',
      content: [
        'The tide went out at Pale Harbours the way it always did: reluctantly, and taking something with it.',
        'Mira Calloway counted the lanterns twice before she lit the first. Fourteen along the south mole, six on the roofs of the customs house, and the great harbour light above them all.',
        'Tonight the count held. Tonight, for the first time, Mira wished it hadn\'t.'
      ].join('\n\n'),
      status: 'done'
    });
    const ch2 = await db('createChapter', {
      projectId: p1.id,
      title: 'Chapter 2 — The Harbour of Pale Lanterns',
      content: 'Customs opens at eight, which at Pale Harbours is a suggestion. Mira was there at seven, with her book and her key and the patience of someone who has decided to be a problem.',
      status: 'draft'
    });
    await runJS("window.useData.getState().load()");
    await runJS(`window.useData.getState().setActiveProject(${JSON.stringify(p1.id)})`);
    await sleep(500);

    // ------------------------------------------------ home: continue + done --
    await nav('home');
    await waitUntil(() => runJS("!!document.querySelector('.continue-card.is-welcome')"), 20000, 'welcome continue card');
    const welcomeContinue = await runJS(`JSON.stringify({
      project: document.querySelector('.continue-card').dataset.project,
      chapter: document.querySelector('.continue-card').dataset.chapter,
      text: document.querySelector('.continue-card').innerText,
      setup: !!document.querySelector('.setup-card')
    })`);
    const wc = JSON.parse(welcomeContinue);
    check('continue: Home resumes the last written chapter',
      wc.project === p1.id && wc.chapter === ch2.id && /The Lantern Keeper/.test(wc.text) && /Chapter 2/.test(wc.text), welcomeContinue);
    check('continue: the setup checklist hides once all three steps are true', wc.setup === false, welcomeContinue);
    await shot('00b-home-continue.png');
    await runJS("document.querySelector('.continue-card .cc-action').click()");
    await waitUntil(
      () => runJS(`window.useData.getState().route === 'write' && window.useData.getState().writingChapterId === ${JSON.stringify(ch2.id)}`),
      20000, 'resume chapter'
    );
    check('continue: the button lands on the exact chapter, not the book cover',
      (await runJS("window.useData.getState().writingChapterId")) === ch2.id);

    // ------------------------------------------------------------- projects ----
    await nav('projects');
    await waitUntil(() => runJS("!!document.querySelector('.project-hero h2')"), 20000, 'project hero');
    await waitUntil(async () => (await bodyText()).includes('The Lantern Keeper'), 15000, 'seeded project');
    const projectsView = await runJS(`JSON.stringify({
      rows: document.querySelectorAll('.project-row').length,
      cover: !!document.querySelector('.project-hero .book-cover .bc-cloth'),
      hero: (document.querySelector('.project-hero h2')||{}).textContent || '',
      targets: (document.querySelector('.ph-progress')||{}).innerText || ''
    })`);
    const pv = JSON.parse(projectsView);
    check('projects: both books are on the shelf', pv.rows >= 2, projectsView);
    check('projects: the hero shows the fallback cloth cover', pv.cover === true);
    check('projects: chapter and word targets are visible', /The Lantern Keeper/.test(pv.hero) && /18/.test(pv.targets) && /80,000/.test(pv.targets), pv.targets);
    await shot('01-projects.png');

    // ------------------------------------------------ new project dialog ------
    await runJS("document.querySelector('.projects-head > button').click()");
    await waitUntil(() => runJS("!!document.querySelector('.np-layout')"), 10000, 'new project dialog');
    const modalInitial = await runJS(`JSON.stringify({
      cover: !!document.querySelector('.np-cover-col .book-cover.cover-lg'),
      createDisabled: document.querySelector('.ui-modal-foot .primary').disabled,
      title: (document.querySelector('.ui-modal-head h3')||{}).textContent || ''
    })`);
    const mi = JSON.parse(modalInitial);
    check('new book: the dialog opens with a large cover and a disabled Create', mi.cover && mi.createDisabled && /Start a new book/.test(mi.title), modalInitial);

    await runJS(`(function(){var xs=document.querySelectorAll('.np-form input');
      var set=${setReactInput};
      set(xs[0],'The Salt Orchard'); set(xs[1],'Literary');
      set(xs[2],'Three sisters inherit an orchard that the sea keeps trying to remember.');
      set(xs[3],'9'); set(xs[4],'45000');
      return xs.length;})()`);
    await sleep(250);
    check('new book: Create enables once the title is filled', (await runJS("!document.querySelector('.ui-modal-foot .primary').disabled")) === true);
    await shot('02-new-project.png');
    await runJS("document.querySelector('.ui-modal-foot .primary').click()");
    await waitUntil(() => runJS("!document.querySelector('.np-layout')"), 15000, 'dialog closes');
    await waitUntil(async () => (await bodyText()).includes('The Salt Orchard'), 15000, 'created project');
    const created = JSON.parse(await runJS("JSON.stringify(window.useData.getState().projects.find(function(p){return p.name==='The Salt Orchard';}) || null)"));
    check('new book: the project is created with its metadata',
      !!created && created.genre === 'Literary' && Number(created.target_chapters) === 9 && Number(created.target_words) === 45000 && created.format === 'novel',
      JSON.stringify(created));
    check('new book: the dialog lands on the new project', (await runJS("window.useData.getState().route")) === 'projects');

    // ---------------------------------------------------------------- shelf ---
    await runJS("window.useData.getState().setActiveProject(null)");
    await nav('write');
    await waitUntil(() => runJS("document.querySelectorAll('.shelf-book').length >= 3"), 20000, 'writing shelf');
    const shelf = await runJS(`JSON.stringify({
      books: document.querySelectorAll('.shelf-book').length,
      covers: document.querySelectorAll('.shelf-book .book-cover').length,
      colophon: !!document.querySelector('.shelf-colophon'),
      continueProject: (document.querySelector('.continue-card')||{}).dataset ? document.querySelector('.continue-card').dataset.project : '',
      continueText: (document.querySelector('.continue-card')||{}).innerText || '',
      titlesFit: [...document.querySelectorAll('.shelf-book')].every(function(card){
        var t=card.querySelector('.sb-title'), b=card.querySelector('.sb-body');
        return t && b && t.getBoundingClientRect().right <= b.getBoundingClientRect().right + 1;
      })
    })`);
    const sh = JSON.parse(shelf);
    check('shelf: every book has a cover and the colophon renders', sh.books >= 3 && sh.covers === sh.books && sh.colophon, shelf);
    check('shelf: long titles wrap inside the card instead of covering the chevron', sh.titlesFit === true, shelf);
    check('shelf: Continue follows the chapter that moved last, not the newest empty book',
      sh.continueProject === p1.id && /The Lantern Keeper/.test(sh.continueText) && /Chapter 2/.test(sh.continueText), shelf);
    await shot('03-writing-shelf.png');

    // ------------------------------------------------------- writing + bible --
    await runJS(`window.useData.getState().setActiveProject(${JSON.stringify(p1.id)})`);
    await nav('write');
    await waitUntil(() => runJS("!!document.querySelector('.write-text')"), 20000, 'writing board');
    const writingMetrics = await runJS(`JSON.stringify((function(){
      var r=function(sel){var e=document.querySelector(sel); if(!e)return null; var b=e.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),sw:e.scrollWidth,cw:e.clientWidth};};
      return {inner:[innerWidth,innerHeight], dpr:devicePixelRatio, doc:[document.documentElement.scrollWidth,document.documentElement.clientWidth], body:[document.body.scrollWidth,document.body.clientWidth], app:r('.app'), main:r('.main'), page:r('.write-page'), head:r('.write-head'), headRight:r('.write-head-right'), bodyEl:r('.write-body'), ai:r('.write-ai'), board:r('.write-board')};
    })())`);
    console.log('  writing metrics: ' + writingMetrics);
    const wm = JSON.parse(writingMetrics);
    check('writing: the header and page fit the window without horizontal overflow',
      wm.doc[0] <= wm.doc[1] + 1 && wm.headRight.x + wm.headRight.w <= wm.inner[0], writingMetrics);
    await runJS("document.querySelectorAll('.write-rail-tabs button')[1].click()");
    await waitUntil(() => runJS("!!document.querySelector('.bible-rail')"), 10000, 'bible rail');
    check('bible rail: entries are listed beside the manuscript',
      (await runJS("document.querySelectorAll('.bible-row').length")) >= 5);
    await shot('04-writing-bible-rail.png');

    await runJS(`(function(){
      var row=[...document.querySelectorAll('.bible-row')].find(function(b){return /Mira Calloway/.test(b.textContent);});
      if(row)row.click(); return !!row;
    })()`);
    await waitUntil(() => runJS("!!document.querySelector('.bible-md')"), 10000, 'bible detail');
    const bibleDetail = await runJS(`JSON.stringify({
      html: document.querySelector('.bible-md').innerHTML,
      chip: (document.querySelector('.write-bible-chip span')||{}).textContent || ''
    })`);
    const bd = JSON.parse(bibleDetail);
    check('bible rail: Markdown is rendered, not shown as source',
      /<strong>Lantern-keeper<\/strong>/.test(bd.html) && /<h2>Wants<\/h2>/.test(bd.html), bd.html.slice(0, 180));
    check('bible rail: the open entry becomes AI context', bd.chip === 'Mira Calloway', bd.chip);
    const detailMetrics = await runJS(`JSON.stringify((function(){
      var r=function(sel){var e=document.querySelector(sel); if(!e)return null; var b=e.getBoundingClientRect(); return {y:Math.round(b.y),h:Math.round(b.height),sh:e.scrollHeight,ch:e.clientHeight};};
      return {rail:r('.write-chapters'), detail:r('.bible-detail'), md:r('.bible-md'), actions:r('.bible-actions')};
    })())`);
    console.log('  bible detail metrics: ' + detailMetrics);
    const dm = JSON.parse(detailMetrics);
    check('bible rail: Markdown scrolls while the entry actions stay in the rail',
      dm.actions.h > 0 && dm.actions.y + dm.actions.h <= dm.rail.y + dm.rail.h + 1, detailMetrics);
    await shot('05-writing-bible-detail.png');

    // ------------------------------------------------------------- focus mode --
    const focusClicked = await runJS(`(function(){
      var b=[...document.querySelectorAll('.write-head-right button')].find(function(x){return /focus/i.test(x.textContent);});
      if(b)b.click(); return !!b;
    })()`);
    check('focus: the Focus control exists', focusClicked === true);
    await waitUntil(() => runJS("!!document.querySelector('.write-page.is-focus')"), 8000, 'focus class');
    await waitUntil(() => runJS("document.querySelector('.app').classList.contains('sidebar-hidden')"), 8000, 'focus hides the app rail');
    const focusState = await runJS(`JSON.stringify((function(){
      var r=function(sel){var e=document.querySelector(sel); if(!e)return null; var b=e.getBoundingClientRect(); return {x:Math.round(b.x),w:Math.round(b.width)};};
      return {
        left: getComputedStyle(document.querySelector('.write-chapters')).display,
        ai: getComputedStyle(document.querySelector('.write-ai')).display,
        sidebar: document.querySelector('.app').classList.contains('sidebar-hidden'),
        board: Math.round(document.querySelector('.write-board').getBoundingClientRect().width),
        metrics: {main:r('.main'), page:r('.write-page'), head:r('.write-head'), title:r('.write-head-title'), board:r('.write-board')}
      };
    })())`);
    console.log('  focus metrics: ' + focusState);
    const focus = JSON.parse(focusState);
    check('focus: both side panels and the app rail step aside', focus.left === 'none' && focus.ai === 'none' && focus.sidebar && focus.board > 700 && focus.metrics.main.x <= 2, focusState);
    await shot('06-focus-mode.png');

    await runJS("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    await waitUntil(() => runJS("!document.querySelector('.write-page.is-focus')"), 8000, 'focus exit');
    const restored = await runJS("getComputedStyle(document.querySelector('.write-chapters')).display !== 'none' && getComputedStyle(document.querySelector('.write-ai')).display !== 'none' && !document.querySelector('.app').classList.contains('sidebar-hidden')");
    check('focus: Escape brings the panels and the app rail back', restored === true);

    // ------------------------------------------------------- import -> bible --
    const beforeImport = await runJS("window.useData.getState().story.length");
    const importClicked = await runJS(`(function(){
      var b=document.querySelector('.bible-rail-head button'); if(b)b.click(); return !!b;
    })()`);
    await waitUntil(() => runJS("!!document.querySelector('.ui-modal-card .import-list')"), 15000, 'import preview');
    const importPreview = await runJS(`JSON.stringify({
      rows: document.querySelectorAll('.import-row').length,
      files: [...document.querySelectorAll('.import-files .tag-chip')].map(function(x){return x.textContent.trim();}),
      text: document.querySelector('.import-list').innerText
    })`);
    const ip = JSON.parse(importPreview);
    check('import: the rail button opens the preview', importClicked === true);
    check('import: MD sections and the TXT file become three entries', ip.rows === 3, importPreview);
    check('import: the preview names the source files', ip.files.some((f) => /lore-notes\.md/.test(f)) && ip.files.some((f) => /field-notes\.txt/.test(f)), ip.files.join('|'));
    check('import: headings become real entry titles', /The Salt Archive/.test(ip.text) && /The Tide Ledger/.test(ip.text), ip.text.slice(0, 200));
    await shot('07-bible-import.png');

    await runJS("document.querySelector('.ui-modal-foot .primary').click()");
    await waitUntil(() => runJS("!document.querySelector('.ui-modal-card')"), 15000, 'import closes');
    await waitUntil(() => runJS("window.useData.getState().story.length >= " + (beforeImport + 3)), 10000, 'imported rows');
    const imported = JSON.parse(await runJS(`JSON.stringify({
      count: window.useData.getState().story.length,
      titles: window.useData.getState().story.map(function(e){return e.title;}),
      openTitle: (document.querySelector('.bible-detail h4')||{}).textContent || '',
      detail: (document.querySelector('.bible-md')||{}).innerText || ''
    })`));
    check('import: three stories were written to the open novel', imported.count === beforeImport + 3, String(imported.count));
    check('import: an imported entry opens in the rail', imported.titles.includes(imported.openTitle), imported.openTitle);
    check('import: the rail now lists the imported entries',
      imported.titles.includes('The Salt Archive') && imported.titles.includes('The Tide Ledger') && imported.titles.includes('field notes'),
      imported.titles.join('|'));
    await runJS("document.querySelector('.bible-back')?.click()");
    await waitUntil(() => runJS("!!document.querySelector('.bible-rail')"), 8000, 'bible list after import');
    await runJS(`(function(){
      var row=[...document.querySelectorAll('.bible-row')].find(function(b){return /The Salt Archive/.test(b.textContent);});
      if(row)row.click(); return !!row;
    })()`);
    await waitUntil(() => runJS(`(document.querySelector('.bible-detail h4')||{}).textContent === 'The Salt Archive'`), 8000, 'imported entry open');
    check('import: imported Markdown renders in the rail',
      (await runJS("document.querySelector('.bible-md').innerHTML.includes('<strong>archive</strong>')")) === true);
    await shot('08-writing-after-import.png');

    check('no renderer console errors', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' || '));

    cleaningUp = true;
    cdp.close();
    try { execSync('taskkill /F /T /PID ' + electron.pid, { shell: 'cmd.exe' }); } catch { /* gone */ }
    try { electron.kill(); } catch { /* gone */ }
    try { vite.kill(); } catch { /* gone */ }
    clearTimeout(watchdog);
    fs.rmSync(dialogDir, { recursive: true, force: true });

    console.log('\n' + (failures === 0 ? 'ALL STUDIO GUI TESTS PASSED' : failures + ' STUDIO GUI TEST(S) FAILED'));
    console.log('screenshots: ' + OUT);
    await sleep(200);
    process.exit(failures === 0 ? 0 : 1);
  } catch (e) {
    console.error('FATAL:', e && e.message ? e.message : e);
    cleaningUp = true;
    try { if (cdp) cdp.close(); } catch { /* closed */ }
    try { if (electron) execSync('taskkill /F /T /PID ' + electron.pid, { shell: 'cmd.exe' }); } catch { /* gone */ }
    try { if (electron) electron.kill(); } catch { /* gone */ }
    try { vite.kill(); } catch { /* gone */ }
    clearTimeout(watchdog);
    process.exit(1);
  }
})();

