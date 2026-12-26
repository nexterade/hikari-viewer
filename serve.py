#!/usr/bin/env python3
"""HIKARI ./DESK local server (Android/Termux, Windows, Linux, macOS; standard library only).

Usage:
  python serve.py [root_folder] [port] [--no-browser] [--readonly]
  python serve.py --install        add the `hikari-desk` command (and a menu entry)

  root_folder  folder the viewer may browse (default: ~/storage/shared on Termux, else the
               current folder; your home folder when started from the app folder)
  port         default 8080 (if busy, the next free port is used)
  --no-browser don't open the browser automatically
  --readonly   disable saving from the built-in editor

After `python serve.py --install` just type `hikari-desk` in a terminal
(extra arguments are passed through, e.g. `hikari-desk ~/notes 9000`).

Serves index.html (next to this script) at /, a JSON folder listing at /api/ls,
search at /api/find, saving at /api/save, new folder/rename/trash at /api/op
and your files under /f/.
Listens on 127.0.0.1 only (this device).
"""
import argparse, hmac, http.cookies, http.server, json, os, re, shlex, shutil, subprocess, sys
import tempfile, threading, time, urllib.parse, webbrowser

APP = os.path.dirname(os.path.realpath(__file__))
DEFAULT = os.path.expanduser('~/storage/shared')
WINDOWS = os.name == 'nt'
ROOT = os.getcwd()
READONLY = False
def read_version():
    try:
        with open(os.path.join(APP, 'VERSION'), encoding='utf-8') as f:
            return f.read().strip() or 'unknown'
    except OSError:
        return 'unknown'


VERSION = read_version()
MAX_SAVE = 32 * 1024 * 1024
LOCAL_HOSTS = ('localhost', '127.0.0.1', '[::1]', '::1')
TRASH = '.hikari-trash'
TRASH_INDEX = '.hv-index.json'      # remembers where each trashed item came from
TRASH_LOCK = threading.Lock()
TOKEN = None                        # set by the Android app: every request must carry it as a cookie
SKIP_DIRS = {'node_modules', '__pycache__', 'Android', 'AppData'}
MAX_SCAN = 30000
MAX_GREP_FILE = 1024 * 1024
BINARY_EXT = {'.pdf', '.docx', '.xlsx', '.xlsm', '.pptx', '.epub', '.cbz', '.cbr', '.zip', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.avif', '.heic', '.mp3', '.mp4', '.mkv', '.m4a',
              '.wav', '.ogg', '.avi', '.mov', '.zip', '.rar', '.7z', '.gz', '.tar', '.apk', '.pdf', '.docx', '.xlsx',
              '.pptx', '.so', '.bin', '.iso', '.db', '.ttf', '.otf', '.woff', '.woff2', '.jar', '.class', '.exe'}


def inside(base, full):
    return full == base or full.startswith(base.rstrip(os.sep) + os.sep)   # base may be / or C:\


def entry_path(rel):
    """Full path of an entry inside ROOT, or None. The last part is not resolved,
    so renaming or trashing a symlink acts on the link and not on its target."""
    rel = rel.strip('/')
    head, name = os.path.split(rel)
    if name in ('', '.', '..') or '\0' in rel:
        return None
    if WINDOWS and (':' in name or not name.rstrip(' .')):     # drive letters, streams, ".. "
        return None
    parent = os.path.realpath(os.path.join(ROOT, head))
    return os.path.join(parent, name) if inside(ROOT, parent) else None


