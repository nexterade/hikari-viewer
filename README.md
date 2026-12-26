<p align="center">
  <img src="docs/banner.png" alt="HIKARI ./DESK" width="100%">
</p>

<p align="center">
  <b>Open anything. View everything.</b><br>
  Read, write and manage files on your own device.<br>
  A small Python server, opened in your browser. Android, Windows, Linux, macOS. No account, no upload, no build step.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.19.0-c5ee34?style=flat-square" alt="version 1.19.0">
  <img src="https://img.shields.io/badge/license-MIT-2dd4bf?style=flat-square" alt="MIT license">
  <img src="https://img.shields.io/badge/python-3%20stdlib-4c8bf5?style=flat-square" alt="Python 3 standard library">
  <img src="https://img.shields.io/badge/platform-Android%20%7C%20Windows%20%7C%20Linux%20%7C%20macOS-9b7bf7?style=flat-square" alt="Android, Windows, Linux, macOS">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#supported-formats">Formats</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

## Quick start

You need Python 3 and a browser. Download the zip from [Releases](https://github.com/nexterade/hikari-desk/releases) and unpack it, or `git clone https://github.com/nexterade/hikari-desk`.

| System | Run it | Install a shortcut (optional) |
|---|---|---|
| Android (Termux) | `python serve.py` | `sh install.sh` |
| Windows | double-click `start-windows.bat` | double-click `install-windows.bat` |
| Linux | `sh start-linux.sh` | `sh install.sh` |
| macOS | double-click `start-mac.command` | `sh install.sh` |

Prefer an app without Termux? See [android/README.md](android/README.md) to build the APK.

For Termux, run this once first:

```sh
pkg install python
termux-setup-storage          # to reach your phone's files
```

With Termux:Widget the installer also adds a home-screen shortcut. On Windows, tick "Add python.exe to PATH" when installing Python. If macOS blocks a downloaded `.command` file, run `sh start-mac.command` in Terminal. Run the installer again if you move the folder.

> Formerly **HIKARI ./VIEWER**. Your settings and your history stay the same.

## Screenshots

| Read | Write | Manage |
|:---:|:---:|:---:|
| <img src="docs/viewer.png" alt="Markdown viewer" width="250"> | <img src="docs/editor.png" alt="Editor with format buttons" width="250"> | <img src="docs/files.png" alt="File manager" width="250"> |
| Markdown, tables, code | Format buttons on selection | Search, sort, move, trash |

| Home | Office files | Command palette |
|:---:|:---:|:---:|
| <img src="docs/home.png" alt="Home" width="250"> | <img src="docs/office.png" alt="Spreadsheet viewer" width="250"> | <img src="docs/palette.png" alt="Command palette" width="250"> |
| Status at a glance | Word, Excel, PowerPoint | Every action, one search |

### Wide screen

![Desktop layout](docs/desktop.png)

<details>
<summary>Themes and fonts</summary>

| Themes and fonts |
|:---:|
| <img src="docs/themes.png" alt="Theme and font settings" width="250"> |
| Accent themes, app and editor fonts |

</details>

<details>
<summary>Book mode</summary>

| Book mode |
|:---:|
| <img src="docs/book.png" alt="Page flip in Book mode" width="250"> |
| Flip, slide or fade |

</details>

<details>
<summary>Picture properties</summary>

| Picture properties |
|:---:|
| <img src="docs/properties.png" alt="EXIF and GPS properties" width="250"> |
| EXIF and GPS |

</details>

<details>
<summary>Paper textures</summary>

| Paper textures |
|:---:|
| <img src="docs/papers.png" alt="Paper textures" width="500"> |

</details>

## Features

### Read

- Markdown with Mermaid, CSV/TSV, JSON, HTML, YAML, XML, text, code and images.
- PDF, Office, EPUB and comics, see [Supported formats](#supported-formats).
- Book mode: turn pages with a flip, slide or fade.
- Picture properties: size, camera EXIF and GPS location.
- Long code blocks fold.
- Tabs with a close menu, outline, reading position, zoom.
- Words and reading time on top, with reading progress and the current section following you.
- Zoom pictures, PDF and comic pages with pinch or double tap; swipe to the next picture in the folder.
- Large files ask first, load in pieces and can be stopped.
- One floating button (+) for Edit, Book mode, Reload, Zen mode and New file.

### Personalize

- Night, light or auto mode, accent themes and a custom color.
- Paper textures: cream, parchment, kraft, washi, linen, notebook and more.
- Pick the app font and the editor font, or add your own font file.
- Background effects in the theme color: floating shapes (default), aurora, particles, circuit lines, waves, snow, rain, matrix, fog and stars. Show them everywhere, on Home only, or not at all.
- An animated Home header with parallax, a 3D carousel of recent files, and one-tap looks (effect and accent pairs).
- Settings grouped by category.
- Popups and button effects that can be switched off.

### Write

- Find and replace with regex, syntax color schemes, go to line or symbol.
- Word completion in a docked or floating box.
- Format buttons for selected text: bold, italic, link, headings, lists and more.
- Line operations, preview, compare with saved, zen mode, autosave.
- Lists, task lists and quotes continue on Enter.
- On a phone: a [floating touchpad](#touchpad), and Shift, Ctrl, arrow, Alt, F2, Cut, Copy and Paste keys.
- Line numbers with or without wrapping.
- Insert pictures from your device into Markdown.
- Switch tabs freely; unsaved edits stay with their tab.

### Manage

- Tree folders in the sidebar, or one folder at a time.
- Browse your folders, search by name or inside files, sort.
- New file or folder, rename, move, copy, trash.
- Restore deleted files from the trash.
- Drafts are rescued if the tab closes. Deleting only moves files to `.hikari-trash`.

## Touchpad

The touchpad stays inside the editor. Settings has separate X and Y speed sliders, presets and vibration strength.

A floating pad for moving the cursor without covering the text with your finger. The 🖱 button on the key row shows or hides it.

| Gesture | Does |
|---|---|
| Slide one finger | Move the cursor |
| Tap, double tap, triple tap | Drop the selection, select word, select line |
| Hold then slide, or hold **Left** and slide | Select text |
| **Right** button, or two-finger tap | Cut, copy, paste, select |
| Two-finger double tap | Select paragraph |
| Two fingers up or down | Scroll |
| Two fingers left or right | Undo, redo (with wrapping on) |
| Pinch or spread | Text size |

Speed, size, look, gestures and position are under Settings, Touchpad & keys. An invisible strip at the bottom of the editor can be chosen instead.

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

## Run anywhere with Python 3

```sh
python serve.py [root_folder] [port] [--no-browser] [--readonly]
python serve.py --version
```

On Termux the default root is `~/storage/shared`. Elsewhere it is the current folder, or your home folder when started with a launcher. Pass a folder to narrow it, for example `python serve.py ~/Documents`. The default port is 8080; if busy, the next free one is used.

Without the server you can still open `index.html` to view files and paste text, but folder browsing and saving to disk need `serve.py`.

## Privacy and security

Files stay on your device. The network is used only when you open a URL, when a page you view links to remote content (such as the badges above), when you first pick a font marked ↓ (from cdn.jsdelivr.net), or as a fallback if a file in `lib/` is missing (loaded from a CDN).

The server has no password and is meant for your own device only. Read [SECURITY.md](SECURITY.md).

## Status

Tested on Linux with Chrome at phone and desktop sizes. The Windows and macOS launchers have not been tried on real machines yet, and devices and browsers vary; please report problems in [Issues](https://github.com/nexterade/hikari-desk/issues).

## Development

```sh
python -m unittest discover -s tests -v
```

When you bump the version, update `VERSION`, `const VERSION` in `index.html`, the CHANGELOG and the README badge.

## License

MIT, see [LICENSE](LICENSE). Bundled libraries: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
