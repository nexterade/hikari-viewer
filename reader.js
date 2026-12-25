/* Read-only viewers for PDF, Office, EPUB and comic archives.
   Every file is untrusted: the DOM is built node by node, never from file markup. */
'use strict';
const Reader = (() => {
  const MAX_ENTRY = 120 * 1024 * 1024;            // unpacked size limit per zip entry
  const MIME = {png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
                webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif'};   // no SVG: it can carry script
  let token = 0, urls = [], cleanups = [];

  let bookSrc = null;
  function close() {
    token++; bookSrc = null;
    cleanups.forEach(f => { try { f(); } catch (e) {} });
    urls.forEach(u => URL.revokeObjectURL(u));
    cleanups = []; urls = [];
  }
  const blobUrl = blob => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  const dropUrl = u => { URL.revokeObjectURL(u); urls = urls.filter(x => x !== u); };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const button = (label, fn, title) => {
    const b = el('button', '', label);
    b.type = 'button'; b.onclick = fn; if (title) b.title = title;
    return b;
  };
  const headerH = () => document.querySelector('#top').offsetHeight + document.querySelector('#tools').offsetHeight;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function listen(target, type, fn, opt) {
    target.addEventListener(type, fn, opt);
    cleanups.push(() => target.removeEventListener(type, fn, opt));
  }

  /* ---------------- zip ---------------- */
  async function unzip(blob) {
    const tail = new Uint8Array(await blob.slice(Math.max(0, blob.size - 65558)).arrayBuffer());
    const tv = new DataView(tail.buffer);
    let at = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50) { at = i; break; }
    if (at < 0) throw new Error('This is not a valid zip-based file (damaged or password protected).');
    const count = tv.getUint16(at + 10, true), size = tv.getUint32(at + 12, true), off = tv.getUint32(at + 16, true);
    if (off === 0xffffffff || count === 0xffff) throw new Error('Zip64 archives are not supported yet.');
    const cd = new DataView(await blob.slice(off, off + size).arrayBuffer()), dec = new TextDecoder();
    const files = new Map();
    for (let p = 0, i = 0; i < count && p + 46 <= cd.byteLength; i++) {
      const flags = cd.getUint16(p + 8, true), method = cd.getUint16(p + 10, true),
        csize = cd.getUint32(p + 20, true), usize = cd.getUint32(p + 24, true),
        n = cd.getUint16(p + 28, true), x = cd.getUint16(p + 30, true), c = cd.getUint16(p + 32, true),
        local = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, p + 46, n));
      if (!name.endsWith('/')) files.set(name, {name, flags, method, csize, usize, local});
      p += 46 + n + x + c;
    }
    async function read(name, type) {
      const f = files.get(name);
      if (!f) return null;
      if (f.flags & 1) throw new Error('This archive is password protected.');
      if (f.usize > MAX_ENTRY) throw new Error('A file inside is too large to open.');
      const h = new DataView(await blob.slice(f.local, f.local + 30).arrayBuffer());
      const start = f.local + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      const raw = blob.slice(start, start + f.csize);
      if (f.method === 0) return new Blob([raw], {type: type || ''});
      if (f.method !== 8) throw new Error('Unsupported zip compression.');
      if (!window.DecompressionStream) throw new Error('This browser is too old to unpack this file.');
      const rd = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
      for (let got = 0; ;) {
        const {done, value} = await rd.read();
        if (done) break;
        got += value.length;
        if (got > MAX_ENTRY) { rd.cancel(); throw new Error('A file inside is too large to open.'); }
        parts.push(value);
      }
      return new Blob(parts, {type: type || ''});
    }
    const text = async name => { const b = await read(name); return b ? b.text() : null; };
    const xml = async name => {
      const t = await text(name);
      return t === null ? null : new DOMParser().parseFromString(t.replace(/^\uFEFF/, ''), 'application/xml');
    };
    const image = async name => {
      const type = MIME[ext(name)];
      const b = type && await read(name, type);
      return b ? blobUrl(b) : null;
    };
    return {files, read, text, xml, image};
  }

  /* XML helpers that ignore namespace prefixes */
  const kids = (n, name) => n ? [...n.children].filter(c => c.localName === name) : [];
  const kid = (n, name) => kids(n, name)[0] || null;
  const all = (n, name) => n ? [...n.getElementsByTagNameNS('*', name)] : [];
  const attr = (n, name) => {
    if (!n) return null;
    for (const a of n.attributes) if (a.localName === name) return a.value;
    return null;
  };
  const relAttr = (n, name) => {                       // the r:id / r:embed flavour
    if (!n) return null;
    for (const a of n.attributes) if (a.localName === name && a.prefix) return a.value;
    return null;
  };
  function join(dir, target) {
    const out = [];
    for (const s of (target.startsWith('/') ? target.slice(1) : dir + '/' + target).split('/')) {
      if (s === '..') out.pop(); else if (s && s !== '.') out.push(s);
    }
    return out.join('/');
  }
  const dirOf = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
  async function rels(zip, part) {
    const dir = dirOf(part), x = await zip.xml(join(dir, '_rels/' + part.slice(part.lastIndexOf('/') + 1) + '.rels'));
    const map = {};
    all(x, 'Relationship').forEach(r => {
      const ex = r.getAttribute('TargetMode') === 'External', t = r.getAttribute('Target') || '';
      map[r.getAttribute('Id')] = {ex, type: r.getAttribute('Type') || '', target: ex ? t : join(dir, t)};
    });
    return map;
  }
  const webLink = u => /^(https?:|mailto:)/i.test(u || '');
  function link(href) {
    const a = el('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  const note = text => el('p', 'rd-note', text);

  /* ---------------- DOCX ---------------- */
  async function docx(zip, out) {
    const main = 'word/document.xml', doc = await zip.xml(main);
    if (!doc) throw new Error('Not a Word document.');
    const rel = await rels(zip, main), styles = await zip.xml('word/styles.xml'), num = await zip.xml('word/numbering.xml');
    const headings = {};
    all(styles, 'style').forEach(s => {
      const name = (attr(kid(s, 'name'), 'val') || '').toLowerCase();
      const lvl = attr(all(s, 'outlineLvl')[0], 'val');
      const m = name.match(/^heading (\d)/);
      if (name === 'title') headings[attr(s, 'styleId')] = 1;
      else if (m) headings[attr(s, 'styleId')] = +m[1];
      else if (lvl !== null && +lvl < 6) headings[attr(s, 'styleId')] = +lvl + 1;
    });
    const byStyle = {};                                  // list numbering that comes from the style
    all(styles, 'style').forEach(s => { byStyle[attr(s, 'styleId')] = s; });
    const styleNum = id => {
      for (let i = 0, s = byStyle[id]; s && i < 10; i++, s = byStyle[attr(kid(s, 'basedOn'), 'val')]) {
        const n = kid(kid(s, 'pPr'), 'numPr');
        if (n) return n;
      }
      return null;
    };
    const abstract = {}, numMap = {};
    all(num, 'abstractNum').forEach(a => {
      abstract[attr(a, 'abstractNumId')] = kids(a, 'lvl').map(l => attr(kid(l, 'numFmt'), 'val'));
    });
    kids(num && num.documentElement, 'num').forEach(n => {
      numMap[attr(n, 'numId')] = abstract[attr(kid(n, 'abstractNumId'), 'val')] || [];
    });
    const on = (pr, name) => { const n = kid(pr, name); return !!n && !/^(0|false|none)$/.test(attr(n, 'val') || ''); };

    async function inline(node, into) {
      for (const c of node.children) {
        const tag = c.localName;
        if (tag === 'r') {
          const pr = kid(c, 'rPr'), bits = [];
          for (const p of c.children) {
            if (p.localName === 't') bits.push(document.createTextNode(p.textContent));
            else if (p.localName === 'tab') bits.push(document.createTextNode('\t'));
            else if (p.localName === 'br' || p.localName === 'cr')
              bits.push(attr(p, 'type') === 'page' ? el('span', 'rd-break') : el('br'));
            else if (p.localName === 'drawing' || p.localName === 'pict' || p.localName === 'AlternateContent') {
              for (const b of [...all(p, 'blip'), ...all(p, 'imagedata')]) {
                const r = rel[relAttr(b, 'embed') || relAttr(b, 'id')];
                const u = r && !r.ex && await zip.image(r.target);
                if (u) { const i = el('img'); i.src = u; i.alt = ''; bits.push(i); }
                else bits.push(el('span', 'rd-note', '[image not shown]'));
              }
            } else if (p.localName === 'footnoteReference') bits.push(el('sup', '', attr(p, 'id')));
          }
          if (!bits.length) continue;
          let wrap = into;
          const va = attr(kid(pr, 'vertAlign'), 'val');
          for (const [yes, t] of [[on(pr, 'b'), 'b'], [on(pr, 'i'), 'i'], [on(pr, 'u'), 'u'], [on(pr, 'strike'), 's'],
                                  [va === 'superscript', 'sup'], [va === 'subscript', 'sub']]) {
            if (yes) wrap = wrap.appendChild(el(t));
          }
          wrap.append(...bits);
        } else if (tag === 'hyperlink') {
          const r = rel[relAttr(c, 'id')], a = r && webLink(r.target) ? link(r.target) : el('span');
          await inline(c, a); into.appendChild(a);
        } else if (tag === 'ins' || tag === 'smartTag' || tag === 'fldSimple' || tag === 'sdt' || tag === 'sdtContent') {
          await inline(c, into);
        }
      }
    }
    async function blocks(node, into) {
      const lists = [];                                   // open <ul>/<ol> by depth
      for (const c of node.children) {
        if (c.localName === 'p') {
          const pr = kid(c, 'pPr'), style = attr(kid(pr, 'pStyle'), 'val'), own = kid(pr, 'numPr'), np = own || styleNum(style);
          const level = headings[style], id = attr(kid(np, 'numId'), 'val') || attr(kid(styleNum(style), 'numId'), 'val');
          if (np && id && id !== '0' && !level) {
            const depth = clamp(+(attr(kid(np, 'ilvl'), 'val') || 0), 0, 8);
            const fmt = (numMap[id] || [])[depth] || 'bullet', tag = fmt === 'bullet' || fmt === 'none' ? 'ul' : 'ol';
            lists.length = Math.min(lists.length, depth + 1);
            if (lists[depth] && lists[depth].dataset.num !== id) lists.length = depth;   // a different list starts
            while (lists.length <= depth) {
              const l = el(tag); l.dataset.num = id;
              const parent = lists.length ? lists[lists.length - 1] : null;
              (parent ? parent.lastElementChild || parent : into).appendChild(l);
              lists.push(l);
            }
            const li = el('li'); await inline(c, li); lists[depth].appendChild(li);
            continue;
          }
          lists.length = 0;
          const p = el(level ? 'h' + clamp(level, 1, 6) : 'p');
          const align = attr(kid(pr, 'jc'), 'val');
          if (align === 'center') p.style.textAlign = 'center';
          else if (align === 'right' || align === 'end') p.style.textAlign = 'right';
          if (on(pr, 'pageBreakBefore')) into.appendChild(el('div', 'rd-break'));
          await inline(c, p);
          if (!p.childNodes.length) p.className = 'rd-empty';
          into.appendChild(p);
        } else if (c.localName === 'tbl') {
          lists.length = 0;
          const wrap = el('div', 'tw'), t = el('table');
          for (const tr of kids(c, 'tr')) {
            const row = t.appendChild(el('tr'));
            for (const tc of kids(tr, 'tc')) {
              const pr = kid(tc, 'tcPr'), merge = kid(pr, 'vMerge');
              if (merge && attr(merge, 'val') !== 'restart') { row.appendChild(el('td', 'rd-merged')); continue; }
              const td = row.appendChild(el('td'));
              td.colSpan = +(attr(kid(pr, 'gridSpan'), 'val') || 1);
              await blocks(tc, td);
            }
          }
          wrap.appendChild(t); into.appendChild(wrap);
        } else if (c.localName === 'sdt' || c.localName === 'sdtContent') {
          lists.length = 0; await blocks(c, into);
        }
      }
    }
    const box = el('div', 'rd-doc');
    await blocks(all(doc, 'body')[0] || doc.documentElement, box);
    const fn = await zip.xml('word/footnotes.xml');
    const notes = all(fn, 'footnote').filter(f => !attr(f, 'type'));
    if (notes.length) {
      box.appendChild(el('hr'));
      for (const f of notes) {
        const d = box.appendChild(el('div', 'rd-foot'));
        d.appendChild(el('sup', '', attr(f, 'id')));
        await blocks(f, d);
      }
    }
    out.appendChild(box);
  }

  /* ---------------- XLSX ---------------- */
  const colIndex = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const colName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  function formatNumber(v, fmt, date1904) {
    const n = Number(v);
    if (!isFinite(n)) return v;
    const bare = fmt.code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    if ((fmt.id >= 14 && fmt.id <= 22) || (fmt.id >= 45 && fmt.id <= 47) || /[ymdhs]/i.test(bare)) {
      const iso = new Date(Math.round((n + (date1904 ? 1462 : 0) - 25569) * 86400000));
      if (!isNaN(iso)) {
        const s = iso.toISOString(), time = s.slice(11, 16);
        return n < 1 ? time : s.slice(0, 10) + (n % 1 ? ' ' + time : '');
      }
    }
    const dec = (bare.split(';')[0].match(/\.(0+)/) || [, ''])[1].length;
    const opt = {minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: /#,#|0,0/.test(bare) || fmt.id === 3 || fmt.id === 4};
    if (bare.includes('%') || fmt.id === 9 || fmt.id === 10)
      return (n * 100).toLocaleString('en-US', fmt.id === 10 ? {minimumFractionDigits: 2, maximumFractionDigits: 2} : opt) + '%';
    if (fmt.id === 0 && !fmt.code) return String(+n.toPrecision(12));
    return n.toLocaleString('en-US', fmt.id === 4 || fmt.id === 2 ? {...opt, minimumFractionDigits: 2, maximumFractionDigits: 2} : opt);
  }
  async function xlsx(zip, out, tools) {
    const main = 'xl/workbook.xml', wb = await zip.xml(main);
    if (!wb) throw new Error('Not an Excel workbook.');
    const rel = await rels(zip, main);
    const shared = all(await zip.xml('xl/sharedStrings.xml'), 'si').map(si =>
      all(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
    const st = await zip.xml('xl/styles.xml'), codes = {};
    all(st, 'numFmt').forEach(f => { codes[f.getAttribute('numFmtId')] = f.getAttribute('formatCode'); });
    const xfs = kids(all(st, 'cellXfs')[0], 'xf').map(x => {
      const id = +(x.getAttribute('numFmtId') || 0);
      return {id, code: codes[id] || ''};
    });
    const date1904 = /^(1|true)$/.test(attr(all(wb, 'workbookPr')[0], 'date1904') || '');
    const sheets = all(wb, 'sheet').map(s => ({name: s.getAttribute('name'), path: (rel[relAttr(s, 'id')] || {}).target}))
      .filter(s => s.path && zip.files.has(s.path));
    const body = out.appendChild(el('div'));
    const MAX_ROWS = 2000, MAX_COLS = 100, my = token;

    async function open(i) {
      const x = await zip.xml(sheets[i].path);
      if (my !== token) return;
      const rows = all(x, 'row'), grid = [];
      let width = 0, clipped = rows.length > MAX_ROWS, next = 0;
      for (const r of rows.slice(0, MAX_ROWS)) {
        const at = r.getAttribute('r') ? +r.getAttribute('r') - 1 : next;
        next = at + 1;
        if (at >= MAX_ROWS) { clipped = true; break; }
        const cells = grid[at] = [];
        let col = 0;
        for (const c of kids(r, 'c')) {
          const ref = c.getAttribute('r');
          if (ref) col = colIndex(ref);
          if (col >= MAX_COLS) { clipped = true; break; }
          const type = c.getAttribute('t'), v = kid(c, 'v'), f = kid(c, 'f');
          let val = '', numeric = false;
          if (type === 'inlineStr') val = all(c, 't').map(t => t.textContent).join('');
          else if (v) {
            val = v.textContent;
            if (type === 's') val = shared[+val] || '';
            else if (type === 'b') val = val === '1' ? 'TRUE' : 'FALSE';
            else if (!type || type === 'n') { val = formatNumber(val, xfs[+(c.getAttribute('s') || 0)] || {id: 0, code: ''}, date1904); numeric = true; }
          } else if (f && f.textContent) val = '=' + f.textContent;
          cells[col] = {val, numeric};
          if (val !== '') width = Math.max(width, col + 1);
          col++;
        }
      }
      const spans = new Map(), hidden = new Set();
      all(x, 'mergeCell').forEach(m => {
        const [a, b] = (m.getAttribute('ref') || '').split(':');
        if (!b) return;
        const r0 = +a.replace(/^\D+/, '') - 1, r1 = +b.replace(/^\D+/, '') - 1, c0 = colIndex(a), c1 = colIndex(b);
        if (r0 >= MAX_ROWS || c0 >= MAX_COLS || (r1 - r0 + 1) * (c1 - c0 + 1) > 5000) return;
        spans.set(r0 + ',' + c0, [r1 - r0 + 1, c1 - c0 + 1]);
        for (let y = r0; y <= r1; y++) for (let z = c0; z <= c1; z++) if (y !== r0 || z !== c0) hidden.add(y + ',' + z);
      });
      body.textContent = '';
      if (!grid.length || !width) return body.appendChild(note('This sheet is empty.'));
      const wrap = body.appendChild(el('div', 'rd-sheet')), t = wrap.appendChild(el('table'));
      const head = t.appendChild(el('tr'));
      head.appendChild(el('th'));
      for (let c = 0; c < width; c++) head.appendChild(el('th', '', colName(c)));
      for (let y = 0; y < grid.length; y++) {
        const tr = t.appendChild(el('tr'));
        tr.appendChild(el('th', '', String(y + 1)));
        for (let c = 0; c < width; c++) {
          if (hidden.has(y + ',' + c)) continue;
          const cell = grid[y] && grid[y][c], td = tr.appendChild(el('td', cell && cell.numeric ? 'num' : '', cell ? cell.val : ''));
          const s = spans.get(y + ',' + c);
          if (s) { td.rowSpan = s[0]; td.colSpan = s[1]; }
        }
      }
      if (clipped) body.appendChild(note('Large sheet: only the first ' + MAX_ROWS + ' rows and ' + MAX_COLS + ' columns are shown.'));
    }
    if (!sheets.length) return out.appendChild(note('No sheets found.'));
    const sel = el('select');
    sheets.forEach((s, i) => sel.appendChild(new Option(s.name, i)));
    sel.onchange = () => open(+sel.value).catch(e => toast(e.message));
    tools.append(sel, el('span', 'm', sheets.length + (sheets.length > 1 ? ' sheets' : ' sheet')));
    await open(0);
  }

  /* ---------------- PPTX ---------------- */
  async function pptx(zip, out, tools) {
    const main = 'ppt/presentation.xml', pres = await zip.xml(main);
    if (!pres) throw new Error('Not a PowerPoint presentation.');
    const rel = await rels(zip, main);
    const slides = all(pres, 'sldId').map(s => (rel[relAttr(s, 'id')] || {}).target).filter(Boolean);
    const lineOf = p => [...p.children].map(c => c.localName === 'br' ? '\n' : all(c, 't').map(t => t.textContent).join('')).join('');
    tools.appendChild(el('span', 'm', slides.length + ' slides · text and pictures only, layout is not reproduced'));
    for (let i = 0; i < slides.length; i++) {
      const x = await zip.xml(slides[i]), r = await rels(zip, slides[i]);
      const card = el('section', 'rd-slide');
      card.appendChild(el('small', '', 'Slide ' + (i + 1)));
      for (const node of all(x, 'spTree')[0] ? all(x, 'spTree')[0].getElementsByTagNameNS('*', '*') : []) {
        if (node.localName === 'sp') {
          const type = attr(all(node, 'ph')[0], 'type') || '';
          const ps = all(node, 'p').filter(p => lineOf(p).trim());
          if (!ps.length) continue;
          if (/title/i.test(type) && type !== 'subTitle') { card.appendChild(el('h3', '', ps.map(lineOf).join(' '))); continue; }
          for (const p of ps) {
            const d = card.appendChild(el('p', '', lineOf(p)));
            d.style.marginLeft = clamp(+(attr(kid(p, 'pPr'), 'lvl') || 0), 0, 8) * 1.2 + 'em';
          }
        } else if (node.localName === 'pic') {
          const rr = r[relAttr(all(node, 'blip')[0], 'embed')];
          const u = rr && !rr.ex && await zip.image(rr.target);
          if (u) { const im = card.appendChild(el('img')); im.src = u; im.alt = ''; }
          else card.appendChild(note('[picture format not supported]'));
        } else if (node.localName === 'tbl') {
          const t = card.appendChild(el('div', 'tw')).appendChild(el('table'));
          for (const tr of kids(node, 'tr')) {
            const row = t.appendChild(el('tr'));
            for (const tc of kids(tr, 'tc')) row.appendChild(el('td', '', all(tc, 'p').map(lineOf).join('\n')));
          }
        }
      }
      const notesRel = Object.values(r).find(v => /notesSlide$/.test(v.type));
      if (notesRel) {
        const n = await zip.xml(notesRel.target);
        const text = all(n, 'sp').filter(s => attr(all(s, 'ph')[0], 'type') === 'body')
          .flatMap(s => all(s, 'p').map(lineOf)).join('\n').trim();
        if (text) { const det = card.appendChild(el('details')); det.appendChild(el('summary', '', 'Notes')); det.appendChild(el('p', '', text)); }
      }
      out.appendChild(card);
    }
  }

  /* ---------------- EPUB ---------------- */
  const HTML_OK = new Set(('p div span h1 h2 h3 h4 h5 h6 em strong b i u s small big sub sup br hr blockquote pre code ' +
    'ul ol li dl dt dd table thead tbody tfoot tr th td caption figure figcaption section article aside header footer ' +
    'a img ruby rt rp q cite abbr mark center').split(' '));
  async function epub(zip, out, tools, d) {
    const cont = await zip.xml('META-INF/container.xml');
    const opfPath = attr(all(cont, 'rootfile')[0], 'full-path');
    const opf = opfPath && await zip.xml(opfPath);
    if (!opf) throw new Error('Not a readable EPUB.');
    const enc = await zip.text('META-INF/encryption.xml');
    const base = dirOf(opfPath), items = {};
    const path = href => { let h = href.split('#')[0]; try { h = decodeURIComponent(h); } catch (e) {} return h; };
    all(opf, 'item').forEach(i => {
      items[i.getAttribute('id')] = {path: join(base, path(i.getAttribute('href') || '')), type: i.getAttribute('media-type') || '', props: i.getAttribute('properties') || ''};
    });
    const spine = all(opf, 'itemref').map(r => items[r.getAttribute('idref')]).filter(i => i && zip.files.has(i.path));
    if (!spine.length) throw new Error('This EPUB has no readable chapters.');
    const titles = {};
    const nav = Object.values(items).find(i => /\bnav\b/.test(i.props));
    const ncx = Object.values(items).find(i => i.type === 'application/x-dtbncx+xml');
    if (nav) all(await zip.xml(nav.path), 'a').forEach(a => {
      const p = join(dirOf(nav.path), path(a.getAttribute('href') || ''));
      if (!titles[p]) titles[p] = a.textContent.trim();
    });
    if (ncx) all(await zip.xml(ncx.path), 'navPoint').forEach(n => {
      const p = join(dirOf(ncx.path), path(attr(kid(n, 'content'), 'src') || ''));
      if (!titles[p]) titles[p] = (all(n, 'text')[0] || {textContent: ''}).textContent.trim();
    });

    const body = el('div', 'rd-doc'), my = token;
    let cur = 0, chapterUrls = [], turn = 0;
    const sel = el('select');
    spine.forEach((s, i) => sel.appendChild(new Option(titles[s.path] || 'Part ' + (i + 1), i)));

    async function chapter(i, anchor, scroll) {
      const t = ++turn;
      cur = clamp(i, 0, spine.length - 1);
      const file = spine[cur].path;
      const src = await zip.text(file) || '';
      let x = new DOMParser().parseFromString(src, 'application/xhtml+xml');
      if (x.getElementsByTagName('parsererror').length) x = new DOMParser().parseFromString(src, 'text/html');
      const frag = document.createDocumentFragment(), made = [];
      async function copy(from, to) {
        for (const c of from.childNodes) {
          if (c.nodeType === 3) { to.appendChild(document.createTextNode(c.nodeValue)); continue; }
          if (c.nodeType !== 1) continue;
          let tag = c.localName.toLowerCase();
          if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') continue;
          if (tag === 'image') tag = 'img';                      // SVG cover wrapper
          if (!HTML_OK.has(tag)) { await copy(c, to); continue; }
          const n = el(tag);
          const id = c.getAttribute('id');
          if (id) n.id = 'ep-' + id;                              // never collide with app ids
          if (tag === 'img') {
            const ref = c.getAttribute('src') || attr(c, 'href');
            const u = ref && !/^[a-z]+:/i.test(ref) && await zip.image(join(dirOf(file), path(ref)));
            if (!u) continue;
            made.push(u); n.src = u; n.alt = c.getAttribute('alt') || '';
          } else if (tag === 'a') {
            const href = c.getAttribute('href') || '';
            if (webLink(href)) { n.href = href; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
            else if (href) {
              const [p, hash] = href.split('#');
              const to2 = p ? spine.findIndex(s => s.path === join(dirOf(file), path(p))) : cur;
              if (to2 >= 0) { n.className = 'rd-jump'; n.onclick = e => { e.stopPropagation(); chapter(to2, hash, true); }; }
            }
          } else if (tag === 'td' || tag === 'th') {
            n.colSpan = +c.getAttribute('colspan') || 1; n.rowSpan = +c.getAttribute('rowspan') || 1;
          }
          await copy(c, n);
          to.appendChild(n);
        }
      }
      await copy(x.getElementsByTagName('body')[0] || x.documentElement, frag);
      if (my !== token || t !== turn) return;
      chapterUrls.forEach(dropUrl); chapterUrls = made;
      body.textContent = ''; body.appendChild(frag);
      sel.value = cur;
      prev.disabled = prev2.disabled = cur === 0;
      next.disabled = next2.disabled = cur === spine.length - 1;
      d.page = cur; safe(put('docs', d));
      const target = anchor && body.querySelector('#' + CSS.escape('ep-' + anchor));
      if (target) target.scrollIntoView();
      else if (scroll) scrollTo(0, 0);
    }
    const go = n => chapter(n, null, true).catch(e => toast(e.message));
    const prev = button('‹ Prev', () => go(cur - 1)), next = button('Next ›', () => go(cur + 1));
    const prev2 = button('‹ Previous chapter', () => go(cur - 1)), next2 = button('Next chapter ›', () => go(cur + 1));
    sel.onchange = () => go(+sel.value);
    tools.append(prev, sel, next);
    if (enc && /EncryptedData/.test(enc) && /xmlenc#aes/i.test(enc)) out.appendChild(note('This book has DRM protection, so some content cannot be shown.'));
    const foot = el('div', 'rd-foot-nav');
    foot.append(prev2, next2);
    out.append(body, foot);
    await chapter(d.page || 0);
    if (my === token) bookSrc = {el: () => body, at: () => cur, count: spine.length, go: i => chapter(i, null, false)};
  }

  /* ---------------- lazy page list, shared by PDF and webtoon ---------------- */
  function lazy(boxes, load, unload) {
    const live = new Set();
    const io = new IntersectionObserver(es => es.forEach(e => {
      const i = +e.target.dataset.i;
      if (e.isIntersecting && !live.has(i)) { live.add(i); load(i, boxes[i]).catch(err => { live.delete(i); toast(err.message); }); }
      else if (!e.isIntersecting && live.has(i)) { live.delete(i); unload(i, boxes[i]); }
    }), {rootMargin: '150% 0px'});
    boxes.forEach(b => io.observe(b));
    cleanups.push(() => io.disconnect());
    return () => { [...live].forEach(i => unload(i, boxes[i])); live.clear(); boxes.forEach(b => { io.unobserve(b); io.observe(b); }); };
  }
  /* page counter + "go to page"; remembers the last page */
  function pageCounter(tools, boxes, d) {
    const b = button('', () => {
      const v = parseInt(prompt('Go to page (1–' + boxes.length + '):', cur + 1), 10);
      if (v) jump(v - 1);
    }, 'Go to page');
    let cur = 0, timer = 0, ready = false;
    const set = i => { cur = i; b.textContent = (i + 1) + ' / ' + boxes.length; };
    const jump = i => { i = clamp(i, 0, boxes.length - 1); set(i); scrollTo(0, boxes[i].getBoundingClientRect().top + scrollY - headerH() - 4); };
    listen(window, 'scroll', () => {
      if (!ready) return;
      const y = headerH() + innerHeight * 0.3;
      let lo = 0, hi = boxes.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (boxes[m].getBoundingClientRect().top <= y) lo = m; else hi = m - 1; }
      set(lo);
      clearTimeout(timer);
      timer = setTimeout(() => { d.page = cur; safe(put('docs', d)); }, 400);
    }, {passive: true});
    cleanups.push(() => clearTimeout(timer));
    set(clamp(d.page || 0, 0, boxes.length - 1));
    tools.appendChild(b);
    return {jump, get page() { return cur; }, start() { jump(cur); setTimeout(() => { ready = true; }, 100); }};
  }
  const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  function zoomButtons(tools, apply) {
    const step = k => {
      const i = ZOOMS.indexOf(S.zoom || 1);
      S.zoom = ZOOMS[clamp((i < 0 ? 2 : i) + k, 0, ZOOMS.length - 1)]; saveS(); apply();
    };
    tools.append(button('−', () => step(-1), 'Zoom out'), button('+', () => step(1), 'Zoom in'));
  }

  /* ---------------- PDF ---------------- */
  let pdfLib = null;
  async function loadPdf() {
    if (!/^https?:/.test(location.protocol)) throw new Error('PDF needs the local server: run serve.py.');
    if (!pdfLib) {
      const root = new URL('lib/pdfjs/', location.href).href;
      pdfLib = import(root + 'pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = root + 'pdf.worker.min.mjs'; return {m, root}; })
        .catch(e => { pdfLib = null; throw new Error('The PDF engine could not load in this browser. Try updating it.'); });
    }
    return pdfLib;
  }
  async function pdf(blob, out, tools, d) {
    const {m, root} = await loadPdf(), my = token;
    const task = m.getDocument({data: new Uint8Array(await blob.arrayBuffer()), cMapUrl: root + 'cmaps/', cMapPacked: true,
      standardFontDataUrl: root + 'standard_fonts/', wasmUrl: root + 'wasm/', enableXfa: false});
    cleanups.push(() => task.destroy());
    task.onPassword = (give, why) => {
      const p = prompt(why === 2 ? 'Wrong password. Try again:' : 'This PDF has a password:');
      if (p === null) task.destroy(); else give(p);
    };
    const doc = await task.promise;
    if (my !== token) return;
    const first = (await doc.getPage(1)).getViewport({scale: 1});
    const list = out.appendChild(el('div', 'rd-pages'));
    const boxes = Array.from({length: doc.numPages}, (_, i) => {
      const b = list.appendChild(el('div', 'rd-page'));
      b.dataset.i = i; b.style.aspectRatio = first.width + ' / ' + first.height;
      return b;
    });
    const running = new Map();
    async function load(i, box) {
      const page = await doc.getPage(i + 1);
      if (my !== token) return;
      const base = page.getViewport({scale: 1});
      box.style.aspectRatio = base.width + ' / ' + base.height;
      let scale = box.clientWidth / base.width * Math.min(devicePixelRatio || 1, 2);
      scale = Math.min(scale, Math.sqrt(12e6 / (base.width * base.height)));   // keep phone memory sane
      const view = page.getViewport({scale}), c = el('canvas');
      c.width = Math.ceil(view.width); c.height = Math.ceil(view.height);
      const job = page.render({canvas: c, viewport: view});
      if (running.has(i)) running.get(i).cancel();
      running.set(i, job);
      try { await job.promise; } catch (e) { if (e.name === 'RenderingCancelledException') return; throw e; }
      if (running.get(i) !== job) return;
      box.textContent = ''; box.appendChild(c);
    }
    const unload = (i, box) => {
      if (running.has(i)) { running.get(i).cancel(); running.delete(i); }
      box.textContent = '';
    };
    const counter = pageCounter(tools, boxes, d);
    const width = () => { list.style.width = (S.zoom || 1) * 100 + '%'; };
    width();
    const redraw = lazy(boxes, load, unload);
    async function zoomPage(i) {                 // tap a page: re-render it large, then pinch
      try {
        const pg = await doc.getPage(i + 1), base = pg.getViewport({scale: 1});
        const view = pg.getViewport({scale: Math.min(2400 / base.width, Math.sqrt(12e6 / (base.width * base.height)))}), c = el('canvas');
        c.width = Math.ceil(view.width); c.height = Math.ceil(view.height);
        await pg.render({canvas: c, viewport: view}).promise;
        if (my === token) zoomOpen(c);
      } catch (e) { toast('Could not zoom this page'); }
    }
    boxes.forEach((b, i) => { b.onclick = () => zoomPage(i); });
    window.hvZoom = {id: d.id, open: () => zoomPage(counter.page)};
    zoomButtons(tools, () => { const at = counter.page; width(); redraw(); counter.jump(at); });
    tools.appendChild(button('Copy page text', async () => {
      try {
        const t = await (await doc.getPage(counter.page + 1)).getTextContent();
        const text = t.items.map(x => (x.str || '') + (x.hasEOL ? '\n' : '')).join('');
        if (!text.trim()) return toast('No text on this page (it may be a scan)');
        toast(await copyText(text) ? 'Page text copied' : 'Copy failed');
      } catch (e) { toast('Could not read the text'); }
    }));
    let lastW = list.clientWidth, rt = 0;
    listen(window, 'resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (list.clientWidth !== lastW) { lastW = list.clientWidth; redraw(); } }, 300); });
    counter.start();
    let at = counter.page;
    bookSrc = {
      count: () => doc.numPages, start: () => (at = counter.page), save: i => { at = i; },
      label: i => (i + 1) + ' / ' + doc.numPages,
      make: async i => {
        const pg = await doc.getPage(i + 1), base = pg.getViewport({scale: 1}), st = document.getElementById('bkst');
        const fit = Math.min(st.clientWidth / base.width, st.clientHeight / base.height), dpr = Math.min(devicePixelRatio || 1, 2);
        const view = pg.getViewport({scale: Math.min(fit * dpr, Math.sqrt(12e6 / (base.width * base.height)))}), c = el('canvas');
        c.width = Math.ceil(view.width); c.height = Math.ceil(view.height);
        c.style.width = base.width * fit + 'px'; c.style.height = base.height * fit + 'px';
        await pg.render({canvas: c, viewport: view}).promise;
        const p = el('div', 'bk-page bk-center'); p.appendChild(c); return p;
      },
      done: i => counter.jump(i),
    };
  }

  /* ---------------- comics / webtoon (cbz, zip of pictures) ---------------- */
  async function comic(zip, out, tools, d) {
    const names = [...zip.files.keys()]
      .filter(n => MIME[ext(n)] && !/(^|\/)(__MACOSX|\.)/.test(n))
      .sort((a, b) => a.localeCompare(b, undefined, {numeric: true, sensitivity: 'base'}));
    if (!names.length) {
      const all_ = [...zip.files.values()];
      out.appendChild(note('No pictures inside. This zip holds ' + all_.length + ' file(s):'));
      const ul = out.appendChild(el('ul'));
      all_.slice(0, 500).forEach(f => ul.appendChild(el('li', '', f.name + '  (' + kb(f.usize) + ')')));
      return;
    }
    const my = token, holder = out.appendChild(el('div'));
    let mode = S.cmode === 'pages' ? 'pages' : 'strip', stop = () => {};
    const bar = el('span', 'rd-bar');
    tools.appendChild(bar);
    let at = 0;
    const shown = [];
    bookSrc = {
      get rtl() { return !!S.rtl; },
      count: () => names.length, start: () => (at = clamp(d.page || 0, 0, names.length - 1)),
      save: i => { at = i; d.page = i; safe(put('docs', d)); },
      label: i => (i + 1) + ' / ' + names.length + (S.rtl ? ' · manga' : ''),
      make: async i => {
        const u = await zip.image(names[i]), p = el('div', 'bk-page bk-center'), im = p.appendChild(el('img'));
        im.alt = 'Page ' + (i + 1); im.draggable = false; im.src = u; await im.decode().catch(() => {});
        shown.push(u); while (shown.length > 3) dropUrl(shown.shift());
        return p;
      },
      done: () => draw(),
    };

    function draw() {
      stop();                                             // drop the previous mode's listeners
      const base = cleanups.length;
      holder.textContent = ''; bar.textContent = '';
      let dead = false;
      const made = new Map();
      bar.appendChild(button(mode === 'strip' ? '▤ Webtoon' : '▯ Pages', () => {
        mode = mode === 'strip' ? 'pages' : 'strip'; S.cmode = mode; saveS(); scrollTo(0, 0); draw();
      }, 'Switch reading mode'));

      if (mode === 'strip') {
        const list = holder.appendChild(el('div', 'rd-strip'));
        const boxes = names.map((_, i) => { const b = list.appendChild(el('div', 'rd-img')); b.dataset.i = i; return b; });
        const counter = pageCounter(bar, boxes, d);
        const width = () => { list.style.width = (S.zoom || 1) * 100 + '%'; };
        width();
        lazy(boxes, async (i, box) => {
          const u = await zip.image(names[i]);
          if (dead || my !== token || !u) return;
          const im = el('img');
          im.alt = 'Page ' + (i + 1);
          im.onload = () => { box.style.aspectRatio = im.naturalWidth + ' / ' + im.naturalHeight; box.classList.add('ok'); };
          im.onclick = e => { e.stopPropagation(); const z = el('img'); z.src = u; zoomOpen(z); };
          im.src = u; made.set(i, u); box.textContent = ''; box.appendChild(im);
        }, (i, box) => { box.textContent = ''; if (made.has(i)) { dropUrl(made.get(i)); made.delete(i); } });
        zoomButtons(bar, () => { const at = counter.page; width(); counter.jump(at); });
        counter.start();
        window.hvZoom = {id: d.id, open: async () => { const u = await zip.image(names[counter.page]); if (u) { const z = el('img'); z.src = u; zoomOpen(z); } }};
      } else {
        const stage = holder.appendChild(el('div', 'rd-single')), im = stage.appendChild(el('img'));
        let cur = clamp(d.page || 0, 0, names.length - 1), turn = 0, shownUrl = null;
        const label = button('', () => {
          const v = parseInt(prompt('Go to page (1–' + names.length + '):', cur + 1), 10);
          if (v) show(v - 1);
        });
        async function show(i) {
          const t = ++turn;
          cur = clamp(i, 0, names.length - 1);
          label.textContent = (cur + 1) + ' / ' + names.length;
          const u = await zip.image(names[cur]);
          if (dead || my !== token || t !== turn) return u && dropUrl(u);
          if (shownUrl) dropUrl(shownUrl);
          shownUrl = u; im.src = u; im.alt = 'Page ' + (cur + 1);
          d.page = cur; safe(put('docs', d));
          scrollTo(0, 0);
        }
        const go = n => show(n).catch(e => toast(e.message));
        window.hvZoom = {id: d.id, open: () => { if (shownUrl) { const z = el('img'); z.src = shownUrl; zoomOpen(z); } }};
        stage.onclick = e => {
          e.stopPropagation();
          const r = stage.getBoundingClientRect(), left = e.clientX - r.left < r.width / 2;
          go(cur + (left !== !!S.rtl ? -1 : 1));
        };
        listen(window, 'keydown', e => {
          if (e.target.matches('input,textarea,select')) return;
          if (e.key === 'ArrowRight') go(cur + (S.rtl ? -1 : 1));
          else if (e.key === 'ArrowLeft') go(cur + (S.rtl ? 1 : -1));
        });
        const dir = button(S.rtl ? '← Manga' : '→ Comic', () => {
          S.rtl = !S.rtl; saveS(); dir.textContent = S.rtl ? '← Manga' : '→ Comic';
        }, 'Reading direction');
        bar.append(button('‹', () => go(cur - 1), 'Previous page'), label, button('›', () => go(cur + 1), 'Next page'), dir);
        go(cur);
      }
      const mine = cleanups.splice(base);
      stop = () => { dead = true; mine.forEach(f => f()); made.forEach(dropUrl); };
      cleanups.push(stop);
    }
    draw();
  }

  /* ---------------- entry ---------------- */
  async function show(d, out, tools) {
    close();
    const my = token;
    out.textContent = ''; tools.textContent = '';
    tools.classList.add('rd-sticky');
    cleanups.push(() => tools.classList.remove('rd-sticky'));
    const wait = out.appendChild(note('Opening…'));
    try {
      let blob = d.blob;
      if (!blob && d.src) {
        const r = await fetch(d.src, {cache: 'no-store'});
        if (!r.ok) throw new Error('Could not read the file (' + r.status + ').');
        blob = await r.blob();
      }
      if (my !== token) return;
      if (!blob) throw new Error('This file is no longer stored. Open it again.');
      if (d.type === 'pdf') await pdf(blob, out, tools, d);
      else {
        const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
        if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error('This is an old-format or password-protected Office file, which cannot be shown.');
        if (head[0] === 0x52 && head[1] === 0x61 && head[2] === 0x72) throw new Error('This is a RAR archive (CBR). Only ZIP/CBZ is supported.');
        const zip = await unzip(blob);
        if (my !== token) return;
        await {docx, xlsx, pptx, epub, comic}[d.type](zip, out, tools, d);
      }
    } catch (e) {
      if (my === token) out.appendChild(note(e.message || 'Could not open this file.'));
    } finally {
      wait.remove();
    }
  }
  return {show, close, book: () => bookSrc};
})();