def find(rel, query, text_mode, max_results=200, seconds=8.0):
    """Search below ROOT/rel by file name, or inside text files."""
    top = os.path.realpath(os.path.join(ROOT, rel.strip('/')))
    if not inside(ROOT, top) or not os.path.isdir(top):
        return None
    q, out, scanned, stop = query.lower(), [], 0, time.monotonic() + seconds
    words = q.split()
    for base, dirs, files in os.walk(top):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.') and d not in SKIP_DIRS)
        for n in sorted(files):
            scanned += 1
            if scanned > MAX_SCAN or len(out) >= max_results or time.monotonic() > stop:
                return {'items': out, 'truncated': True}
            fp = os.path.join(base, n)
            if n.startswith('.') or not inside(ROOT, os.path.realpath(fp)):
                continue
            path = os.path.relpath(fp, ROOT).replace(os.sep, '/')
            try:
                st = os.stat(fp)
                if not text_mode:
                    if all(w in path.lower() for w in words):
                        out.append({'n': n, 'p': path, 's': st.st_size, 'm': st.st_mtime})
                    continue
                if not q or st.st_size > MAX_GREP_FILE or os.path.splitext(n)[1].lower() in BINARY_EXT \
                        or not os.path.isfile(fp):
                    continue
                with open(fp, 'rb') as f:
                    data = f.read(MAX_GREP_FILE)
            except OSError:
                continue
            if b'\0' in data[:4096]:
                continue
            hits = 0
            for i, line in enumerate(data.decode('utf-8', 'replace').split('\n'), 1):
                at = line.lower().find(q)
                if at < 0:
                    continue
                out.append({'n': n, 'p': path, 'line': i, 'text': line[max(0, at - 30):at + 90].strip()})
                hits += 1
                if hits >= 5 or len(out) >= max_results:
                    break
    return {'items': out, 'truncated': False}


