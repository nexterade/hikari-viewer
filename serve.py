#!/usr/bin/env python3
"""HIKARI ./VIEWER local server (Termux friendly, standard library only).

Usage:
  python serve.py [root_folder] [port] [--no-browser] [--readonly]
  python serve.py --install        create the `hikari-viewer` command (Termux)

  root_folder  folder the viewer may browse (default: ~/storage/shared, else current dir)
  port         default 8080 (if busy, the next free port is used)
  --no-browser don't open the browser automatically
  --readonly   disable saving from the built-in editor

After `python serve.py --install` just type `hikari-viewer` in Termux
(extra arguments are passed through, e.g. `hikari-viewer ~/notes 9000`).

Serves index.html (next to this script) at /, a JSON folder listing at /api/ls,
a save endpoint at /api/save (used by the editor) and your files under /f/.
Listens on 127.0.0.1 only (this device).
"""
import argparse, http.server, json, os, shlex, shutil, subprocess, sys
import tempfile, threading, urllib.parse, webbrowser

APP = os.path.dirname(os.path.realpath(__file__))
DEFAULT = os.path.expanduser('~/storage/shared')
ROOT = os.getcwd()
READONLY = False
MAX_SAVE = 32 * 1024 * 1024
LOCAL_HOSTS = ('localhost', '127.0.0.1', '[::1]', '::1')


def inside(base, full):
    return full == base or full.startswith(base + os.sep)


def is_termux():
    return 'com.termux' in os.environ.get('PREFIX', '') or os.path.isdir('/data/data/com.termux')


def write_file(full, data):
    """Write bytes atomically (temp file + rename); fall back to a plain write."""
    try:
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(full), prefix='.hv-', suffix='.tmp')
        try:
            with os.fdopen(fd, 'wb') as f:
                f.write(data)
            if os.path.exists(full):
                try:
                    shutil.copymode(full, tmp)
                except OSError:
                    pass
            os.replace(tmp, full)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
    except OSError:
        with open(full, 'wb') as f:
            f.write(data)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '': 'text/plain; charset=utf-8',
                      '.md': 'text/markdown; charset=utf-8',
                      '.csv': 'text/csv; charset=utf-8',
                      '.json': 'application/json; charset=utf-8',
                      '.yaml': 'text/plain; charset=utf-8',
                      '.yml': 'text/plain; charset=utf-8',
                      '.toml': 'text/plain; charset=utf-8',
                      '.log': 'text/plain; charset=utf-8',
                      '.txt': 'text/plain; charset=utf-8'}

    def translate_path(self, path):
        p = urllib.parse.unquote(path.split('?', 1)[0].split('#', 1)[0])
        if p.startswith('/f/'):
            base, rel = ROOT, p[3:]
        else:
            base, rel = APP, (p.lstrip('/') or 'index.html')
        full = os.path.realpath(os.path.join(base, rel))
        return full if inside(base, full) else os.path.join(APP, '__denied__')

    def list_directory(self, path):
        self.send_error(403)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    # ---- helpers -------------------------------------------------------
    def host_ok(self):
        """Refuse foreign Host headers (DNS rebinding) and foreign origins."""
        host = self.headers.get('Host', '')
        host = host.rsplit(':', 1)[0] if not host.endswith(']') else host
        if host.lower() not in LOCAL_HOSTS:
            return False
        origin = self.headers.get('Origin')
        if origin and origin != 'null':
            oh = (urllib.parse.urlparse(origin).hostname or '').lower()
            if oh not in ('localhost', '127.0.0.1', '::1'):
                return False
        return True

    def send_json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    # ---- routes --------------------------------------------------------
    def do_GET(self):
        if not self.host_ok():
            return self.send_error(403)
        u = urllib.parse.urlparse(self.path)
        if u.path == '/api/ls':
            return self.ls(urllib.parse.parse_qs(u.query).get('p', [''])[0])
        return super().do_GET()

    def do_HEAD(self):
        if not self.host_ok():
            return self.send_error(403)
        return super().do_HEAD()

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path != '/api/save':
            return self.send_error(404)
        if not self.host_ok() or self.headers.get('X-HV') != '1':
            return self.send_json(403, {'error': 'Forbidden'})
        if READONLY:
            return self.send_json(403, {'error': 'Server was started with --readonly'})
        q = urllib.parse.parse_qs(u.query)
        rel = q.get('p', [''])[0].strip('/')
        mode = q.get('mode', ['put'])[0]          # put = create/overwrite, new = fail if exists
        try:
            n = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            n = -1
        if n < 0 or n > MAX_SAVE:
            return self.send_json(413, {'error': 'File too large'})
        data = self.rfile.read(n)
        full = os.path.realpath(os.path.join(ROOT, rel))
        if not rel or not inside(ROOT, full) or full == ROOT:
            return self.send_json(400, {'error': 'Path is outside the root folder'})
        if os.path.isdir(full):
            return self.send_json(400, {'error': 'That path is a folder'})
        if mode == 'new' and os.path.exists(full):
            return self.send_json(409, {'error': 'File already exists'})
        try:
            os.makedirs(os.path.dirname(full), exist_ok=True)
            write_file(full, data)
            st = os.stat(full)
        except OSError as e:
            return self.send_json(500, {'error': e.strerror or str(e)})
        return self.send_json(200, {'ok': True, 'size': st.st_size, 'm': st.st_mtime})

    def ls(self, rel):
        rel = rel.strip('/')
        full = os.path.realpath(os.path.join(ROOT, rel))
        if not inside(ROOT, full) or not os.path.isdir(full):
            return self.send_error(404)
        items = []
        try:
            names = os.listdir(full)
        except PermissionError:
            return self.send_error(403)
        for n in names:
            fp = os.path.join(full, n)
            try:
                st = os.stat(fp)
                d = os.path.isdir(fp)
            except OSError:
                continue
            items.append({'n': n, 'p': (rel + '/' + n).lstrip('/'), 'd': d,
                          's': 0 if d else st.st_size, 'm': st.st_mtime})
        items.sort(key=lambda x: (not x['d'], x['n'].lower()))
        self.send_json(200, {'path': rel, 'parent': rel.rsplit('/', 1)[0] if '/' in rel else '',
                             'items': items, 'w': not READONLY})


