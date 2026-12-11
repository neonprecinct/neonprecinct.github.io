#!/usr/bin/env python3
"""Tiny static server for the OpenRA Touch web build.

    python3 serve.py [port]        ->  open http://localhost:8080/

Sends the COOP/COEP headers the WebAssembly build needs, and provides /proxy?url=... so the in-game
content downloader (Red Alert / Tiberian Dawn / Dune 2000) can fetch mirror lists and content packages
from other hosts (browsers block those cross-origin requests otherwise). The proxy only does GET/HEAD
for http(s) URLs. It listens on all interfaces so a phone/tablet on your LAN can connect; pass
--local to listen on 127.0.0.1 only.

Game content (Red Alert / Tiberian Dawn / Dune 2000) is handled here too:
  * If you already have OpenRA content installed (e.g. ~/.config/openra/Content/ra), it is served directly.
  * Otherwise the in-game Quick Install asks serve.py to download the package from the official OpenRA mirror
    list and unpack it natively into ./openra-content/Content/<mod>; the browser then copies the files in.
No game content is shipped with this build.
"""
import http.server, os, sys, functools, shutil, urllib.request, urllib.parse, json, threading, hashlib, zipfile, uuid, random, tempfile

args = [a for a in sys.argv[1:] if not a.startswith('--')]
port = int(args[0]) if args else 8080
host = '127.0.0.1' if '--local' in sys.argv else '0.0.0.0'
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.join(here, 'wwwroot') if os.path.isdir(os.path.join(here, 'wwwroot')) else here


INSTALL_ROOT = os.path.join(here, 'openra-content')

def content_roots():
    """Directories that contain a 'Content' folder, in priority order."""
    h = os.path.expanduser('~')
    roots = [os.path.join(h, '.config', 'openra'), os.path.join(h, '.openra'),
             os.path.join(h, 'Library', 'Application Support', 'OpenRA')]
    if os.environ.get('APPDATA'): roots.append(os.path.join(os.environ['APPDATA'], 'OpenRA'))
    if os.environ.get('XDG_CONFIG_HOME'): roots.insert(0, os.path.join(os.environ['XDG_CONFIG_HOME'], 'openra'))
    roots.append(INSTALL_ROOT)
    return roots

def safe_rel(p):
    p = p.replace('\\', '/').lstrip('/')
    n = os.path.normpath(p).replace('\\', '/')
    if n.startswith('..') or os.path.isabs(n) or not n.startswith('Content/'): return None
    return n

def content_index(mod):
    if not mod.replace('-', '').replace('_', '').isalnum(): return None
    for root in content_roots():
        d = os.path.join(root, 'Content', mod)
        if os.path.isdir(d):
            files = []
            for dp, _, fs in os.walk(d):
                for fn in fs:
                    full = os.path.join(dp, fn)
                    files.append([os.path.relpath(full, root).replace(os.sep, '/'), os.path.getsize(full)])
            if files: return {'root': root, 'files': sorted(files)}
    return None

def content_file(rel):
    rel = safe_rel(rel)
    if not rel: return None
    for root in content_roots():
        p = os.path.join(root, rel)
        if os.path.isfile(p): return p
    return None

JOBS = {}

