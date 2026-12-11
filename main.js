// OpenRA Touch web build: game picker (same games as the Android picker) + engine boot.
import { dotnet } from './_framework/dotnet.js';

const status = document.getElementById('status');
const canvas = document.getElementById('canvas');
const picker = document.getElementById('picker');
const setStatus = (t) => { status.textContent = t; status.style.display = t ? 'block' : 'none'; };

// Same games, order and wording as OpenRA.Android/PickerActivity.cs
const GAMES = [
  { id: 'ra', title: 'Red Alert', tagline: 'Allies vs Soviets', accent: 'rgb(196,64,48)' },
  { id: 'cnc', title: 'Tiberian Dawn', tagline: 'GDI vs Nod', accent: 'rgb(222,168,44)' },
  { id: 'd2k', title: 'Dune 2000', tagline: 'Atreides, Harkonnen, Ordos', accent: 'rgb(204,112,48)' },
  { id: 'neonprecinct', title: 'Neon Precinct', tagline: 'Metro Police vs The Hackers', accent: 'rgb(255,47,208)', builtIn: true },
];

async function fetchRetry(url, kind) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
      return kind === 'json' ? await r.json() : kind === 'text' ? await r.text() : await r.arrayBuffer();
    } catch (e) { last = e; console.warn('[web] fetch retry ' + url + ': ' + e); await new Promise(r => setTimeout(r, 500 * (i + 1))); }
  }
  throw last;
}

