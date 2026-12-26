# Changelog

Format follows [Keep a Changelog](https://keepachangelog.com/); versions follow [SemVer](https://semver.org/).

## [1.19.0] - 2026-12-26

### Added
- Preview opens at the cursor position and marks that block for a moment.
- Separate X and Y touchpad speed sliders; the presets remain.
- Vibration on buttons and touchpad, with adjustable strength.

### Changed
- Repository address: github.com/nexterade/hikari-desk.
- Touchpad defaults to Big and Slow, up and down is heavier than left and right, and it stays inside the editor. Saved size, speed and position are reset once.
- README keeps the wide screen picture open and folds the other extra screenshots.

### Fixed
- Android app: the keyboard comes back after switching apps if it was open.
- Closing Preview brings the keyboard back if it was open.

## [1.18.0] - 2026-12-26

### Changed
- New name: HIKARI ./DESK. On Android the launcher shows HikariDesk, and copies from other apps go to Download/HikariDesk.
- The command is `hikari-desk`; `hikari-viewer` still works. Application ID, stored data and repository address are unchanged.
- Home greets with "Open Anything. View Everything."
- New README banner and screenshots.

### Fixed
- A binary file opened from the server (for example .xlsx) no longer shows 0 B on Home.

## [1.17.0] - 2026-12-26

### Added
- Floating touchpad with Left and Right buttons, a move handle, minimize and close. Gestures: slide, double and triple tap, hold to select, two-finger scroll, tap, pinch and swipe.
- Touchpad settings: mode, speed, size, look, tap gestures, reset position.
- Arrow keys on the key row (hold to repeat) and a row of Ctrl shortcut buttons.

### Changed
- Settings are grouped into a tree of categories.
- The Why Hikari cards only show while there is no history.
- The invisible strip is now an option; the floating touchpad is the default.

### Fixed
- The cursor jumped around while using the touchpad in long files.
- Shift now also works with the arrow keys of the phone keyboard.

## [1.16.0] - 2026-12-26

### Added
- Looks on the dashboard: 15 effect and accent pairs with small previews.
- Lists, task lists and quotes continue on Enter. Enter or Backspace on an empty item ends them.
- Touchpad in the editor: drag along the bottom, or in the blank space under the text, to move the cursor in four directions, with a preview above your finger.
- Key row: Shift, Ctrl, Alt, F2 (letter case), Cut, Copy, Paste and Select all. Can be turned off in Settings.
- Swipe left or right on a picture for the next one in its folder. Arrow keys do the same.
- A question before opening a file over 1 MB (40 MB for PDF, Office and archives) or editing one.
- A loading circle while a file opens. Tap it to stop.
- Back goes to the dashboard first; on the dashboard, press twice to leave. In the app and in browsers.

### Changed
- Neon is the default accent and Floating shapes the default effect. Saved Ocean and Aurora settings move once.
- The comparison table on the dashboard is gone.
- Large JSON builds a branch when you open it; large code and text files load in pieces.
- CSV files show all rows, not just the first 3000.

### Fixed
- A JSON file of several MB froze the app.
- A numbered list right after a bulleted one was numbered on from the bullets.
- Carousel card shadows were cut off.
- The info bar showed a wrong size for pictures.

## [1.15.0] - 2026-12-25

### Added
- Zoom viewer for pictures, PDF pages and comic pages: pinch, drag, double tap, mouse wheel. Also "Zoom" in the floating button.
- Settings in the bottom navigation.

### Changed
- Search and Commands are one button that finds both files and commands.
- The path and word-count bar scrolls away with the page; only the reading progress and section chip stay on top.
- The image button is only in the selection toolbar.
- New files are named `untitled.md` by default.

### Fixed
- Line numbers in code files drifted from their lines, and split into stacked digits when wrapping.
- "Paste text" in the sidebar is as wide as "Open file".

## [1.14.0] - 2026-12-25

### Added
- Android app: HIKARI VIEWER appears in "Open with" and "Share". Files on shared storage open in place, so saving changes the original. Other sources open as a copy in Download/HikariViewer.
- Floating action button (+) with Edit, Book mode, Reload, Zen mode, Back to top and New file. On the dashboard it offers ways to open a file.
- Sticky info bar: path, words, reading time, lines, modified date, reading progress and the current section (tap for a section list).
- Insert images from the device. They are copied to an `assets` folder next to the document, or kept with the document in browser-only mode.
- Line numbers in wrap mode, in the editor and in code files, with an on/off setting.
- Dashboard: 3D carousel of recent files and a parallax header.
- Popups, float and sink buttons, card hover effects, with a setting to switch the effects off.

### Changed
- Switching tabs or going Home keeps unsaved edits with their tab. A question appears only when you close or discard.
- The Edit, Reload and Book buttons above documents moved into the floating button.

## [1.13.2] - 2026-12-25

### Changed
- The APK artifact name includes the version. The Android guide adds a small `openssl` way to make a signing key.

## [1.13.1] - 2026-12-25

### Fixed
- Dark band behind the Book button and other reader toolbars. They now get a backdrop only while floating over the text.
- Empty strip above and below tables.

## [1.13.0] - 2026-12-25

### Added
- Restore from trash (Files header or command palette). Items return to where they were and never overwrite anything.
- Android app project in `android/` and a GitHub Actions workflow that builds the APK. No Termux needed.

## [1.12.0] - 2026-12-25

### Added
- Tab menu: Close, Close Others, Close to the Left/Right, Close All and Copy path. Tap the current tab, long press any tab, or right click.
- New logo in the header, favicon, Home and README banner. The triangle and "./VIEWER" follow the theme color.

### Changed
- Editor toolbar: Save, Save As, Reload, Close/Cancel and Preview stay on top. Undo, Redo (now with text), Find, Cmd, Go to line, Wrap, Dock/Float and Settings moved below the suggestion box.

## [1.11.0] - 2026-12-25

### Added
- Tree folders in the sidebar: folders open inside each other, with guide lines, a highlighted current folder and open file, and "New file here" / "New folder here" in a folder's menu. Turn it off in Settings, File manager.

## [1.10.0] - 2026-12-25

### Added
- Windows, Linux and macOS support next to Termux: `start-windows.bat`, `install-windows.bat`, `start-linux.sh`, `start-mac.command`, and a menu entry from the installer on Windows and Linux.

### Changed
- Started from its own folder outside Termux, the server now browses your home folder.

### Fixed
- The sidebar was too short in Chrome's desktop-site mode on Android (introduced in 1.9.1).
- Serving `/` or a drive root (`C:\\`) as the root folder refused every path inside it.

## [1.9.1] - 2026-12-25

### Changed
- Aurora / mesh gradient is now the default background effect. A saved Particles choice from an older version moves to Aurora once.

### Fixed
- Sidebar buttons (A− / A+, theme, wrap, settings) were hidden behind a browser address bar placed at the bottom of the screen.

## [1.9.0] - 2026-12-25

### Added
- Twelve paper textures as a still background (Settings, Background), with the paper's own color or a day / night version, and three strengths.
- Long code blocks in documents fold, with a button to show them all.

## [1.8.0] - 2026-12-25

### Added
- Book mode for Markdown, Word, EPUB, PowerPoint, code, PDF, comics and pictures: page by page with swipe or tap, and a flip, slide or fade turn.
- Picture properties: file, dimensions, camera EXIF, embedded text and GPS location.
- Frame rate setting; background effects now run at up to 60 fps.

### Removed
- Synthwave 3D grid and CRT / VHS effects.

## [1.7.0] - 2026-12-24

### Added
- Twelve background effects in Settings, Background: particles, circuit lines, aurora, waves, snow, rain, matrix rain, synthwave grid, CRT / VHS, floating shapes, fog and starfield.
- Parallax when scrolling, and particles that react to touch.

### Changed
- Particles are the default effect instead of circuit lines.

## [1.6.0] - 2026-12-24

### Added
- Animated emblem on Home in place of the status dot, and a glowing uppercase title.

### Changed
- Ocean is the default accent and moving lines show everywhere except the editor. Saved settings that still had the old defaults are moved once.
- Home cards are less see-through; the lines are fainter over documents.

## [1.5.0] - 2026-12-24

### Added
- Moving circuit lines over a faint grid behind the Home screen, colored by the current theme. Settings, Theme, Moving lines: Home, everywhere except the editor, or off. They pause when the tab is hidden and stay still if the device asks for reduced motion.

## [1.4.0] - 2026-12-24

### Added
- Settings, Theme: night / light / auto, plus a list of accent themes with color swatches and a custom color.
- Settings, Font: separate app font and editor / code font. Roboto, JetBrains Mono, IBM Plex Mono and Source Code Pro are bundled; Fira Code, Roboto Mono and others are downloaded once when picked; any .ttf, .otf or .woff file can be added.

### Changed
- The header uses Roboto Bold.

## [1.3.1] - 2026-12-24

### Changed
- The night (dark) theme is now the default. The saved theme is reset to dark once after updating; ◐ still switches to auto or light.
- README redesigned, with a banner and new night-theme screenshots.

## [1.3.0] - 2026-12-24

### Added
- Format buttons when text is selected in the editor, in the floating or docked box: bold, italic, strikethrough, link, image, code, headings, quote, lists, task list, quote marks and letter case. HTML and code files get their own set.

## [1.2.0] - 2026-12-24

### Changed
- New look: neutral light / dark surfaces with a lime accent, dashboard-style Home, bottom navigation on phones.

### Fixed
- READMEs that use HTML (images, tables, `<details>`, centered blocks) now render instead of showing the tags.
- A crafted image path can no longer inject HTML through the "attachment not found" message.

## [1.1.0] - 2026-12-24

### Added
- Read-only viewers for PDF, Word (.docx), Excel (.xlsx, .xlsm), PowerPoint (.pptx), EPUB, and comics / webtoons (.cbz, .zip).
- PDF and comic reading remembers the last page; zoom; webtoon strip or page-by-page mode, with manga direction.
- A .zip without pictures shows its file list.

## [1.0.0] - 2026-12-24

First public release.

### Viewer
- Markdown with Mermaid, CSV/TSV tables, JSON tree, HTML preview in a sandbox, highlighted code, images.
- Tabs, history, drafts, light / dark / auto theme, path of the open file.

### Files (local server)
- Folder browsing with SVG icons, sorting (folders stay A–Z when sorting by date), folder search.
- New file, new folder, rename, move, copy, move to trash.
- Quick open and search inside files.

### Editor
- Find and replace (case, whole word, regex), color schemes, bracket match, auto pair.
- Word completion that learns from your own files.
- Command palette, line operations, go to line / symbol, snippets, JSON format.
- Preview, compare with saved, zen mode, autosave, draft rescue.

### Server
- Listens on 127.0.0.1 only; `--readonly`, `--no-browser`, `--install`, `--version`.
- Saves write in place and trigger an Android media scan, so saved files can be uploaded from other apps.
- Files from the browsed folder are sandboxed when opened directly.
