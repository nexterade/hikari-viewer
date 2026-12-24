# HIKARI ./VIEWER

A file viewer and editor that runs in your phone's browser, served from your own device with Termux. No account, no upload, no build step.

![Home](docs/home.png) ![Editor](docs/editor.png)

## Features

- **Reads** Markdown (with Mermaid), CSV/TSV, JSON, HTML, YAML, XML, text, code and images.
- **File manager:** search, sort, new file / folder, rename, move, copy, trash.
- **Editor:** find & replace with regex, syntax color schemes, word completion, format buttons for selected text, command palette, go to symbol, line operations, preview, compare with saved, zen mode, autosave.
- **Keeps your work:** drafts are rescued if the tab closes; deleting only moves files to `.hikari-trash`.

## Supported formats

| Type | What you get |
|---|---|
| PDF | Pages rendered by pdf.js, zoom, go to page, copy page text. Needs `serve.py`. |
| Word `.docx` | Headings, styles, lists, tables, pictures, footnotes. Page layout is not reproduced. |
| Excel `.xlsx` `.xlsm` | Sheets as tables with merged cells, dates and percents. Formulas show their saved result; charts are not shown. Up to 2000 rows × 100 columns per sheet. |
| PowerPoint `.pptx` | Text, tables, pictures and notes per slide. Layout is not reproduced. |
| EPUB | Chapters, contents list, pictures. Books with DRM do not open. |
| Comics / webtoon `.cbz` `.zip` | Continuous strip or single pages, comic or manga direction. |

These are read-only. Not supported: old `.doc` `.xls` `.ppt`, password-protected Office files, CBR/RAR, MOBI/AZW3. The new viewers need a recent browser.

## Install (Android + Termux)

```sh
pkg install python
termux-setup-storage          # once, to reach your phone's files
git clone https://github.com/nexterade/hikari-viewer
cd hikari-viewer
sh install.sh                 # creates the `hikari-viewer` command
hikari-viewer
```

Or download the zip from [Releases](https://github.com/nexterade/hikari-viewer/releases), unpack it and run `sh install.sh` inside the folder. If you use Termux:Widget, the installer also adds a home-screen shortcut. Run `install.sh` again if you move the folder.

## Run anywhere with Python 3

```sh
python serve.py [root_folder] [port] [--no-browser] [--readonly]
python serve.py --version
```

The default root is `~/storage/shared` if it exists, otherwise the current folder. The default port is 8080; if busy, the next free one is used.

Without the server you can still open `index.html` to view files and paste text, but folder browsing and saving to disk need `serve.py`.

## New file

Tap **＋** in the top bar, **＋ New file** in the sidebar or on Home. With the server running, the file is created in the folder you are browsing. Without it, the file lives only in the browser.

## Privacy and security

Files stay on your device. The network is used only when you open a URL, when a page you view links to remote content, or as a fallback if a file in `lib/` is missing (loaded from a CDN).

The server has no password and is meant for your own device only. Read [SECURITY.md](SECURITY.md).

## Status

Tested with Chrome at phone and desktop sizes. Android devices and browsers vary; please report problems in [Issues](https://github.com/nexterade/hikari-viewer/issues).

## Development

```sh
python -m unittest discover -s tests -v
```

## License

MIT, see [LICENSE](LICENSE). Bundled libraries: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Changes: [CHANGELOG.md](CHANGELOG.md).
