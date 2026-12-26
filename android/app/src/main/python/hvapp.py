"""Runs serve.py inside the Android app (called from MainActivity)."""
import os, secrets, threading

import serve
from java import jarray, jclass

FIRST_PORT = 8765        # fixed, so the browser storage (tabs, settings) stays the same
_running = None


def start(web_dir, root, context):
    """Start the server once per app process. Returns "port token"."""
    global _running
    if _running:
        return _running
    serve.APP = os.path.realpath(web_dir)
    serve.VERSION = serve.read_version()
    serve.ROOT = os.path.realpath(root)
    serve.TOKEN = secrets.token_hex(24)          # other apps on the phone get 403

    scanner = jclass('android.media.MediaScannerConnection')
    string = jclass('java.lang.String')

    def media_scan(*paths):                      # so other apps see new and changed files
        scanner.scanFile(context, jarray(string)(list(paths)), None, None)

    serve.media_scan = media_scan

    def clipboard_get():                         # Android allows this while the app is in front
        clip = context.getSystemService('clipboard').getPrimaryClip()
        if clip is None or clip.getItemCount() == 0:
            return ''
        text = clip.getItemAt(0).coerceToText(context)
        return '' if text is None else str(text)

    serve.clipboard_get = clipboard_get

    for port in range(FIRST_PORT, FIRST_PORT + 20):
        try:
            server = serve.Server(('127.0.0.1', port), serve.Handler)
            break
        except OSError:
            continue
    else:
        raise OSError('No free port')
    threading.Thread(target=server.serve_forever, daemon=True).start()
    _running = '%d %s' % (port, serve.TOKEN)
    return _running