# ---- browser -----------------------------------------------------------
def open_browser(url):
    cmds = []
    if is_termux():
        cmds = [['termux-open-url', url], ['termux-open', url],
                ['am', 'start', '-a', 'android.intent.action.VIEW', '-d', url]]
    for c in cmds:
        if shutil.which(c[0]):
            try:
                if subprocess.run(c, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                  timeout=15).returncode == 0:
                    return True
            except Exception:
                pass
    try:
        return bool(webbrowser.open(url))
    except Exception:
        return False


def launch(url):
    if not open_browser(url):
        print('Could not open a browser automatically. Open this link yourself: ' + url)


# ---- `hikari-viewer` command ---------------------------------------------
def install():
    prefix = os.environ.get('PREFIX', '')
    bindir = os.path.join(prefix, 'bin') if prefix and os.path.isdir(os.path.join(prefix, 'bin')) \
        else os.path.expanduser('~/.local/bin')
    sh = os.path.join(prefix, 'bin', 'sh') if prefix and os.path.exists(os.path.join(prefix, 'bin', 'sh')) \
        else '/bin/sh'
    script = '#!%s\nexec %s %s "$@"\n' % (sh, shlex.quote(sys.executable), shlex.quote(os.path.realpath(__file__)))
    targets = [os.path.join(bindir, 'hikari-viewer')]
    if is_termux():                                   # Termux:Widget home-screen shortcut
        targets.append(os.path.expanduser('~/.shortcuts/hikari-viewer'))
    for t in targets:
        os.makedirs(os.path.dirname(t), exist_ok=True)
        with open(t, 'w') as f:
            f.write(script)
        os.chmod(t, 0o755)
        print('Installed: ' + t)
    if bindir not in os.environ.get('PATH', '').split(os.pathsep):
        print('Note: %s is not in your PATH. Add this line to ~/.bashrc:\n  export PATH="%s:$PATH"' % (bindir, bindir))
    print('\nDone. Run:  hikari-viewer')
    print('(If you move this folder, run `python serve.py --install` again.)')


def main():
    global ROOT, READONLY
    ap = argparse.ArgumentParser(prog='hikari-viewer', description='HIKARI ./VIEWER local server')
    ap.add_argument('root', nargs='?', help='folder to browse (default: ~/storage/shared or current dir)')
    ap.add_argument('port', nargs='?', type=int, help='port (default 8080)')
    ap.add_argument('--no-browser', action='store_true', help='do not open the browser automatically')
    ap.add_argument('--readonly', action='store_true', help='disable saving from the editor')
    ap.add_argument('--install', action='store_true', help='create the `hikari-viewer` command and exit')
    a = ap.parse_args()
    if a.install:
        return install()
    READONLY = a.readonly
    ROOT = os.path.realpath(os.path.expanduser(a.root)) if a.root else (
        os.path.realpath(DEFAULT) if os.path.isdir(DEFAULT) else os.getcwd())
    if not os.path.isdir(ROOT):
        sys.exit('Not a folder: %s' % ROOT)
    port = a.port or 8080
    srv = None
    for p in range(port, port + (1 if a.port else 20)):
        try:
            srv = http.server.ThreadingHTTPServer(('127.0.0.1', p), Handler)
            break
        except OSError:
            continue
    if srv is None:
        sys.exit('Port %d is busy. Try another: hikari-viewer %s <port>' % (port, ROOT))
    url = 'http://localhost:%d/' % srv.server_address[1]
    print('HIKARI ./VIEWER  ->  ' + url)
    print('Browsing root    ->  %s%s' % (ROOT, '  (read-only)' if READONLY else ''))
    print('Press Ctrl+C to stop.')
    if not a.no_browser:
        threading.Timer(0.4, launch, (url,)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')


if __name__ == '__main__':
    main()