def trash_index():
    try:
        with open(os.path.join(ROOT, TRASH, TRASH_INDEX), encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_trash_index(data):
    with open(os.path.join(ROOT, TRASH, TRASH_INDEX), 'w', encoding='utf-8') as f:
        json.dump(data, f)


def trash_list():
    top = os.path.join(ROOT, TRASH)
    if os.path.islink(top) or not os.path.isdir(top):
        return []
    index, out = trash_index(), []
    for n in os.listdir(top):
        if n == TRASH_INDEX:
            continue
        try:
            st = os.lstat(os.path.join(top, n))
        except OSError:
            continue
        m = re.match(r'(\d{8}-\d{6})-\d{6}-(.+)$', n, re.S)
        stamp, name = (m.group(1), m.group(2)) if m else ('', n)
        info = index.get(n)
        d = os.path.isdir(os.path.join(top, n))
        out.append({'id': n, 'n': name, 'p': str(info.get('p', '')) if isinstance(info, dict) else '',
                    'd': d, 's': 0 if d else st.st_size, 't': stamp})
    out.sort(key=lambda x: x['id'], reverse=True)
    return out[:500]


def restore(item):
    """Move a trashed item back. Returns (status, body). Never overwrites anything."""
    top = os.path.join(ROOT, TRASH)
    if item != os.path.basename(item) or item in ('', '.', '..', TRASH_INDEX) or '\0' in item or os.path.islink(top):
        return 400, {'error': 'Bad request'}
    src = os.path.join(top, item)
    with TRASH_LOCK:
        if not os.path.lexists(src):
            return 404, {'error': 'Not found'}
        known = {x['id']: x for x in trash_list()}.get(item)
        rel = (known and known['p']) or (known and known['n']) or item
        dst = entry_path(rel)
        if dst is None or inside(top, dst):
            dst = entry_path(known['n'] if known else item)
        if dst is None:
            return 400, {'error': 'Path is outside the root folder'}
        base, ext = os.path.splitext(dst)
        if os.path.isdir(src):
            base, ext = dst, ''
        k = 1
        while os.path.lexists(dst):
            dst = '%s-restored%s%s' % (base, '' if k == 1 else '-%d' % k, ext)
            k += 1
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        os.rename(src, dst)
        index = trash_index()
        if index.pop(item, None) is not None:
            save_trash_index(index)
    media_scan(dst)
    return 200, {'ok': True, 'p': os.path.relpath(dst, ROOT).replace(os.sep, '/')}


def is_termux():
    return 'com.termux' in os.environ.get('PREFIX', '') or os.path.isdir('/data/data/com.termux')


def write_file(full, data):
    """Overwrite a file in place, keeping the same file entry.

    Replacing it with a renamed temp file can leave Android's media database with the
    old size, and apps then fail to read or upload it. A safety copy is written first
    and only removed once the real file is complete."""
    backup = None
    if os.path.isfile(full):
        fd, backup = tempfile.mkstemp(dir=os.path.dirname(full), prefix='.hv-', suffix='.bak')
        try:
            with os.fdopen(fd, 'wb') as f, open(full, 'rb') as old:
                shutil.copyfileobj(old, f)
        except BaseException:
            os.unlink(backup)
            raise
    try:
        with open(full, 'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
    except BaseException:
        if backup:          # put the old content back
            try:
                shutil.copyfile(backup, full)
                os.unlink(backup)
            except OSError:
                pass        # the .hv-*.bak file stays next to it for manual recovery
        raise
    if backup:
        try:
            os.unlink(backup)
        except OSError:
            pass
    media_scan(full)


clipboard_get = None          # set by the Android app; the web page cannot read the clipboard there


def media_scan(*paths):
    """Ask Android to re-read files we changed (needs the termux-api package and app)."""
    tool = shutil.which('termux-media-scan')
    if not tool or not is_termux():
        return

    def run():
        try:
            subprocess.run([tool, *paths], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
        except (OSError, subprocess.SubprocessError):
            pass

    threading.Thread(target=run, daemon=True).start()


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '': 'text/plain; charset=utf-8',
                      '.js': 'text/javascript; charset=utf-8',
                      '.mjs': 'text/javascript; charset=utf-8',
                      '.woff': 'font/woff',
                      '.wasm': 'application/wasm',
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
        # Files from the browsed folder are untrusted: if one is opened directly
        # (not through the app) it must not get the app's origin and its API.
        if getattr(self, 'path', '').split('?', 1)[0].startswith('/f/') or \
                urllib.parse.unquote(getattr(self, 'path', '')).startswith('/f/'):
            self.send_header('Content-Security-Policy',
                             'sandbox allow-scripts allow-forms allow-popups allow-modals')
        super().end_headers()

    # ---- helpers -------------------------------------------------------
    def host_ok(self):
        """Refuse foreign Host headers (DNS rebinding), foreign origins and, in the app, strangers."""
        if TOKEN:
            try:
                got = http.cookies.SimpleCookie(self.headers.get('Cookie', '')).get('hv')
            except http.cookies.CookieError:
                got = None
            if not got or not hmac.compare_digest(got.value.encode(), TOKEN.encode()):
                return False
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
        if u.path == '/api/trash':
            return self.send_json(200, {'items': trash_list()})
        if u.path == '/api/find':
            q = urllib.parse.parse_qs(u.query)
            res = find(q.get('p', [''])[0], q.get('q', [''])[0][:200], q.get('mode', [''])[0] == 'text')
            return self.send_error(404) if res is None else self.send_json(200, res)
        return super().do_GET()

    def do_HEAD(self):
        if not self.host_ok():
            return self.send_error(403)
        return super().do_HEAD()

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == '/api/clipboard':
            if not clipboard_get or not TOKEN:
                return self.send_error(404)
            if not self.host_ok() or self.headers.get('X-HV') != '1':
                return self.send_json(403, {'error': 'Forbidden'})
            try:
                return self.send_json(200, {'text': clipboard_get()})
            except Exception:
                return self.send_json(500, {'error': 'Clipboard unavailable'})
        if u.path not in ('/api/save', '/api/op'):
            return self.send_error(404)
        if not self.host_ok() or self.headers.get('X-HV') != '1':
            return self.send_json(403, {'error': 'Forbidden'})
        if READONLY:
            return self.send_json(403, {'error': 'Server was started with --readonly'})
        if u.path == '/api/op':
            return self.file_op()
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

    def file_op(self):
        """New folder, rename/move, or move to the trash folder. Nothing is erased or overwritten."""
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if not 0 < n <= 65536:
                raise ValueError
            body = json.loads(self.rfile.read(n))
            op, rel, to = body['op'], str(body['p']), str(body.get('to', ''))
        except (ValueError, KeyError, TypeError):
            return self.send_json(400, {'error': 'Bad request'})
        if op == 'restore':
            try:
                return self.send_json(*restore(rel))
            except OSError as e:
                return self.send_json(500, {'error': e.strerror or str(e)})
        src = entry_path(rel)
        if src is None:
            return self.send_json(400, {'error': 'Path is outside the root folder'})
        try:
            if op == 'mkdir':
                if os.path.lexists(src):
                    return self.send_json(409, {'error': 'That name already exists'})
                os.mkdir(src)
                return self.send_json(200, {'ok': True})
            if not os.path.lexists(src):
                return self.send_json(404, {'error': 'Not found'})
            if op == 'rename':
                dst = entry_path(to)
                if dst is None:
                    return self.send_json(400, {'error': 'Path is outside the root folder'})
                if os.path.lexists(dst):
                    return self.send_json(409, {'error': 'That name already exists'})
                os.rename(src, dst)
                media_scan(src, dst)
                return self.send_json(200, {'ok': True})
            if op == 'trash':
                bin_dir = os.path.join(ROOT, TRASH)
                if os.path.islink(bin_dir):
                    return self.send_json(400, {'error': 'The trash folder is a link'})
                os.makedirs(bin_dir, exist_ok=True)
                stamp = '%s-%06d' % (time.strftime('%Y%m%d-%H%M%S'), time.time_ns() // 1000 % 1000000)
                dst = os.path.join(bin_dir, stamp + '-' + os.path.basename(src))
                origin = os.path.relpath(src, ROOT).replace(os.sep, '/')
                with TRASH_LOCK:
                    os.rename(src, dst)
                    try:
                        index = trash_index()
                        index[os.path.basename(dst)] = {'p': origin}
                        save_trash_index(index)
                    except OSError:
                        pass          # still in the trash, it just restores to the root folder
                media_scan(src)
                return self.send_json(200, {'ok': True, 'trash': os.path.relpath(dst, ROOT).replace(os.sep, '/')})
        except OSError as e:
            return self.send_json(500, {'error': e.strerror or str(e)})
        return self.send_json(400, {'error': 'Unknown operation'})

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
                             'items': items, 'root': ROOT, 'w': not READONLY})


class Server(http.server.ThreadingHTTPServer):
    # On Windows "reuse address" lets two servers share one port, so keep it off there.
    allow_reuse_address = not WINDOWS


def default_root():
    if is_termux() and os.path.isdir(DEFAULT):
        return os.path.realpath(DEFAULT)
    here = os.path.realpath(os.getcwd())
    # started by double-click or a shortcut: the app's own folder is not what you want to read
    return os.path.realpath(os.path.expanduser('~')) if here == APP else here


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


# ---- `hikari-desk` command ---------------------------------------------
def install_windows():
    menu = os.path.join(os.environ.get('APPDATA') or os.path.expanduser('~\\AppData\\Roaming'),
                        'Microsoft', 'Windows', 'Start Menu', 'Programs')
    os.makedirs(menu, exist_ok=True)
    target = os.path.join(menu, 'HikariDesk.cmd')
    old = os.path.join(menu, 'HIKARI VIEWER.cmd')   # the entry from before the rename
    if os.path.isfile(old):
        os.remove(old)
    q = lambda s: s.replace('%', '%%')
    with open(target, 'w', encoding='utf-8', newline='\r\n') as f:
        f.write('@echo off\nchcp 65001 >nul\ncd /d "%%USERPROFILE%%"\n"%s" "%s" %%*\n'
                % (q(sys.executable), q(os.path.realpath(__file__))))
    print('Installed: ' + target)
    print('\nDone. Open the Start menu and type: HikariDesk')
    print('(If you move this folder, run the installer again.)')


def install():
    if WINDOWS:
        return install_windows()
    prefix = os.environ.get('PREFIX', '')
    bindir = os.path.join(prefix, 'bin') if prefix and os.path.isdir(os.path.join(prefix, 'bin')) \
        else os.path.expanduser('~/.local/bin')
    sh = os.path.join(prefix, 'bin', 'sh') if prefix and os.path.exists(os.path.join(prefix, 'bin', 'sh')) \
        else '/bin/sh'
    script = '#!%s\nexec %s %s "$@"\n' % (sh, shlex.quote(sys.executable), shlex.quote(os.path.realpath(__file__)))
    targets = [os.path.join(bindir, 'hikari-desk'), os.path.join(bindir, 'hikari-viewer')]   # old name too
    if is_termux():                                   # Termux:Widget home-screen shortcut
        targets.append(os.path.expanduser('~/.shortcuts/hikari-desk'))
        old = os.path.expanduser('~/.shortcuts/hikari-viewer')
        if os.path.isfile(old):
            os.remove(old)
    for t in targets:
        os.makedirs(os.path.dirname(t), exist_ok=True)
        with open(t, 'w') as f:
            f.write(script)
        os.chmod(t, 0o755)
        print('Installed: ' + t)
    if sys.platform.startswith('linux') and not is_termux():       # application menu entry
        apps = os.path.expanduser('~/.local/share/applications')
        os.makedirs(apps, exist_ok=True)
        entry = os.path.join(apps, 'hikari-desk.desktop')
        old = os.path.join(apps, 'hikari-viewer.desktop')
        if os.path.isfile(old):
            os.remove(old)
        cmd = '"%s"' % targets[0].replace('\\', '\\\\').replace('"', '\\"')
        with open(entry, 'w', encoding='utf-8') as f:
            f.write('[Desktop Entry]\nType=Application\nName=HikariDesk\nComment=Local file viewer and editor\n'
                    'Exec=%s\nIcon=%s\nTerminal=true\nCategories=Utility;TextEditor;\n' % (cmd, os.path.join(APP, 'icon.svg')))
        print('Installed: ' + entry)
    if bindir not in os.environ.get('PATH', '').split(os.pathsep):
        print('Note: %s is not in your PATH. Add this line to ~/.bashrc:\n  export PATH="%s:$PATH"' % (bindir, bindir))
    print('\nDone. Run:  hikari-desk')
    print('(If you move this folder, run `python serve.py --install` again.)')


def main():
    global ROOT, READONLY
    ap = argparse.ArgumentParser(prog='hikari-desk', description='HIKARI ./DESK local server')
    ap.add_argument('root', nargs='?', help='folder to browse (default: shared storage on Termux, else current or home folder)')
    ap.add_argument('port', nargs='?', type=int, help='port (default 8080)')
    ap.add_argument('--no-browser', action='store_true', help='do not open the browser automatically')
    ap.add_argument('--readonly', action='store_true', help='disable saving from the editor')
    ap.add_argument('--install', action='store_true', help='create the `hikari-viewer` command and exit')
    ap.add_argument('--version', action='version', version='HIKARI ./DESK ' + VERSION)
    a = ap.parse_args()
    if a.install:
        return install()
    READONLY = a.readonly
    ROOT = os.path.realpath(os.path.expanduser(a.root)) if a.root else default_root()
    if not os.path.isdir(ROOT):
        sys.exit('Not a folder: %s' % ROOT)
    port = a.port or 8080
    srv = None
    for p in range(port, port + (1 if a.port else 20)):
        try:
            srv = Server(('127.0.0.1', p), Handler)
            break
        except OSError:
            continue
    if srv is None:
        sys.exit('Port %d is busy. Try another: hikari-desk %s <port>' % (port, ROOT))
    url = 'http://localhost:%d/' % srv.server_address[1]
    print('HIKARI ./DESK v%s  ->  %s' % (VERSION, url))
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
