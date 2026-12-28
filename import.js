/* يقرأ ملفات الكشوف داخل المتصفح ويعيد جداول من نصوص. لا يُرفع الملف ولا محتواه إلى أي جهة.
   النوع يُعرف من محتوى الملف لا من اسمه. ملفات PDF تقرؤها pdf.js، والصور Tesseract، وكلاهما في مجلد vendor ويُحمّل عند الحاجة فقط */
export class Unreadable extends Error {}
const bad = m => { throw new Unreadable(m); };
const LOCKED = 'الملف محمي بكلمة مرور. احفظه دون حماية ثم أعد المحاولة', BROKEN = 'الملف تالف أو لم يكتمل تحميله';
const text = (b, enc = 'utf-8') => new TextDecoder(enc).decode(b);
const split = s => s.trim() ? s.trim().split(/\t|\s{3,}|\s*[|؛;]\s*/) : [];

/* ---------- ZIP وXML ---------- */
async function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), files = new Map(); let e = b.length - 22, budget = 150e6;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) bad(BROKEN);
  for (let i = 0, p = v.getUint32(e + 16, true); i < v.getUint16(e + 10, true); i++) {
    if (v.getUint32(p, true) !== 0x02014b50) bad(BROKEN);
    const n = v.getUint16(p + 28, true), name = text(b.subarray(p + 46, p + 46 + n));
    files.set(name.replace(/\\/g, '/'), { flag: v.getUint16(p + 8, true), how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), full: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) });
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const bytes = async name => {
    const f = files.get(name); if (!f) return null;
    if (f.flag & 1) bad(LOCKED);
    if ((budget -= f.full) < 0) bad('محتوى الملف أكبر من المسموح');
    const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = b.subarray(s, s + f.size);
    if (!f.how) return raw;
    const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), out = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > f.full + 1024) bad(BROKEN); out.push(value); }
    const all = new Uint8Array(n); let at = 0; for (const c of out) { all.set(c, at); at += c.length; }
    return all;
  };
  return { names: [...files.keys()], bytes, xml: async n => { const d = await bytes(n); return d && text(d); } };
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plainOf = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1)) || 32) : ENT[k] ?? m);
/** يمر على وسوم XML بالترتيب: open(اسم، خصائص، مغلق ذاتيًا)، close(اسم)، chars(نص) */
function scan(xml, { open = () => {}, close = () => {}, chars = () => {} }) {
  const re = /<(\/?)([^\s/>!?]+)((?:"[^"]*"|'[^']*'|[^>"'])*)>|<!\[CDATA\[([\s\S]*?)\]\]>|<[!?][^>]*>|([^<]+)/g; let m;
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) chars(plainOf(m[5])); else if (m[4] !== undefined) chars(m[4]);
    else if (m[2]) { const n = m[2].replace(/^.*:/, ''), self = m[3].endsWith('/'); if (m[1]) close(n); else { open(n, k => { const a = m[3].match(new RegExp(`(?:^|[\\s:])${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)); return a ? plainOf(a[1] ?? a[2]) : null; }, self); if (self) close(n); } }
  }
}

/* ---------- Word وPowerPoint وOpenDocument: جداول وفقرات بترتيبها ---------- */
function flow(xml, rows) {
  const stack = []; let para = '', skip = 0, cell = null, inText = false;
  const top = () => stack.at(-1);
  scan(xml, {
    open(n, a, self) {
      if (n === 'Fallback' || n === 'del' || n === 'moveFrom') { if (!self) skip++; return; }
      if (skip) return;
      if (n === 'tbl' || n === 'table') { if (!self) { stack.push({ rows: [], row: null, cell, para }); cell = null; para = ''; } }
      else if ((n === 'tr' || n === 'table-row') && top()) { top().row = []; top().times = +a('number-rows-repeated') || 1; }
      else if (['tc', 'table-cell', 'covered-table-cell'].includes(n) && top()?.row) {
        const typ = a('value-type'); cell = { t: '', span: +a('gridSpan') || 1, times: Math.min(+a('number-columns-repeated') || 1, 200), up: a('vMerge') === '1' || n[0] === 'c', val: ['float', 'percentage'].includes(typ) ? a('value') : typ === 'date' ? (a('date-value') || '').slice(0, 10) : null }; para = '';
      }
      else if (n === 'gridSpan' && cell) cell.span = +a('val') || 1;
      else if (n === 'vMerge' && cell) cell.up = a('val') !== 'restart';
      else if (n === 't') inText = true;
      else if (n === 'tab') para += '\t'; else if (n === 'br' || n === 'line-break') para += ' '; else if (n === 's' && self) para += ' '.repeat(Math.min(+a('c') || 1, 20));
    },
    chars(t) { if (!skip && (inText || odf)) para += t; },
    close(n) {
      if (n === 'Fallback' || n === 'del' || n === 'moveFrom') { skip = Math.max(0, skip - 1); return; }
      if (skip) return;
      if (n === 't') inText = false;
      else if (n === 'p' || n === 'h') { if (cell) cell.t += (cell.t ? ' ' : '') + para.trim(); else if (!stack.length && para.trim()) rows.push(split(para)); para = ''; }
      else if (['tc', 'table-cell', 'covered-table-cell'].includes(n) && cell && top()?.row) {
        const r = top().row, v = cell.up ? top().rows.at(-1)?.[r.length] || '' : cell.val ?? cell.t; r.push(v);
        for (let i = 1; i < cell.span; i++) r.push('');
        for (let i = 1; i < cell.times; i++) r.push(v);
        cell = null;
      }
      else if ((n === 'tr' || n === 'table-row') && top()?.row) { if (top().row.some(Boolean)) for (let i = 0; i < Math.min(top().times, 500); i++) top().rows.push(top().row); top().row = null; }
      else if ((n === 'tbl' || n === 'table') && stack.length) { const t = stack.pop(); rows.push(...t.rows); cell = t.cell; para = t.para; }
    },
  });
}
let odf = false;
const media = async (z, re) => { const out = []; for (const n of z.names.filter(n => re.test(n)).slice(0, 30)) out.push(await z.bytes(n)); return out.filter(b => b.length > 20000); };
const byNumber = (z, re) => z.names.filter(n => re.test(n)).sort((a, b) => a.match(re)[1] - b.match(re)[1]);

/* ---------- Excel ---------- */
const DATES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 57, 58]);
const isDate = f => /[ymd]/i.test(f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
/** الرقم كما يراه المستخدم: تاريخ، أو أصفار على اليسار، أو رقم عادي */
function shown(v, fmt, id, from1904) {
  if (typeof v !== 'number' || !isFinite(v)) return String(v ?? '');
  if ((DATES.has(id) || fmt && isDate(fmt)) && v > 59 && v < 80000) return new Date(Math.round((v - 25569 + (from1904 ? 1462 : 0)) * 86400) * 1000).toISOString().slice(0, 10);
  if (fmt && /^0{2,}$/.test(fmt) && v >= 0) return String(Math.round(v)).padStart(fmt.length, '0');
  return Number.isInteger(v) ? v.toFixed(0) : String(+v.toPrecision(12));
}
const place = (rows, r, c, v) => { if (c < 200 && r < 20000 && v !== '') { (rows[r] ||= [])[c] = v; } };
const square = (rows, merges = []) => {
  for (const [r1, r2, c1, c2] of merges) if (c1 === c2 && r2 > r1 && rows[r1]?.[c1]) for (let r = r1 + 1; r <= Math.min(r2, rows.length - 1); r++) if (rows[r]?.some(Boolean)) rows[r][c1] ??= rows[r1][c1];
  return Array.from(rows, r => Array.from(r || [], c => c ?? ''));
};
const colOf = s => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
async function xlsx(z) {
  const book = await z.xml('xl/workbook.xml'), rels = {}, shared = [], fmts = {}, xfs = [], sheets = []; let y1904 = false;
  scan(await z.xml('xl/_rels/workbook.xml.rels') || '', { open: (n, a) => { if (n === 'Relationship') rels[a('Id')] = a('Target').replace(/^\/xl\/|^\//, ''); } });
  scan(book, { open: (n, a) => { if (n === 'workbookPr') y1904 = /^(1|true)$/.test(a('date1904') || ''); if (n === 'sheet' && !/hidden/i.test(a('state') || '')) sheets.push([a('name'), rels[a('id')]]); } });
  { let on = false, t = '', ph = 0; scan(await z.xml('xl/sharedStrings.xml') || '', { open: n => { if (n === 'si') t = ''; if (n === 'rPh') ph++; on = n === 't' && !ph; }, chars: c => { if (on) t += c; }, close: n => { if (n === 't') on = false; if (n === 'rPh') ph--; if (n === 'si') shared.push(t); } }); }
  { let on = false; scan(await z.xml('xl/styles.xml') || '', { open: (n, a) => { if (n === 'numFmt') fmts[a('numFmtId')] = a('formatCode'); if (n === 'cellXfs') on = true; if (n === 'xf' && on) xfs.push(+a('numFmtId') || 0); }, close: n => { if (n === 'cellXfs') on = false; } }); }
  const out = [];
  for (const [name, path] of sheets) {
    const xml = path && await z.xml('xl/' + path); if (!xml) continue;
    const rows = [], merges = []; let r = -1, c = -1, cell = null, on = false;
    scan(xml, {
      open(n, a) {
        if (n === 'row') { r = a('r') ? +a('r') - 1 : r + 1; c = -1; }
        else if (n === 'c') { const ref = a('r'); c = ref ? colOf(ref.replace(/\d+/, '')) : c + 1; cell = { t: a('t') === 'n' ? '' : a('t'), s: xfs[+a('s') || 0] || 0, v: '' }; }
        else if (cell && (n === 'v' || n === 't')) on = true;
        else if (n === 'mergeCell') { const m = (a('ref') || '').match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/); if (m) merges.push([m[2] - 1, m[4] - 1, colOf(m[1]), colOf(m[3])]); }
      },
      chars(t) { if (on) cell.v += t; },
      close(n) {
        if (n === 'v' || n === 't') on = false;
        else if (n === 'c' && cell) { place(rows, r, c, cell.t === 's' ? shared[+cell.v] || '' : cell.t === 'e' ? '' : cell.t || cell.v === '' ? cell.v : shown(+cell.v, fmts[cell.s], cell.s, y1904)); cell = null; }
      },
    });
    out.push({ name, rows: square(rows, merges) });
  }
  return out;
}

/* ---------- ملفات Office القديمة (97-2003) ---------- */
function cfb(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = p => p + 4 <= b.length ? v.getUint32(p, true) : bad(BROKEN), size = 1 << v.getUint16(30, true), off = s => (s + 1) * size, fat = [];
  const chain = (s, next) => { const out = []; while (s < 0xfffffffa && out.length < 1e6) { out.push(s); s = next(s); } return out; };
  const difat = Array.from({ length: 109 }, (_, i) => u32(76 + i * 4));
  for (let s = u32(68), n = 0; s < 0xfffffffa && n < 1000; n++) { for (let i = 0; i < size / 4 - 1; i++) difat.push(u32(off(s) + i * 4)); s = u32(off(s) + size - 4); }
  for (const s of difat) if (s < 0xfffffffa) for (let i = 0; i < size / 4; i++) fat.push(u32(off(s) + i * 4));
  const join = (list, at, step, len) => { const o = new Uint8Array(Math.min(list.length * step, len ?? Infinity)); list.forEach((s, i) => { if (i * step < o.length) o.set(at(s).subarray(0, o.length - i * step), i * step); }); return o; };
  const big = (s, len) => join(chain(s, x => fat[x] ?? 0xffffffff), x => b.subarray(off(x), off(x) + size), size, len);
  const dir = big(u32(48)), d = new DataView(dir.buffer), list = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) { const n = d.getUint16(p + 64, true); if (n > 1) list.push({ name: text(dir.subarray(p, p + n - 2), 'utf-16le'), type: dir[p + 66], start: d.getUint32(p + 116, true), len: d.getUint32(p + 120, true) }); }
  const root = list.find(x => x.type === 5), mini = root && big(root.start, root.len), mf = big(u32(60)), m = new DataView(mf.buffer);
  return name => { const f = list.find(x => x.type === 2 && x.name === name); if (!f) return null; return f.len >= u32(56) ? big(f.start, f.len) : join(chain(f.start, x => x * 4 + 4 <= mf.length ? m.getUint32(x * 4, true) : 0xffffffff), x => mini.subarray(x * 64, x * 64 + 64), 64, f.len); };
}
function xls(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), recs = [], shared = [], xfs = [], fmts = {}, sheets = []; let y1904 = false;
  for (let p = 0; p + 4 <= b.length;) { const n = v.getUint16(p + 2, true); recs.push({ id: v.getUint16(p, true), at: p, d: b.subarray(p + 4, p + 4 + n) }); p += 4 + n; }
  if (recs[0]?.id !== 0x809 || v.getUint16(4, true) !== 0x600) bad('ملف Excel قديم جدًا. افتحه واحفظه بصيغة xlsx');
  const U = (d, p) => d[p] | d[p + 1] << 8, U4 = (d, p) => (U(d, p) | U(d, p + 2) << 16) >>> 0, F = (d, p) => new DataView(d.buffer, d.byteOffset + p, 8).getFloat64(0, true);
  const str = (d, p, n, wide) => wide ? text(d.subarray(p, p + n * 2), 'utf-16le') : text(d.subarray(p, p + n), 'latin1');
  const rk = x => { const n = x & 2 ? x >> 2 : F(new Uint8Array(new Uint32Array([0, x & 0xfffffffc]).buffer), 0); return x & 1 ? n / 100 : n; };
  let rows = null, merges = null, pend = null;
  for (let i = 0; i < recs.length; i++) {
    const { id, at, d } = recs[i], put = (r, c, x, val) => place(rows, r, c, typeof val === 'number' ? shown(val, fmts[xfs[x]], xfs[x], y1904) : val);
    if (id === 0x2f) bad(LOCKED);
    if (id === 0x809) { const s = sheets.find(s => s.at === at); rows = s ? s.rows : []; merges = s ? s.merges : []; }
    else if (id === 0x22) y1904 = !!d[0];
    else if (id === 0x85) sheets.push({ at: U4(d, 0), hidden: d[4] & 3 || d[5], name: str(d, 8, d[6], d[7] & 1), rows: [], merges: [] });
    else if (id === 0x41e) fmts[U(d, 0)] = str(d, 5, U(d, 2), d[4] & 1);
    else if (id === 0xe0) xfs.push(U(d, 2));
    else if (id === 0xfc) {
      const segs = [d]; while (recs[i + 1]?.id === 0x3c) segs.push(recs[++i].d);
      let k = 0, p = 8; const step = () => { while (p >= segs[k].length && k < segs.length - 1) { p -= segs[k].length; k++; } }, byte = () => { step(); return segs[k][p++]; };
      for (let n = U4(d, 4); n-- > 0 && k < segs.length;) {
        const len = byte() | byte() << 8, fl = byte(), runs = fl & 8 ? byte() | byte() << 8 : 0, ext = fl & 4 ? byte() | byte() << 8 | byte() << 16 | byte() << 24 : 0; let wide = fl & 1, left = len, s = '';
        while (left > 0 && k < segs.length) {
          if (p >= segs[k].length) { if (k === segs.length - 1) break; k++; p = 0; wide = segs[k][p++] & 1; }      // يبدأ كل جزء تابع بنوع ترميزه
          const n2 = Math.min(left, (segs[k].length - p) >> (wide ? 1 : 0)); if (!n2) break;
          s += str(segs[k], p, n2, wide); p += n2 << (wide ? 1 : 0); left -= n2;
        }
        p += runs * 4 + ext; step(); shared.push(s);
      }
    }
    else if (!rows) continue;
    else if (id === 0xfd) put(U(d, 0), U(d, 2), 0, shared[U4(d, 6)] || '');
    else if (id === 0x204) put(U(d, 0), U(d, 2), 0, str(d, 9, U(d, 6), d[8] & 1));
    else if (id === 0x203) put(U(d, 0), U(d, 2), U(d, 4), F(d, 6));
    else if (id === 0x27e) put(U(d, 0), U(d, 2), U(d, 4), rk(U4(d, 6)));
    else if (id === 0xbd) for (let p = 4, c = U(d, 2); p + 6 <= d.length - 2; p += 6, c++) put(U(d, 0), c, U(d, p), rk(U4(d, p + 2)));
    else if (id === 6) { if (U(d, 12) !== 0xffff) put(U(d, 0), U(d, 2), U(d, 4), F(d, 6)); else if (!d[6]) pend = [U(d, 0), U(d, 2)]; }
    else if (id === 0x207 && pend) { put(...pend, 0, str(d, 3, U(d, 0), d[2] & 1)); pend = null; }
    else if (id === 0xe5) for (let p = 2; p + 8 <= d.length; p += 8) merges.push([U(d, p), U(d, p + 2), U(d, p + 4), U(d, p + 6)]);
  }
  return sheets.filter(s => !s.hidden).map(s => ({ name: s.name, rows: square(s.rows, s.merges) }));
}
/** نص Word القديم: خلايا الجدول تنتهي بالرمز 7، ونهاية الصف خلية فارغة إضافية */
function doc(open) {
  const w = open('WordDocument'), v = new DataView(w.buffer, w.byteOffset, w.byteLength), flags = v.getUint16(10, true);
  if (flags & 0x100) bad(LOCKED);
  const t = open(flags & 0x200 ? '1Table' : '0Table') || bad(BROKEN), tv = new DataView(t.buffer, t.byteOffset, t.byteLength); let p = v.getUint32(0x1a2, true), s = '';
  while (t[p] === 1) p += 3 + tv.getUint16(p + 1, true);
  if (t[p] !== 2) bad(BROKEN);
  const n = (tv.getUint32(p + 1, true) - 4) / 12, cps = p + 5, max = v.getUint32(0x4c, true);
  for (let i = 0; i < n; i++) {
    const a = tv.getUint32(cps + i * 4, true), len = Math.min(tv.getUint32(cps + i * 4 + 4, true), max) - a, fc = tv.getUint32(cps + (n + 1) * 4 + i * 8 + 2, true), at = fc & 0x3fffffff;
    if (len > 0) s += fc & 0x40000000 ? text(w.subarray(at / 2, at / 2 + len), 'windows-1252') : text(w.subarray(at, at + len * 2), 'utf-16le');
  }
  s = s.replace(/\x13[^\x14\x15]*\x14?|\x15/g, '').replace(/[\x01\x02\x05\x08]/g, '').replace(/[\x0b\x0c]/g, '\r').replace(/\xa0/g, ' ');
  const parts = s.split('\x07'), rows = [], tail = parts.pop(); let area = [];
  const flush = () => {
    if (!area.length) return;
    let k = 1; while (k < 60 && !(area.length % (k + 1) === 0 && area.every((c, i) => i % (k + 1) !== k || !c.trim()))) k++;
    if (k >= 60) k = area.length;
    for (let i = 0; i < area.length; i += k + 1) rows.push(area.slice(i, i + k).map(c => c.replace(/\r/g, ' ')));
    area = [];
  };
  parts.forEach((c, i) => { if (c.includes('\r') && (!i || !parts[i - 1].trim())) { flush(); const ps = c.split('\r'); c = ps.pop(); ps.filter(x => x.trim()).forEach(x => rows.push(split(x))); } area.push(c); });
  flush(); tail.split('\r').filter(x => x.trim()).forEach(x => rows.push(split(x)));
  return rows;
}
/** PowerPoint القديم: كل خلية شكل مستقل له موضع، فتُجمع الخلايا المتساوية في الارتفاع في صف واحد */
function ppt(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), rows = []; let shapes = null, shape = null;
  (function walk(p, end) {
    while (p + 8 <= end) {
      const ver = v.getUint16(p, true) & 15, id = v.getUint16(p + 2, true), n = v.getUint32(p + 4, true), a = p + 8, z = Math.min(end, a + n);
      if (id === 1006) {
        shapes = []; walk(a, z);
        const lines = new Map(); for (const s of shapes) { const k = s.at ? s.at[1] : -1; lines.set(k, [...(lines.get(k) || []), s]); }
        for (const [, l] of [...lines].sort((x, y) => x[0] - y[0])) if (l.length > 1 && l[0].at) rows.push(l.sort((x, y) => x.at[0] - y.at[0]).map(s => s.t.replace(/[\r\x0b]/g, ' ').trim())); else for (const s of l) s.t.split(/[\r\x0b]/).filter(x => x.trim()).forEach(x => rows.push(split(x)));
        shapes = null;
      } else if (id === 0xf004 && shapes) { shape = { t: '', at: null }; shapes.push(shape); walk(a, z); shape = null; }
      else if (id === 0xf00f && shape) shape.at = [v.getInt32(a, true), v.getInt32(a + 4, true)];
      else if ((id === 4000 || id === 4008) && shape) shape.t += text(b.subarray(a, z), id === 4000 ? 'utf-16le' : 'latin1');
      else if (ver === 15 && (shapes || id === 1000 || id > 1000) && id !== 1016) walk(a, z);
      p = a + n;
    }
  })(0, b.length);
  return rows;
}

/* ---------- نصوص ---------- */
function rtf(s) {
  const arabic = /\\ansicpg1256|\\fcharset178/.test(s), rows = [], stack = []; let st = { skip: false, uc: 1 }, para = '', row = null, eat = 0, bytes = [];
  const flush = () => { if (bytes.length) { para += text(new Uint8Array(bytes), arabic ? 'windows-1256' : 'windows-1252'); bytes = []; } }, add = t => { if (!st.skip) { flush(); para += t; } };
  for (const m of s.matchAll(/\\'([\da-f]{2})|\\([a-z]+)(-?\d+)? ?|\\([^a-z])|([{}])|([^\\{}\r\n]+)/gi)) {
    if (m[5] === '{') { flush(); stack.push({ ...st }); continue; }
    if (m[5] === '}') { flush(); st = stack.pop() || st; eat = 0; continue; }
    if (m[1]) { if (eat) eat--; else if (!st.skip) bytes.push(parseInt(m[1], 16)); continue; }
    if (m[6]) { const t = m[6].slice(eat); eat = Math.max(0, eat - m[6].length); if (t) add(t); continue; }
    if (m[4]) { if (m[4] === '*') st.skip = true; else if (m[4] === '~') add(' '); else if ('\\{}'.includes(m[4])) add(m[4]); continue; }
    const w = m[2];
    if (w === 'u') { add(String.fromCharCode(+m[3] & 0xffff)); eat = st.uc; } else if (w === 'uc') st.uc = +m[3];
    else if (/^(fonttbl|colortbl|stylesheet|info|pict|header[lrf]?|footer[lrf]?|listtable|object)$/.test(w)) st.skip = true;
    else if (st.skip) continue;
    else if (w === 'cell' || w === 'nestcell') { flush(); (row ||= []).push(para.trim()); para = ''; }
    else if (w === 'row' || w === 'nestrow') { flush(); if (row) rows.push(row); row = null; para = ''; }
    else if (w === 'par' || w === 'line' || w === 'sect' || w === 'page') { flush(); if (row) para += ' '; else { if (para.trim()) rows.push(split(para)); para = ''; } }
    else if (w === 'tab') add('\t');
  }
  flush(); if (row) rows.push(row); if (para.trim()) rows.push(split(para));
  return rows;
}
function html(s) {
  const rows = []; let row = null, cell = null, line = '';
  const end = () => { if (row) { if (cell !== null) row.push(cell.trim()); cell = null; if (row.some(Boolean)) rows.push(row); row = null; } }, out = () => { if (line.trim()) rows.push(split(line.replace(/[\r\n]+/g, ' '))); line = ''; };
  scan(s.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, ''), {
    open(n) { n = n.toLowerCase(); if (n === 'tr') { out(); end(); row = []; } else if ((n === 'td' || n === 'th') && row) { if (cell !== null) row.push(cell.trim()); cell = ''; } else if (/^(p|div|li|br|h\d|table)$/.test(n)) { if (cell !== null) cell += ' '; else out(); } },
    chars(t) { if (cell !== null) cell += t; else line += t; },
    close(n) { n = n.toLowerCase(); if (n === 'td' || n === 'th') { if (cell !== null && row) row.push(cell.replace(/\s+/g, ' ').trim()); cell = null; } else if (n === 'tr' || n === 'table') end(); else if (/^(p|div|li|h\d)$/.test(n) && cell === null) out(); },
  });
  end(); out();
  return rows;
}
function decode(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return text(b, 'utf-16le');
  if (b[0] === 0xfe && b[1] === 0xff) return text(b, 'utf-16be');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return text(b, 'windows-1256'); }
}
export function plain(s) {
  const lines = s.split(/\r\n?|\n/).filter(l => l.trim()), hits = c => lines.filter(l => l.includes(c)).length, sep = ['\t', ';', ',', '|', '،'].map(c => [hits(c), c]).filter(([n]) => n >= lines.length * .5).sort((a, b) => b[0] - a[0])[0]?.[1];
  if (!sep) return lines.map(split);
  const rows = [[]]; let cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; } else if (c === sep) { rows.at(-1).push(cell); cell = ''; } else if (c === '\n' || c === '\r') { rows.at(-1).push(cell); cell = ''; rows.push([]); } else cell += c;
  }
  rows.at(-1).push(cell);
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}

/* ---------- PDF ---------- */
const here = p => new URL(p, import.meta.url).href;
let pdfLib = null;
async function pdf(bytes, { say, grid }) {
  const lib = await (pdfLib ||= import('./vendor/pdfjs-4.10.38/pdf.min.mjs')).catch(() => { pdfLib = null; bad('تعذر تحميل قارئ PDF. تأكد من الاتصال'); });
  if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = here('vendor/pdfjs-4.10.38/pdf.worker.min.mjs');
  const task = lib.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  let file; try { file = await task.promise; } catch (e) { bad(e?.name === 'PasswordException' ? LOCKED : BROKEN); }
  try {
    if (file.numPages > 200) bad('ملف PDF أطول من 200 صفحة. قسّمه إلى ملفات أصغر');
    const out = [], scans = []; let ocr = false;
    for (let i = 1; i <= file.numPages; i++) {
      say(`قراءة الصفحة ${i} من ${file.numPages}`, (i - 1) / file.numPages);
      const page = await file.getPage(i), view = page.getViewport({ scale: 1 }), { items } = await page.getTextContent(), all = items.map(x => x.str || '').join('');
      /* صفحة ممسوحة ضوئيًا، أو خطها بلا ترميز فيخرج نصها رموزًا */
      if ((all.match(/\p{L}/gu) || []).length < 12 || (all.match(/[\x00-\x08\ue000-\uf8ff\ufffd]/g) || []).length > all.length * .01) {
        if (scans.length >= 40) bad('الصفحات المصورة أكثر من 40. قسّم الملف إلى ملفات أصغر');
        const scale = Math.min(3, 2400 / Math.max(view.width, view.height) * 1.2), vp = page.getViewport({ scale }), cv = canvas(vp.width, vp.height);
        await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, background: '#fff' }).promise;
        scans.push(i); ocr = true;
        out.push({ rows: grid(await see(cv, t => say(`${t} (صفحة ${i} من ${file.numPages})`, (i - 1) / file.numPages))) });
      } else out.push({ rows: grid(items.filter(x => x.str?.trim()).map(x => { const m = lib.Util.transform(view.transform, x.transform), hgt = Math.hypot(m[2], m[3]) || x.height || 10; return { x0: m[4], x1: m[4] + x.width, y: m[5] - hgt * .35, h: hgt, t: x.str }; })) });
      page.cleanup();
    }
    return { grids: [{ rows: out.flatMap(p => p.rows) }], ocr };
  } finally { task.destroy(); }
}

/* ---------- الصور ---------- */
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
let eye = null;
async function reader() {
  eye ||= (async () => {
    const T = (await import('./vendor/tesseract-7.0.0/tesseract.esm.min.js')).default, dir = here('vendor/tesseract-7.0.0/');
    const open = async lang => { const w = await T.createWorker(lang, 1, { workerPath: dir + 'worker.min.js', corePath: dir + 'tesseract-core-simd-lstm.wasm.js', langPath: dir.slice(0, -1), workerBlobURL: false, gzip: true, cacheMethod: 'none' }); await w.setParameters({ tessedit_pageseg_mode: '7', user_defined_dpi: '300' }); return w; };
    const [ar, en] = await Promise.all([open('ara'), open('eng')]);
    return { ar, en };
  })();
  try { return await eye; } catch (e) { console.warn('ocr', e); eye = null; bad('تعذر تحميل قارئ الصور. تأكد من الاتصال ثم أعد المحاولة'); }
}
/** أسود وأبيض بحسب إضاءة كل منطقة، فلا يضر ظل اليد أو طرف الورقة */
function ink(cv) {
  const { width: w, height: h } = cv, px = cv.getContext('2d').getImageData(0, 0, w, h).data, g = new Uint8Array(w * h), sum = new Float64Array((w + 1) * (h + 1)), r = Math.round(Math.max(w, h) / 60), on = new Uint8Array(w * h), even = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11;
  for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w; x++) { s += g[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, y - r), b = Math.min(h, y + r + 1), c = Math.max(0, x - r), d = Math.min(w, x + r + 1), m = (sum[b * (w + 1) + d] - sum[a * (w + 1) + d] - sum[b * (w + 1) + c] + sum[a * (w + 1) + c]) / ((b - a) * (d - c));
    const v = g[y * w + x]; on[y * w + x] = v < m * .82 && v < 200 ? 1 : 0; even[y * w + x] = Math.min(255, v * 250 / Math.max(m, 60));
  }
  return { on, even };
}
/** زاوية ميل الورقة: الميل الذي تكون فيه الأسطر أوضح ما يمكن */
function tilt(on, w, h) {
  const pts = []; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 3) if (on[y * w + x]) pts.push(x, y);
  let best = 0, top = -1;
  for (const [from, to, step] of [[-8, 8, .5], [-.4, .4, .1]]) { const mid = best; for (let a = from; a <= to + 1e-9; a += step) { const t = Math.tan((mid + a) * Math.PI / 180), bins = new Float64Array(h * 2 + 2); for (let i = 0; i < pts.length; i += 2) bins[Math.round(pts[i + 1] - pts[i] * t + h / 2) + 0] += 1; let s = 0; for (const b of bins) s += b * b; if (s > top * 1.002) { top = s; best = mid + a; } } }
  return best;
}
const tidy = s => s.replace(/[\u200e\u200f|_~]/g, ' ').replace(/(^|\s)ا ل(?=\p{L})/gu, '$1ال').replace(/\s+/g, ' ').trim();
/** تُمحى خطوط الجدول، ثم تُقص كل خلية وتُقرأ وحدها: أدق كثيرًا من قراءة الصفحة كاملة */
async function see(src, say) {
  let cv = src;
  const max = Math.max(src.width, src.height), k = max > 3000 ? 3000 / max : max < 1600 ? Math.min(3, 2000 / max) : 1;
  const draw = (from, scale, deg = 0) => { const c = canvas(from.width * scale, from.height * scale), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(c.width / 2, c.height / 2); x.rotate(-deg * Math.PI / 180); x.drawImage(from, -c.width / 2, -c.height / 2, c.width, c.height); return c; };
  say('تجهيز الصورة'); cv = draw(src, k);
  let { on, even } = ink(cv); const deg = tilt(on, cv.width, cv.height);
  if (Math.abs(deg) > .15) { cv = draw(cv, 1, deg); ({ on, even } = ink(cv)); }
  const { width: w, height: h } = cv, wipe = new Uint8Array(w * h), long = Math.round(Math.max(w, h) / 22);
  /* خط = امتداد طويل متصل، مع السماح بفجوة صغيرة وانحراف بسيط */
  const run = (n, m, at) => { for (let a = 0; a < n; a++) for (let b = 0, s = -1, gap = 0; b <= m; b++) { const v = b < m && (on[at(a, b)] || a && on[at(a - 1, b)] && b - s > 20 && s >= 0); if (v) { if (s < 0) s = b; gap = 0; } else if (s >= 0 && (++gap > 2 || b === m)) { if (b - gap - s > long) for (let i = s; i < b; i++) for (const o of [-1, 0, 1]) if (a + o >= 0 && a + o < n) wipe[at(a + o, i)] = 1; s = -1; gap = 0; } } };
  run(h, w, (y, x) => y * w + x); run(w, h, (x, y) => y * w + x);
  for (let i = 0; i < on.length; i++) if (wipe[i]) on[i] = 0;
  /* الأسطر من توزيع الحبر أفقيًا، ثم المقاطع داخل السطر من الفراغات */
  const rowInk = new Float64Array(h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rowInk[y] += on[y * w + x];
  const lines = []; for (let y = 0, s = -1; y <= h; y++) { const v = y < h && rowInk[y] > 2; if (v && s < 0) s = y; if (!v && s >= 0) { lines.push([s, y]); s = -1; } }
  const tall = lines.map(([a, b]) => b - a).filter(n => n > h / 250).sort((a, b) => a - b), mid = tall[tall.length >> 1] || 20, bands = [];
  for (const [a, b] of lines) { const l = bands.at(-1); if (l && a - l[1] < mid * .22 && (b - a < mid * .5 || l[1] - l[0] < mid * .5)) l[1] = b; else bands.push([a, b]); }
  const jobs = [];
  for (const [a, b] of bands) {
    if (b - a < mid * .4) continue;
    const col = new Uint8Array(w); let n = 0; for (let x = 0; x < w; x++) for (let y = a; y < b; y++) if (on[y * w + x]) { col[x] = 1; n++; break; }
    if (!n) continue;
    const hgt = Math.min(b - a, mid * 1.4); let s = -1, last = -1;
    for (let x = 0; x <= w; x++) if (x === w ? s >= 0 : col[x]) { if (s >= 0 && (x === w || x - last > hgt * .8)) { if (last - s > mid * .12) jobs.push([s, last + 1, a, b]); s = x; } if (s < 0) s = x; last = x; }
  }
  if (!jobs.length) bad('لم أجد كتابة في الصورة');
  if (jobs.length > 1500) bad('الصورة مزدحمة ولم تتضح الأسطر. صوّر الورقة من أعلى وبإضاءة جيدة');
  const T = await reader(), out = [], pad = 14, big = Math.max(1, Math.min(2.5, 44 / mid));
  const clean = canvas(w, h), cx = clean.getContext('2d'), im = cx.createImageData(w, h);
  for (let i = 0; i < on.length; i++) { const v = wipe[i] ? 255 : even[i]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  cx.putImageData(im, 0, 0);
  const cut = (x0, x1, y0, y1, k) => { const c = canvas((x1 - x0) * k + pad * 2, (y1 - y0) * k + pad * 2), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(clean, x0, y0, x1 - x0, y1 - y0, pad, pad, (x1 - x0) * k, (y1 - y0) * k); return c; };
  const ask = async (w, c, psm) => { if (w.psm !== psm) { await w.setParameters({ tessedit_pageseg_mode: psm }); w.psm = psm; } const { data } = await w.recognize(c, {}, { text: true }); return [tidy(data.text), data.confidence]; };
  for (const [i, [x0, x1, y0, y1]] of jobs.entries()) {
    if (i % 5 === 0) say(`قراءة الصورة: ${Math.round(i / jobs.length * 100)}%`);
    const c = cut(x0, x1, y0, y1, big), it = { x0, x1, y: (y0 + y1) / 2, h: y1 - y0 }; let [t, sure] = await ask(T.ar, c, '7');
    if (!/\p{L}{2}/u.test(t) || sure < 60) {
      /* نموذج العربية يُسقط بعض الأرقام، فتُقرأ بنموذج أدق لها. والأرقام الهندية (٤١٢) لها مطابقة خاصة */
      const [e, es] = await ask(T.en, c, '7'), hindi = hindiOf(on, w, [x0, x1, y0, y1]);
      if (/\d/.test(e) && es >= 60 && !/[A-Za-z]{2}/.test(e) || !t && es > 60) [t, sure] = [e, es];
      if (hindi) { it.hindi = hindi; it.latin = /^[\d\s\-/.+]+$/.test(e) ? es : 0; }
    }
    if ((!t || sure < 70) && !(it.hindi && it.hindi.gap < .16)) for (const [psm, k] of [['6', big * .8], ['13', big], ['6', big * 1.3]]) { const [t2, s2] = await ask(T.ar, cut(x0, x1, y0, y1, k), psm); if (s2 > sure || !t) { t = t2; sure = s2; } if (sure >= 80 && t) break; }
    out.push({ ...it, t, low: sure < 80 });
  }
  /* هل أرقام الورقة هندية؟ يُحكم على الورقة كلها لا على كل خلية، لأن «١» و«٥» تشبهان 1 و0 */
  const nums = out.filter(o => o.hindi && o.hindi.t.length > 1), votes = nums.filter(o => o.hindi.gap < .16 && o.latin < 85).length;
  if (nums.length && votes > nums.length * .5) for (const o of out) if (o.hindi && o.hindi.gap < .2) { o.t = o.hindi.t; o.low = true; }
  return out.filter(o => o.t).map(({ hindi, latin, ...o }) => o);
}
/* ---------- الأرقام الهندية ٠-٩: لا يعرفها أي من النموذجين، فتُطابق أشكالها مع خطوط الجهاز ---------- */
const GW = 14, GH = 20, shape = (at, w, h) => { const o = new Float32Array(GW * GH); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { let s = 0, n = 0; for (let b = Math.floor(y * h / GH); b < Math.max(Math.floor(y * h / GH) + 1, (y + 1) * h / GH); b++) for (let a = Math.floor(x * w / GW); a < Math.max(Math.floor(x * w / GW) + 1, (x + 1) * w / GW); a++) { s += at(a, b); n++; } o[y * GW + x] = s / n; } return o; };
let digitShapes = null;
function shapes() {
  if (digitShapes) return digitShapes;
  const c = canvas(120, 120), x = c.getContext('2d', { willReadFrequently: true }), seen = new Set(); digitShapes = [];
  for (const f of ['Arial', 'Times New Roman', 'Tahoma', 'Traditional Arabic', 'Simplified Arabic', 'Sakkal Majalla', 'Calibri', 'Segoe UI', 'Geeza Pro', 'Damascus', 'Al Nile', 'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', 'Plex', 'Reem Kufi', 'DejaVu Sans', 'FreeSerif', 'sans-serif', 'serif']) for (const bold of ['', 'bold ']) {
    const set = []; let tall = 0;
    for (let d = 0; d < 10; d++) {
      x.fillStyle = '#fff'; x.fillRect(0, 0, 120, 120); x.fillStyle = '#000'; x.font = `${bold}64px "${f}"`; if (/^(sans-)?serif$/.test(f)) x.font = `${bold}64px ${f}`; x.fillText(String.fromCharCode(0x660 + d), 30, 85);
      const p = x.getImageData(0, 0, 120, 120).data; let a = 120, b = 0, e = 120, g = 0; for (let j = 0; j < 120; j++) for (let i = 0; i < 120; i++) if (p[(j * 120 + i) * 4] < 128) { a = Math.min(a, i); b = Math.max(b, i); e = Math.min(e, j); g = Math.max(g, j); }
      if (b < a) break; const w = b - a + 1, h = g - e + 1; tall = Math.max(tall, h); set.push({ d, w, h, px: shape((i, j) => p[((e + j) * 120 + a + i) * 4] < 128 ? 1 : 0, w, h) });
    }
    const key = set.map(s => s.w + 'x' + s.h).join(); if (set.length === 10 && !seen.has(key)) { seen.add(key); digitShapes.push(...set.map(s => ({ ...s, rel: s.h / tall }))); }
  }
  return digitShapes;
}
/** يعيد {t, gap}: الأرقام، ومتوسط بعدها عن أقرب شكل معروف */
function hindiOf(on, W, [x0, x1, y0, y1]) {
  const w = x1 - x0, h = y1 - y0, id = new Int32Array(w * h), parts = [];
  for (let s = 0; s < w * h; s++) {
    if (id[s] || !on[(y0 + (s / w | 0)) * W + x0 + s % w]) continue;
    const n = parts.length + 1, b = { n, a: w, b: 0, c: h, d: 0, size: 0 }, st = [s]; id[s] = n;
    while (st.length) { const q = st.pop(), x = q % w, y = q / w | 0; b.size++; b.a = Math.min(b.a, x); b.b = Math.max(b.b, x); b.c = Math.min(b.c, y); b.d = Math.max(b.d, y); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const u = x + i, v = y + j; if (u >= 0 && v >= 0 && u < w && v < h && !id[v * w + u] && on[(y0 + v) * W + x0 + u]) { id[v * w + u] = n; st.push(v * w + u); } } }
    parts.push(b);
  }
  const top = Math.max(...parts.map(p => p.d - p.c + 1), 0), real = parts.filter(p => p.size > top * top * .012 && p.d - p.c + 1 > top * .12).sort((p, q) => p.a - q.a);
  if (!real.length || real.length > 14 || w > top * 14) return null;
  let t = '', sum = 0;
  for (const p of real) {
    const pw = p.b - p.a + 1, ph = p.d - p.c + 1, me = shape((i, j) => id[(p.c + j) * w + p.a + i] === p.n ? 1 : 0, pw, ph); let best = 9, d = 0;
    for (const s of shapes()) { let e = 0; for (let i = 0; i < me.length; i++) e += Math.abs(me[i] - s.px[i]); e = e / me.length + Math.abs(Math.log(pw / ph / (s.w / s.h))) * .12 + (real.length > 1 ? Math.abs(ph / top - s.rel) * .25 : 0); if (e < best) { best = e; d = s.d; } }
    t += d; sum += best;
  }
  return { t, gap: sum / real.length };
}
async function picture(bytes, type, ctx) {
  let bmp; try { bmp = await createImageBitmap(new Blob([bytes], { type }), { imageOrientation: 'from-image' }); } catch { bad(type === 'image/heic' ? 'هذا المتصفح لا يفتح صور HEIC. احفظ الصورة بصيغة JPG' : 'تعذر فتح الصورة'); }
  return ctx.grid(await see(bmp, t => ctx.say(t)));
}

/* ---------- المدخل ---------- */
export const ACCEPT = '.xlsx,.xlsm,.xltx,.xls,.ods,.csv,.tsv,.txt,.docx,.docm,.doc,.odt,.rtf,.pptx,.ppt,.odp,.pdf,.html,.htm,image/*';
const MAGIC = [['image/jpeg', [0xff, 0xd8, 0xff]], ['image/png', [0x89, 0x50, 0x4e, 0x47]], ['image/gif', [0x47, 0x49, 0x46, 0x38]], ['image/bmp', [0x42, 0x4d]], ['image/tiff', [0x49, 0x49, 0x2a, 0]], ['image/tiff', [0x4d, 0x4d, 0, 0x2a]]];
/** يعيد {grids, ocr}. ctx: say(رسالة، نسبة) وgrid من detect.js */
export async function read(name, bytes, ctx) {
  const b = bytes, starts = a => a.every((x, i) => b[i] === x), head = text(b.subarray(0, 2000), 'latin1'), one = rows => ({ grids: [{ rows }], ocr: false }), type = MAGIC.find(([, m]) => starts(m))?.[0] || (/^.{4}ftyp(heic|heix|mif1|msf1|avif)/s.test(head) ? 'image/' + (head.slice(8, 12) === 'avif' ? 'avif' : 'heic') : /^RIFF.{4}WEBP/s.test(head) ? 'image/webp' : '');
  const orPictures = async (rows, pics) => { if (rows.some(r => r.some(c => /\p{L}/u.test(c))) || !pics.length) return one(rows); const all = []; for (const p of pics) all.push(...await picture(p, '', ctx)); return { grids: [{ rows: all }], ocr: true }; };
  if (!b.length) bad('الملف فارغ');
  if (type) return { grids: [{ rows: await picture(b, type, ctx) }], ocr: true };
  if (head.slice(0, 1024).includes('%PDF-')) return pdf(b, ctx);
  if (starts([0x50, 0x4b])) {
    const z = await unzip(b), has = n => z.names.includes(n), rows = []; odf = false;
    if (has('xl/workbook.xml')) return { grids: await xlsx(z), ocr: false };
    if (has('word/document.xml')) { flow(await z.xml('word/document.xml'), rows); return orPictures(rows, await media(z, /^word\/media\/.+\.(png|jpe?g)$/i)); }
    if (z.names.some(n => n.startsWith('ppt/'))) { for (const n of byNumber(z, /^ppt\/slides\/slide(\d+)\.xml$/)) flow(await z.xml(n), rows); return orPictures(rows, await media(z, /^ppt\/media\/.+\.(png|jpe?g)$/i)); }
    if (has('content.xml')) {
      if (/manifest:encryption-data/.test(await z.xml('META-INF/manifest.xml') || '')) bad(LOCKED);
      odf = true; const x = await z.xml('content.xml'), sheets = /spreadsheet/.test(await z.xml('mimetype') || '') ? x.match(/<table:table [\s\S]*?<\/table:table>/g) || [] : null;
      if (!sheets) { flow(x.replace(/^[\s\S]*?<office:body>/, ''), rows); return one(rows); }
      return { grids: sheets.map(s => { const r = []; flow(s, r); return { name: plainOf(s.match(/table:name="([^"]*)"/)?.[1] || ''), rows: r }; }), ocr: false };
    }
    bad(/\.(numbers|pages|key)$/i.test(name) ? 'ملفات Numbers وPages: صدّرها أولًا إلى Excel أو PDF' : 'هذا ملف مضغوط. فك الضغط ثم اختر الملف الذي بداخله');
  }
  if (starts([0xd0, 0xcf, 0x11, 0xe0])) {
    const open = cfb(b), book = open('Workbook') || open('Book');
    if (open('EncryptedPackage')) bad(LOCKED);
    if (book) return { grids: xls(book), ocr: false };
    if (open('WordDocument')) return one(doc(open));
    const show = open('PowerPoint Document'); if (show) return one(ppt(show));
    bad('نوع الملف غير معروف. احفظه بصيغة Excel أو Word أو PDF');
  }
  if (head.startsWith('{\\rtf')) return one(rtf(text(b, 'latin1')));
  const s = decode(b), junk = (s.slice(0, 4000).match(/[\x00-\x08\x0e-\x1f\ufffd]/g) || []).length;
  if (junk > 20) bad('نوع الملف غير معروف. الملفات المناسبة: Excel أو Word أو PowerPoint أو PDF أو صورة أو نص');
  return one(/<(table|html|body|tr)\b/i.test(s) ? html(s) : plain(s));
}