// ---------- content detection (reads the IDBFS store directly, before the engine is loaded) ----------
async function supportFiles() {
  return new Promise((resolve) => {
    let req;
    try { req = indexedDB.open('/support'); } catch { resolve(new Set()); return; }
    req.onupgradeneeded = () => { req.transaction.abort(); resolve(new Set()); };
    req.onerror = () => resolve(new Set());
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('FILE_DATA')) { db.close(); resolve(new Set()); return; }
      const keys = db.transaction('FILE_DATA').objectStore('FILE_DATA').getAllKeys();
      keys.onsuccess = () => { db.close(); resolve(new Set(keys.result.map(k => String(k).replace(/^\/support\//, '')))); };
      keys.onerror = () => { db.close(); resolve(new Set()); };
    };
  });
}

async function contentTests() {
  const tests = {};
  try {
    for (const line of (await fetchRetry('content-tests.txt', 'text')).split('\n')) {
      const tab = line.indexOf('\t');
      if (tab > 0) tests[line.slice(0, tab)] = line.slice(tab + 1).trim().split(';').filter(Boolean);
    }
  } catch (e) { console.warn('[web] content-tests.txt', e); }
  return tests;
}

let contentMode = false;
async function renderPicker() {
  const [files, tests] = await Promise.all([supportFiles(), contentTests()]);
  const installed = (g) => g.builtIn || !(tests[g.id]?.length) || tests[g.id].every(f => files.has(f));
  document.getElementById('sub').textContent = contentMode ? 'Download or manage game content' : 'Choose a game';
  document.getElementById('mode').textContent = contentMode ? 'Back to games' : 'Content downloader / installer';
  const cards = document.getElementById('cards');
  cards.innerHTML = '';
  for (const g of GAMES) {
    const ok = installed(g);
    const card = document.createElement('div');
    card.className = 'card' + (ok ? '' : ' missing');
    card.dataset.mod = g.id;
    let st;
    if (g.builtIn) st = contentMode ? 'Built in. Nothing to download.\nClick to play' : 'Click to play';
    else if (contentMode) st = ok ? 'Content installed.\nClick to manage or add more.' : 'Content missing.\nClick to download it.';
    else st = ok ? 'Click to play' : 'Content not installed.\nClick to open the downloader.';
    card.innerHTML = '<div class="stripe"></div><div class="title"></div><div class="tag"></div><div class="st"></div>';
    card.querySelector('.stripe').style.background = g.accent;
    card.querySelector('.title').textContent = g.title;
    card.querySelector('.tag').textContent = g.tagline;
    card.querySelector('.st').textContent = st;
    card.onclick = () => launch(contentMode && !g.builtIn ? g.id + '-content' : g.id);
    cards.appendChild(card);
  }
}
document.getElementById('mode').onclick = () => { contentMode = !contentMode; renderPicker(); };
{
  // Render resolution: fewer pixels = faster on weak or software GPUs; the browser upscales the canvas
  const sel = document.getElementById('rscale');
  sel.value = localStorage.getItem('npRenderScale') || '1';
  sel.onchange = () => localStorage.setItem('npRenderScale', sel.value);
}

// ---------- engine ----------
async function loadPack(FS, name) {
  const [idx, blob] = await Promise.all([fetchRetry('data/' + name + '.json', 'json'), fetchRetry('data/' + name + '.bin', 'bin')]);
  const bytes = new Uint8Array(blob);
  for (const [path, off, len] of idx) {
    const full = '/openra/' + path;
    FS.mkdirTree(full.substring(0, full.lastIndexOf('/')));
    FS.writeFile(full, bytes.subarray(off, off + len));
  }
}

async function mountSupport(FS) {
  // Persist settings, profiles, replays and downloaded game content in IndexedDB.
  FS.mkdirTree('/support');
  try {
    FS.mount(FS.filesystems.IDBFS, {}, '/support');
    await new Promise(r => FS.syncfs(true, () => r()));
    let syncing = false;
    let again = false;
    const sync = () => { if (syncing) { again = true; return; } syncing = true; FS.syncfs(false, () => { syncing = false; if (again) { again = false; sync(); } }); };
    setInterval(sync, 5000);
    window.npSync = sync;
    window.addEventListener('beforeunload', () => FS.syncfs(false, () => {}));
  } catch (e) { console.warn('IDBFS unavailable, settings will not persist', e); }
}

async function importServerContent(FS, game) {
  // serve.py can provide game content: an existing OpenRA install (~/.config/openra/Content/<mod>) or one it
  // downloaded and unpacked itself. Copy anything missing into the IndexedDB-backed support dir.
  let idx;
  try {
    const r = await fetch('np-content/index?mod=' + encodeURIComponent(game));
    if (!r.ok) return;
    idx = await r.json();
  } catch { return; }
  const todo = (idx.files || []).filter(([path, size]) => {
    try { return FS.stat('/support/' + path).size !== size; } catch { return true; }
  });
  let n = 0;
  for (const [path] of todo) {
    setStatus('Loading game content from serve.py… ' + (++n) + '/' + todo.length);
    const r = await fetch('np-content/file?path=' + encodeURIComponent(path));
    if (!r.ok) continue;
    const full = '/support/' + path;
    FS.mkdirTree(full.substring(0, full.lastIndexOf('/')));
    FS.writeFile(full, new Uint8Array(await r.arrayBuffer()));
  }
  if (todo.length) { console.log('[web] imported ' + todo.length + ' content files from ' + idx.root); window.npSync?.(); }
}

function backToPicker() {
  // The engine cannot be restarted in-page: reload into the picker
  try { window.npSync?.(); } catch {}
  setTimeout(() => { location.hash = ''; location.reload(); }, 600);
}

let launched = false;
async function launch(mod) {
  if (launched) return;
  launched = true;
  location.hash = 'play=' + mod;
  picker.style.display = 'none';
  canvas.style.display = 'block';
  const game = mod.replace(/-content$/, '');
  try {
    setStatus('Loading engine…');
    await detectContentProxy();
    // Render scale (?scale=0.75 or the picker setting): render fewer pixels and let the browser upscale the canvas
    const qs = new URLSearchParams(location.search);
    const rs = Math.min(1, Math.max(0.25, parseFloat(qs.get('scale') || localStorage.getItem('npRenderScale') || '1') || 1));
    const sizeArg = Math.max(640, Math.floor(window.innerWidth * rs)) + ',' + Math.max(480, Math.floor(window.innerHeight * rs));
    const runtime = await dotnet.withModuleConfig({ canvas }).withApplicationArguments(sizeArg, 'mod=' + mod, 'rs=1').create();
    globalThis.npRuntime = runtime;
    const FS = runtime.Module.FS;
    setStatus('Downloading game data…');
    await Promise.all([loadPack(FS, 'core'), loadPack(FS, game)]);
    await mountSupport(FS);
    if (['ra', 'cnc', 'd2k'].includes(game)) await importServerContent(FS, game);
    setStatus('Starting engine…');
    await new Promise(r => setTimeout(r, 30));
    await runtime.runMain();
    let exports = await runtime.getAssemblyExports('OpenRA.Web.dll');
    if (!exports?.OpenRA) exports = await runtime.getAssemblyExports('OpenRA.Web');
    const frame = exports.OpenRA.Web.Program.Frame;
    setStatus('');
    window.npReady = true;
    const tick = () => {
      let alive = true;
      const t0 = performance.now();
      try { alive = frame(); } catch (e) { console.error(e); setStatus('Engine error: ' + e); window.npError = String(e); return; }
      window.npFrames = (window.npFrames || 0) + 1;
      window.npFrameMs = (window.npFrameMs || 0) * 0.9 + (performance.now() - t0) * 0.1;
      if (alive) requestAnimationFrame(tick); else { setStatus('Returning to the game picker…'); backToPicker(); }
    };
    requestAnimationFrame(tick);
    canvas.focus();
  } catch (e) {
    console.error(e);
    setStatus('Failed to start: ' + e);
    window.npError = String(e);
  }
}

// Cross-origin downloads (OpenRA mirror lists and freeware content packages).
// serve.py exposes same-origin /proxy?url= plus /np-content/*. GitHub Pages has
// neither. The engine calls npProxyBase() and prefixes every remote URL with
// the returned string. Throwing means "no proxy": the engine logs
// "[web] no download proxy" and fetches the URL itself.
// The package mirrors do not send Access-Control-Allow-Origin, so that direct
// fetch of the zip fails in the browser. Deploy proxy-worker.js (a free
// Cloudflare Worker) and set CONTENT_PROXY_BASE to
// "https://<your-worker>.workers.dev/?url=" — it must end with "?url=".
const CONTENT_PROXY_BASE = '';
let contentProxyBase = CONTENT_PROXY_BASE;

async function detectContentProxy() {
  if (contentProxyBase) return contentProxyBase;
  try {
    const r = await fetch('np-content/index?mod=ra', { cache: 'no-store' });
    const body = await r.text();
    // serve.py answers with JSON (a file list, or {"files":[]} when nothing is installed).
    if (body.trimStart().startsWith('{'))
      contentProxyBase = location.origin + '/proxy?url=';
  } catch { /* static host: leave the proxy unset so the in-browser installer runs */ }
  return contentProxyBase;
}

globalThis.npProxyBase = () => {
  // Throwing (rather than returning "") is what the engine treats as "no proxy":
  // it logs "[web] no download proxy" and fetches the mirror URL itself.
  // A same-origin "/proxy?url=" prefix is only returned when serve.py is present
  // or CONTENT_PROXY_BASE points at a deployed worker.
  if (!contentProxyBase) throw new Error('no download proxy on this host');
  return contentProxyBase;
};

const m = /(?:^#|&)play=([a-z0-9_-]+)/i.exec(location.hash) || /[?&]mod=([a-z0-9_-]+)/i.exec(location.search);
if (m) launch(m[1]); else renderPicker();
window.npLaunch = launch;
globalThis.npSyncFs = () => { try { window.npSync?.(); } catch {} };
