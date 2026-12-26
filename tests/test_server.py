"""Server tests (stdlib only):  python -m unittest discover -s tests -v"""
import json, os, re, shutil, sys, tempfile, threading, unittest
import http.client, http.server

APP = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
sys.path.insert(0, APP)
import serve  # noqa: E402


class Quiet(serve.Handler):
    def log_message(self, *args):
        pass


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp())
        self.old = serve.ROOT, serve.READONLY
        serve.ROOT, serve.READONLY = self.root, False
        self.srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Quiet)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        serve.ROOT, serve.READONLY = self.old
        shutil.rmtree(self.root)

    def req(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection('127.0.0.1', self.srv.server_address[1], timeout=10)
        c.request(method, path, body=body, headers=headers or {})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r.status, r, data

    def save(self, p, data, mode='put', headers=None):
        return self.req('POST', '/api/save?mode=%s&p=%s' % (mode, p), data,
                        headers if headers is not None else {'X-HV': '1'})[0]

    def op(self, **body):
        return self.req('POST', '/api/op', json.dumps(body), {'X-HV': '1'})[0]

    def read(self, name):
        with open(os.path.join(self.root, name), 'rb') as f:
            return f.read()

    def test_new_save_and_no_overwrite_on_new(self):
        self.assertEqual(self.save('a.md', b'one', 'new'), 200)
        self.assertEqual(self.save('a.md', b'two', 'new'), 409)
        self.assertEqual(self.read('a.md'), b'one')
        self.assertEqual(self.save('a.md', b'two'), 200)
        self.assertEqual(self.read('a.md'), b'two')
        self.assertEqual(os.listdir(self.root), ['a.md'])

    def test_write_needs_header_and_local_origin(self):
        self.assertEqual(self.save('a.md', b'x', headers={}), 403)
        self.assertEqual(self.save('a.md', b'x', headers={'X-HV': '1', 'Origin': 'https://example.com'}), 403)
        self.assertEqual(self.req('GET', '/api/ls', headers={'Host': 'example.com'})[0], 403)

    def test_cannot_leave_root(self):
        self.assertEqual(self.save('../escape.md', b'x'), 400)
        self.assertEqual(self.op(op='mkdir', p='../escape'), 400)
        self.assertFalse(os.path.exists(os.path.join(os.path.dirname(self.root), 'escape.md')))

    def test_readonly(self):
        serve.READONLY = True
        self.assertEqual(self.save('a.md', b'x'), 403)

    def test_rename_never_overwrites_and_trash_keeps_file(self):
        self.save('a.md', b'a')
        self.save('b.md', b'b')
        self.assertEqual(self.op(op='rename', p='a.md', to='b.md'), 409)
        self.assertEqual(self.op(op='trash', p='a.md'), 200)
        kept = [n for n in os.listdir(os.path.join(self.root, serve.TRASH)) if n != serve.TRASH_INDEX]
        self.assertEqual(len(kept), 1)
        self.assertTrue(kept[0].endswith('a.md'))

    def test_folder_files_are_sandboxed(self):
        self.save('x.html', b'<script>1</script>')
        for path in ('/f/x.html', '/%66/x.html'):
            status, r, _ = self.req('GET', path)
            self.assertEqual(status, 200)
            self.assertTrue(r.getheader('Content-Security-Policy', '').startswith('sandbox'))
        self.assertIsNone(self.req('GET', '/')[1].getheader('Content-Security-Policy'))

    def test_clipboard_only_exists_inside_the_app(self):
        h = {'X-HV': '1'}
        self.assertEqual(self.req('POST', '/api/clipboard', b'', h)[0], 404)
        serve.clipboard_get, serve.TOKEN = (lambda: 'halo'), 'rahasia'
        try:
            self.assertEqual(self.req('POST', '/api/clipboard', b'', h)[0], 403)
            ok = self.req('POST', '/api/clipboard', b'', dict(h, Cookie='hv=rahasia'))
            self.assertEqual(ok[0], 200)
            self.assertIn(b'halo', ok[2])
            self.assertEqual(self.req('POST', '/api/clipboard', b'', {'Cookie': 'hv=rahasia'})[0], 403)
        finally:
            serve.clipboard_get, serve.TOKEN = None, ''

    def test_viewer_files_have_script_types(self):
        for path in ('/reader.js', '/lib/pdfjs/pdf.min.mjs', '/lib/pdfjs/pdf.worker.min.mjs'):
            status, r, _ = self.req('GET', path)
            self.assertEqual(status, 200)
            self.assertTrue(r.getheader('Content-Type').startswith('text/javascript'), path)

    def test_root_folder_of_a_drive_still_contains_files(self):
        top = os.path.abspath(os.sep)
        self.assertTrue(serve.inside(top, os.path.join(top, 'a', 'b')))
        self.assertFalse(serve.inside(os.path.join(top, 'a'), os.path.join(top, 'ab')))

    def test_default_root_skips_the_app_folder(self):
        old, termux = os.getcwd(), serve.is_termux
        serve.is_termux = lambda: False
        try:
            os.chdir(serve.APP)
            self.assertEqual(serve.default_root(), os.path.realpath(os.path.expanduser('~')))
            os.chdir(self.root)
            self.assertEqual(serve.default_root(), self.root)
        finally:
            os.chdir(old)
            serve.is_termux = termux

    def listing(self):
        return json.loads(self.req('GET', '/api/trash')[2])['items']

    def test_restore_puts_items_back_and_never_overwrites(self):
        self.assertEqual(self.op(op='mkdir', p='bab'), 200)
        self.save('bab/a.md', b'old')
        self.assertEqual(self.op(op='trash', p='bab/a.md'), 200)
        item = self.listing()[0]
        self.assertEqual((item['n'], item['p']), ('a.md', 'bab/a.md'))
        self.save('bab/a.md', b'new')
        self.assertEqual(self.op(op='restore', p=item['id']), 200)
        self.assertEqual(self.read('bab/a.md'), b'new')
        self.assertEqual(self.read('bab/a-restored.md'), b'old')
        self.assertEqual(self.listing(), [])

    def test_restore_recreates_folders_and_stays_inside_root(self):
        self.op(op='mkdir', p='x')
        self.save('x/a.md', b'1')
        self.op(op='trash', p='x/a.md')
        os.rmdir(os.path.join(self.root, 'x'))
        item = self.listing()[0]['id']
        with open(os.path.join(self.root, serve.TRASH, serve.TRASH_INDEX), 'w') as f:
            json.dump({item: {'p': '../../escape.md'}}, f)        # a tampered index
        self.assertEqual(self.op(op='restore', p=item), 200)
        self.assertEqual(self.read('a.md'), b'1')
        for bad in ('../a.md', '..', serve.TRASH_INDEX):
            self.assertEqual(self.op(op='restore', p=bad), 400)

    def test_token_keeps_strangers_out(self):
        serve.TOKEN = 'secret'
        try:
            self.assertEqual(self.req('GET', '/api/ls')[0], 403)
            self.assertEqual(self.req('GET', '/api/ls', headers={'Cookie': 'hv=wrong'})[0], 403)
            self.assertEqual(self.req('GET', '/api/ls', headers={'Cookie': 'a=1; hv=secret'})[0], 200)
            self.assertEqual(self.save('a.md', b'x'), 403)
        finally:
            serve.TOKEN = None

    def test_version_matches_everywhere(self):
        with open(os.path.join(APP, 'index.html'), encoding='utf-8') as f:
            shown = re.search(r"const VERSION='([^']+)'", f.read()).group(1)
        with open(os.path.join(APP, 'CHANGELOG.md'), encoding='utf-8') as f:
            latest = re.search(r'^## \[([^\]]+)\]', f.read(), re.M).group(1)
        self.assertEqual(serve.VERSION, shown)
        self.assertEqual(serve.VERSION, latest)


if __name__ == '__main__':
    unittest.main()