def run_install(job, req):
    st = JOBS[job]
    try:
        urls = []
        if req.get('mirrorList'):
            st['state'] = 'mirrors'
            with urllib.request.urlopen(urllib.request.Request(req['mirrorList'], headers={'User-Agent': 'OpenRA'}), timeout=60) as r:
                urls = [l.strip() for l in r.read().decode('utf-8', 'replace').splitlines() if l.strip().startswith(('http://', 'https://'))]
            random.shuffle(urls)
        if req.get('url'): urls.insert(0, req['url'])
        if not urls: raise Exception('no download mirrors')
        os.makedirs(INSTALL_ROOT, exist_ok=True)
        tmp = tempfile.NamedTemporaryFile(dir=INSTALL_ROOT, suffix='.part', delete=False); tmp.close()
        try:
            last = None
            for url in urls:
                try:
                    st.update(state='downloading', host=urllib.parse.urlparse(url).hostname, read=0, total=-1)
                    sha = hashlib.sha1()
                    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'OpenRA'}), timeout=60) as r, open(tmp.name, 'wb') as out:
                        st['total'] = int(r.headers.get('Content-Length') or -1)
                        while True:
                            b = r.read(1 << 20)
                            if not b: break
                            out.write(b); sha.update(b); st['read'] += len(b)
                    st['state'] = 'verifying'
                    if req.get('sha1') and sha.hexdigest().lower() != req['sha1'].lower():
                        raise Exception('checksum mismatch from ' + st['host'])
                    last = None
                    break
                except Exception as e:
                    last = e
            if last: raise last
            st['state'] = 'extracting'
            files = []
            with zipfile.ZipFile(tmp.name) as z:
                names = set(z.namelist())
                for target, entry in (req.get('extract') or {}).items():
                    rel = safe_rel(target.split('|', 1)[1] if target.startswith('^SupportDir|') else '')
                    if not rel or entry not in names: continue
                    dest = os.path.join(INSTALL_ROOT, rel)
                    os.makedirs(os.path.dirname(dest), exist_ok=True)
                    with z.open(entry) as src, open(dest + '.tmp', 'wb') as out: shutil.copyfileobj(src, out, 1 << 20)
                    os.replace(dest + '.tmp', dest)
                    files.append(rel)
            st.update(state='done', files=files)
        finally:
            try: os.remove(tmp.name)
            except OSError: pass
    except Exception as e:
        st.update(state='error', error=str(e)[:300])

class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.js': 'text/javascript',
                      '.mjs': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream', '.txt': 'text/plain'}

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, *a): pass

    def proxy(self, head=False):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        url = (q.get('url') or [''])[0]
        if not url.startswith(('http://', 'https://')):
            self.send_error(400, 'proxy: http(s) url required'); return
        try:
            req = urllib.request.Request(url, method='HEAD' if head else 'GET', headers={'User-Agent': 'OpenRA'})
            with urllib.request.urlopen(req, timeout=60) as r:
                self.send_response(r.status)
                for k in ('Content-Type', 'Content-Length', 'Last-Modified'):
                    if r.headers.get(k): self.send_header(k, r.headers[k])
                self.end_headers()
                if not head: shutil.copyfileobj(r, self.wfile, 1 << 20)
        except urllib.error.HTTPError as e:
            self.send_error(e.code, 'proxy: upstream ' + str(e.code))
        except Exception as e:
            self.send_error(502, 'proxy: ' + str(e)[:200])


    def send_json(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def content_get(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path == '/np-content/index':
            idx = content_index((q.get('mod') or [''])[0])
            return self.send_json(idx) if idx else self.send_json({'files': []}, 404)
        if u.path == '/np-content/status':
            st = JOBS.get((q.get('job') or [''])[0])
            return self.send_json(st) if st else self.send_json({'state': 'error', 'error': 'unknown job'}, 404)
        if u.path == '/np-content/file':
            p = content_file((q.get('path') or [''])[0])
            if not p: return self.send_error(404)
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream'); self.send_header('Content-Length', str(os.path.getsize(p)))
            self.end_headers()
            with open(p, 'rb') as f: shutil.copyfileobj(f, self.wfile, 1 << 20)
            return
        self.send_error(404)

    def do_POST(self):
        if urllib.parse.urlparse(self.path).path != '/np-content/install': return self.send_error(404)
        try:
            req = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        except Exception:
            return self.send_error(400)
        if (req.get('type') or 'ZipFile') != 'ZipFile': return self.send_json({'error': 'unsupported package type'}, 400)
        job = uuid.uuid4().hex[:12]
        JOBS[job] = {'state': 'starting', 'read': 0, 'total': -1, 'host': None}
        threading.Thread(target=run_install, args=(job, req), daemon=True).start()
        self.send_json({'job': job})

    def do_GET(self):
        if self.path.startswith('/proxy?'): return self.proxy()
        if self.path.startswith('/np-content/'): return self.content_get()
        return super().do_GET()

    def do_HEAD(self):
        if self.path.startswith('/proxy?'): return self.proxy(True)
        return super().do_HEAD()

print('Serving', root, 'on http://localhost:%d/  (Ctrl+C to stop)' % port)
class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256
    daemon_threads = True

Server((host, port), functools.partial(H, directory=root)).serve_forever()
