#!/usr/bin/env python3
"""HIKARI ./VIEWER local server (Termux friendly, standard library only).

Usage:  python serve.py [root_folder] [port]
  root_folder  folder the viewer may browse (default: ~/storage/shared, else current dir)
  port         default 8080

Serves index.html (next to this script) at /, a JSON folder listing at /api/ls,
and your files read-only under /f/. Listens on 127.0.0.1 only (this device).
"""
import functools, http.server, json, os, sys, urllib.parse

APP = os.path.dirname(os.path.realpath(__file__))
DEFAULT = os.path.expanduser('~/storage/shared')
ROOT = os.path.realpath(os.path.expanduser(sys.argv[1])) if len(sys.argv) > 1 else (
    os.path.realpath(DEFAULT) if os.path.isdir(DEFAULT) else os.getcwd())
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8080


def inside(base, full):
    return full == base or full.startswith(base + os.sep)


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

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == '/api/ls':
            return self.ls(urllib.parse.parse_qs(u.query).get('p', [''])[0])
        return super().do_GET()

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
                d = os.path.isdir(fp)
                s = 0 if d else os.stat(fp).st_size
            except OSError:
                continue
            items.append({'n': n, 'p': (rel + '/' + n).lstrip('/'), 'd': d, 's': s})
        items.sort(key=lambda x: (not x['d'], x['n'].lower()))
        body = json.dumps({'path': rel, 'parent': rel.rsplit('/', 1)[0] if '/' in rel else '',
                           'items': items}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print('HIKARI ./VIEWER  ->  http://localhost:%d' % PORT)
    print('Browsing root    ->  %s' % ROOT)
    print('Press Ctrl+C to stop.')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')
