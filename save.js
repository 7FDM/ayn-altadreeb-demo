'use strict';
/* حفظ التقرير ملفًا: PDF وWord وExcel. تُبنى الملفات كلها في هذا الجهاز من ورقة الطباعة نفسها (.pr في print.js)، ولا يُرسل التقرير إلى أي جهة */
const Save = (() => {
  const utf = s => new TextEncoder().encode(s), join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
  const squeeze = async (bytes, kind) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream(kind))).arrayBuffer());
  const canSqueeze = 'CompressionStream' in window;
  const txt = el => (el?.innerText || el?.textContent || '').trim();
  const kids = (el, sel) => el ? [...el.children].filter(c => !sel || c.matches(sel)) : [];
  /* لون محسوب إلى [r, g, b, a] من 0 إلى 1 */
  const rgba = c => { const n = (c.match(/-?[\d.]+(e-?\d+)?/g) || []).map(Number); if (/^color\(srgb/.test(c)) return [n[0], n[1], n[2], n[3] ?? 1]; return n.length ? [n[0] / 255, n[1] / 255, n[2] / 255, n[3] ?? 1] : [0, 0, 0, 0]; };

  function picture(img) {
    const c = document.createElement('canvas'), k = Math.min(1, 420 / Math.max(img.naturalWidth, img.naturalHeight, 1));
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  /* ================= PDF: المتصفح يوزع الورقة كما في الطباعة، ثم يُرسم كل صندوق ونص في مكانه ================= */
  const MM = 72 / 25.4, PT = .75, SHEET = [210 * MM, 297 * MM], EDGE = 11 * MM, WIDTH = (SHEET[0] - 2 * EDGE) / PT, HEIGHT = (SHEET[1] - 2 * EDGE) / PT;

  let kit;
  const fontkit = () => kit ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'vendor/fontkit-1.1.1/fontkit.umd.min.js'; s.onload = () => ok(window.fontkit);
    s.onerror = () => { kit = null; s.remove(); no(new Error('حفظ PDF يحتاج إلى اتصال بالإنترنت أول مرة. احفظ Word أو Excel، أو استعمل «طباعة»')); };
    document.head.append(s);
  });
  const bytesOf = async url => { const r = await fetch(url); if (!r.ok) throw new Error('تعذر تحميل خط التقرير'); return new Uint8Array(await r.arrayBuffer()); };

  /* نسخة تحمل تنسيقها وبيانات فقراتها. خاصية style لا تنتقل وحدها تحت سياسة أمان الصفحة */
  function copy(el, doc = document) {
    const out = doc.importNode(el, true), from = [el, ...el.querySelectorAll('*')];
    [out, ...out.querySelectorAll('*')].forEach((e, i) => { const o = from[i]; if (o.style?.cssText) e.style.cssText = o.style.cssText; if (o.sheets) e.sheets = o.sheets; if (o.changed) e.changed = true; });
    return out;
  }
  /* نسخة من الورقة في إطار بعرض ورقة A4، وعليها تنسيق الطباعة. مخفي للحفظ، أو داخل desk للتعديل */
  async function stage(paper, desk) {
    const frame = document.createElement('iframe');
    if (desk) { frame.title = 'الورقة'; frame.style.width = WIDTH + 'px'; } else {
      frame.style.cssText = `position:fixed;top:0;left:-3000px;width:${WIDTH}px;height:${HEIGHT}px;border:0;visibility:hidden`;
      frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
    }
    (desk || document.body).append(frame);
    try {
      const doc = frame.contentDocument, root = doc.documentElement;
      root.dir = 'rtl'; root.lang = 'ar'; root.style.cssText = document.documentElement.style.cssText;
      if (document.documentElement.dataset.head) root.dataset.head = document.documentElement.dataset.head;
      const css = doc.createElement('link');
      css.rel = 'stylesheet'; css.href = document.querySelector('link[rel=stylesheet]').href;
      await new Promise((ok, no) => { css.onload = ok; css.onerror = () => no(new Error('تعذر تجهيز الورقة. حدّث الصفحة')); doc.head.append(css); });
      for (const r of css.sheet.cssRules) if (r.media) { if (/print/.test(r.media.mediaText)) r.media.mediaText = 'all'; else if (/screen/.test(r.media.mediaText)) r.media.mediaText = 'not all'; }
      /* الدائرة المرقمة قبل العنوان تصير عنصرًا يمكن قياسه */
      const rule = r => css.sheet.insertRule(r, css.sheet.cssRules.length);
      rule('.page .rights { position: static !important; }'); rule('.page::after { content: none !important; }');
      if (!desk) rule('.pr-p h2::before { content: none !important; }');
      rule('.pr-p h2 > i { background: var(--petrol); color: #fff; width: 1.5rem; height: 1.5rem; border-radius: 50%; display: grid; place-items: center; font: 600 .9rem Plex; }');
      const own = copy(paper, doc);
      if (!desk) own.querySelectorAll('.pr-p h2').forEach((t, i) => { const n = doc.createElement('i'); n.textContent = arabic(i + 1); t.prepend(n); });
      const page = doc.createElement('div'), main = doc.createElement('main'), foot = doc.createElement('footer');
      page.className = 'page'; page.style.cssText = 'padding:0;margin:0;display:flex;flex-direction:column'; foot.className = 'rights'; foot.textContent = App.brand.rights; main.append(own); page.append(main, foot); doc.body.append(page);
      await Promise.all([...doc.images].map(i => i.decode().catch(() => {})));
      page.getBoundingClientRect();
      await Promise.all(['400 16px Plex', '600 16px Plex', '600 16px "Reem Kufi"'].map(f => doc.fonts.load(f, 'نص')));
      await doc.fonts.ready;
      /* عدد الصفحات، ومعه طول الإطار حتى تبقى الحقوق في أسفل آخر صفحة */
      const count = () => { page.style.minHeight = '0'; const n = cuts(main, room(foot)).length; page.style.minHeight = n * HEIGHT + 'px'; frame.style.height = Math.max(n * HEIGHT, page.scrollHeight) + 'px'; return n; };
      return { frame, page, main, foot, count };
    } catch (e) { frame.remove(); throw e; }
  }

  /* بدايات الصفحات: لا يُقطع عنصر في منتصفه إلا إذا كان أطول من صفحة كاملة، فيُقطع بين صفوفه */
  const room = foot => HEIGHT - foot.getBoundingClientRect().height - 6;
  function cuts(page, high) {
    const starts = [0], end = () => starts.at(-1) + high;
    const visit = el => {
      const b = el.getBoundingClientRect();
      if (!b.height || b.bottom <= end() + .5) return;
      const inner = [...el.children].filter(c => c.getBoundingClientRect().height), solid = getComputedStyle(el).breakInside === 'avoid' || el.matches('tr, p, .pr-h, .pr-c');
      if (b.top > starts.at(-1) + 1 && (solid && b.height <= high || !inner.length)) starts.push(b.top);
      while (!inner.length && b.bottom > end() + .5) starts.push(end());
      if (b.bottom > end() + .5) inner.forEach(visit);
    };
    visit(page);
    return starts;
  }

  /* الكلمة مقسمة إلى أجزاء متجانسة الاتجاه: حروف عربية، أو أرقام ولاتيني، أو رمز واحد */
  const PIECE = /[\u0600-\u065f\u066e-\u06ef\u06fa-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]+|[0-9A-Za-z\u00c0-\u024f]+(?:[.:/-][0-9A-Za-z]+)*|[\u0660-\u0669\u06f0-\u06f9]+|\S/gu;
  const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«', '<': '>', '>': '<' };
  const hex = n => n.toString(16).padStart(4, '0'), utf16 = s => [...Array(s.length).keys()].map(i => hex(s.charCodeAt(i))).join('');
  const num = n => +n.toFixed(3) + '';

  async function pdf(paper, title) {
    const [kitted, plain, bold, head] = await Promise.all([fontkit(), bytesOf('fonts/Plex-400.ttf'), bytesOf('fonts/Plex-600.ttf'), bytesOf('fonts/ReemKufi.ttf')]);
    const make = (data, id, outline) => ({ id, data, font: kitted.create(data), used: new Map(), outline });
    const F = { plain: make(plain, 'F1'), bold: make(bold, 'F2'), head: make(head, 'F3', true) };
    if (F.head.font.variationAxes?.wght) F.head.font = F.head.font.getVariation({ wght: 600 });
    const { frame, page, main, foot } = await stage(paper);
    try {
      const high = room(foot), starts = cuts(main, high), images = [], sheets = [];
      const fontOf = s => /^"?Reem/.test(s.fontFamily) ? F.head : +s.fontWeight >= 550 ? F.bold : F.plain;
      const shot = canvas => { images.push(canvas); return 'I' + images.length; };
      const seen = new Map();
      for (const [no, start] of starts.entries()) {
        let from = start, to = starts[no + 1] ?? from + high;
        const out = [], X = x => num(EDGE + x * PT), Y = y => num(SHEET[1] - EDGE - (y - from) * PT), L = n => num(n * PT);
        const fill = c => `${num(c[0])} ${num(c[1])} ${num(c[2])} rg`;
        const shape = (b, r) => {
          const [x0, y0, x1, y1] = [b.left, b.top, b.right, b.bottom], m = Math.min(b.width, b.height) / 2, [a, c, d, e] = r.map(v => Math.min(v, m)), k = .4477;
          if (!a && !c && !d && !e) return `${X(x0)} ${Y(y1)} ${L(b.width)} ${L(b.height)} re`;
          const curve = (...p) => p.map((v, i) => i % 2 ? Y(v) : X(v)).join(' ') + ' c';
          return [`${X(x0 + a)} ${Y(y0)} m`, `${X(x1 - c)} ${Y(y0)} l`, curve(x1 - c * k, y0, x1, y0 + c * k, x1, y0 + c), `${X(x1)} ${Y(y1 - d)} l`, curve(x1, y1 - d * k, x1 - d * k, y1, x1 - d, y1), `${X(x0 + e)} ${Y(y1)} l`, curve(x0 + e * k, y1, x0, y1 - e * k, x0, y1 - e), `${X(x0)} ${Y(y0 + a)} l`, curve(x0, y0 + a * k, x0 + a * k, y0, x0 + a, y0), 'h'].join('\n');
        };
        const box = (b, s) => {
          const r = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(k => { const v = s[`border${k}Radius`]; return v.endsWith('%') ? parseFloat(v) / 100 * b.width : parseFloat(v) || 0; }), bg = rgba(s.backgroundColor);
          if (bg[3] > 0) out.push(fill(bg), shape(b, r), 'f');
          const side = ['Top', 'Right', 'Bottom', 'Left'].map(k => ({ w: s[`border${k}Style`] === 'none' ? 0 : parseFloat(s[`border${k}Width`]), c: s[`border${k}Color`], dash: s[`border${k}Style`] === 'dashed' }));
          if (side.every(x => !x.w)) return r;
          const cell = s.display === 'table-cell' && s.borderCollapse === 'collapse', thin = side.find(x => x.w === Math.min(...side.map(y => y.w))), bold = side.map(x => x.w !== thin.w || x.c !== thin.c);
          if (!cell && thin.w && r.some(Boolean)) {
            /* الإطار الرفيع يدور مع الزوايا، ثم يُرسم فوقه الجانب الأعرض وحده */
            const h = thin.w / 2, c = rgba(thin.c);
            out.push(`${num(c[0])} ${num(c[1])} ${num(c[2])} RG ${L(thin.w)} w`, shape(new DOMRect(b.left + h, b.top + h, b.width - 2 * h, b.height - 2 * h), r.map(v => Math.max(0, v - h))), 'S');
            if (!bold.some(Boolean)) return r;
            side.forEach((x, i) => { if (!bold[i]) x.w = 0; });
          }
          out.push('q'); if (r.some(Boolean)) out.push(shape(b, r), 'W n');
          side.forEach(({ w, c, dash }, i) => {
            if (!w) return;
            const o = cell ? w / 2 : 0, [x, y, wd, ht] = [[b.left - o, b.top - o, b.width + 2 * o, w], [b.right - w + o, b.top - o, w, b.height + 2 * o], [b.left - o, b.bottom - w + o, b.width + 2 * o, w], [b.left - o, b.top - o, w, b.height + 2 * o]][i], k = rgba(c);
            if (dash) out.push(`${num(k[0])} ${num(k[1])} ${num(k[2])} RG ${L(w)} w [2 2] 0 d ${X(x)} ${Y(y + w / 2)} m ${X(x + wd)} ${Y(y + w / 2)} l S`);
            else out.push(fill(k), `${X(x)} ${Y(y + ht)} ${L(wd)} ${L(ht)} re f`);
          });
          out.push('Q');
          return r;
        };
        const write = (text, b, s) => {
          const f = fontOf(s), size = parseFloat(s.fontSize), color = rgba(s.color), drawn = MIRROR[text] || text;
          const wide = f => [...drawn].every(c => f.font.hasGlyphForCodePoint(c.codePointAt(0))), use = wide(f) ? f : f === F.head && wide(F.bold) ? F.bold : null;
          if (!use) {
            /* رمز ليس في خطوط الموقع: يُرسم صورة كما يعرضه المتصفح */
            const c = document.createElement('canvas'), g = c.getContext('2d'), z = 4;
            c.width = Math.ceil(b.width * z) || 1; c.height = Math.ceil(b.height * z) || 1;
            g.scale(z, z); g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; g.fillStyle = s.color; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, 0, b.height / 2);
            out.push(`q ${L(b.width)} 0 0 ${L(b.height)} ${X(b.left)} ${Y(b.bottom)} cm /${shot(c)} Do Q`);
            return;
          }
          const run = /^[٠-٩۰-۹]/.test(drawn) ? use.font.layout(drawn, undefined, 'latn', undefined, 'ltr') : use.font.layout(drawn), u = use.font.unitsPerEm, asc = use.font.ascent, desc = Math.abs(use.font.descent), base = b.top + b.height * asc / (asc + desc), adv = run.positions.reduce((n, p) => n + p.xAdvance, 0) / u * size, fit = adv && b.width ? b.width / adv : 1, k = fit > .85 && fit < 1.18 ? fit : 1;
          let x = b.left;
          out.push(fill(color));
          if (!use.outline) out.push('BT', `/${use.id} ${L(size)} Tf`);
          run.glyphs.forEach((g, i) => {
            const p = run.positions[i], gx = x + p.xOffset / u * size * k, gy = base - p.yOffset / u * size;
            if (use.outline) {
              const z = size / u, at = (px, py) => `${X(gx + px * z * k)} ${Y(gy - py * z)}`; let cx = 0, cy = 0;
              const path = g.path.commands.map(({ command: c, args: a }) => {
                if (c === 'moveTo') { [cx, cy] = a; return at(...a) + ' m'; }
                if (c === 'lineTo') { [cx, cy] = a; return at(...a) + ' l'; }
                if (c === 'quadraticCurveTo') { const o = `${at(cx + 2 / 3 * (a[0] - cx), cy + 2 / 3 * (a[1] - cy))} ${at(a[2] + 2 / 3 * (a[0] - a[2]), a[3] + 2 / 3 * (a[1] - a[3]))} ${at(a[2], a[3])} c`; [cx, cy] = a.slice(2); return o; }
                if (c === 'bezierCurveTo') { [cx, cy] = a.slice(4); return `${at(a[0], a[1])} ${at(a[2], a[3])} ${at(a[4], a[5])} c`; }
                return 'h';
              });
              if (path.length) out.push(...path, 'f');
            } else {
              if (!use.used.has(g.id)) use.used.set(g.id, { w: Math.round(g.advanceWidth / u * 1000), u: String.fromCodePoint(...(g.codePoints.length ? g.codePoints : [32])) });
              out.push(`${num(k)} 0 0 1 ${X(gx)} ${Y(gy)} Tm <${hex(g.id)}> Tj`);
            }
            x += p.xAdvance / u * size * k;
          });
          if (!use.outline) out.push('ET');
        };
        const range = page.ownerDocument.createRange();
        const paint = el => {
          const b = el.getBoundingClientRect(), s = page.ownerDocument.defaultView.getComputedStyle(el);
          if (s.display === 'none' || b.top >= to - .5 && b.height || b.bottom <= from + .5) return;
          const r = box(b, s), clip = s.overflow !== 'visible' && r.some(Boolean);
          if (clip) out.push('q', shape(b, r), 'W n');
          if (el.tagName === 'IMG') {
            if (el.naturalWidth) {
              if (!seen.has(el.src)) seen.set(el.src, [shot(picture(el)), el.naturalWidth / el.naturalHeight]);
              const [id, ratio] = seen.get(el.src), pad = parseFloat(s.paddingTop) || 0, w = b.width - 2 * pad, ht = b.height - 2 * pad, iw = Math.min(w, ht * ratio), ih = iw / ratio;
              out.push(`q ${L(iw)} 0 0 ${L(ih)} ${X(b.left + (b.width - iw) / 2)} ${Y(b.top + (b.height + ih) / 2)} cm /${id} Do Q`);
            }
          } else for (const n of el.childNodes) {
            if (n.nodeType === 1) paint(n);
            else if (n.nodeType === 3) for (const m of n.data.matchAll(PIECE)) {
              range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
              const rects = [...range.getClientRects()].filter(q => q.width);
              if (rects.length === 1) { if (rects[0].top >= from - 1 && rects[0].top < to - 1) write(m[0], rects[0], s); } else {
                /* كلمة أطول من السطر انكسرت في وسطها: تُجمع حروف كل سطر */
                let line = null;
                const flush = () => { if (line && line.b.top >= from - 1 && line.b.top < to - 1) write(line.t, line.b, s); };
                for (let i = 0; i < m[0].length; i++) {
                  range.setStart(n, m.index + i); range.setEnd(n, m.index + i + 1);
                  const q = range.getBoundingClientRect();
                  if (line && Math.abs(q.top - line.b.top) < 2) { line.t += m[0][i]; const l = Math.min(q.left, line.b.left), e = Math.max(q.right, line.b.right); line.b = new DOMRect(l, line.b.top, e - l, line.b.height); } else { flush(); line = { t: m[0][i], b: q }; }
                }
                flush();
              }
            }
          }
          if (clip) out.push('Q');
        };
        paint(main);
        /* الحقوق في أسفل كل صفحة */
        to = foot.getBoundingClientRect().bottom; from = to - HEIGHT; paint(foot);
        sheets.push(out.join('\n'));
      }
      return await assemble(sheets, [F.plain, F.bold].filter(f => f.used.size), images, title);
    } finally { frame.remove(); }
  }

  /* ملف PDF: كائنات مرقمة ثم جدول مواضعها */
  async function assemble(sheets, fonts, images, title) {
    const objects = [], add = x => objects.push(x), later = () => add(null);
    const stream = async (dict, bytes) => { const z = canSqueeze ? await squeeze(bytes, 'deflate') : bytes; return join([utf(`<<${dict}${canSqueeze ? '/Filter/FlateDecode' : ''}/Length ${z.length}>>\nstream\n`), z, utf('\nendstream')]); };
    const catalog = later(), tree = later(), info = add(`<</Title <feff${utf16(title)}>/Creator <feff${utf16(App.brand.name)}>>>`);
    const fontIds = [];
    for (const { id, font, data, used } of fonts) {
      const name = `AAAAAA+${font.postscriptName}`, k = 1000 / font.unitsPerEm, bb = font.bbox, ids = [...used].sort((a, b) => a[0] - b[0]);
      const file = add(await stream(`/Length1 ${data.length}`, data));
      const desc = add(`<</Type/FontDescriptor/FontName/${name}/Flags 4/FontBBox[${[bb.minX, bb.minY, bb.maxX, bb.maxY].map(v => Math.round(v * k)).join(' ')}]/ItalicAngle 0/Ascent ${Math.round(font.ascent * k)}/Descent ${Math.round(font.descent * k)}/CapHeight ${Math.round((font.capHeight || font.ascent) * k)}/StemV 80/FontFile2 ${file} 0 R>>`);
      const child = add(`<</Type/Font/Subtype/CIDFontType2/BaseFont/${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${desc} 0 R/CIDToGIDMap/Identity/W[${ids.map(([g, v]) => `${g}[${v.w}]`).join('')}]>>`);
      const maps = []; for (let i = 0; i < ids.length; i += 100) { const part = ids.slice(i, i + 100); maps.push(`${part.length} beginbfchar\n${part.map(([g, v]) => `<${hex(g)}> <${utf16(v.u)}>`).join('\n')}\nendbfchar`); }
      const uni = add(await stream('', utf(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo <</Registry(Adobe)/Ordering(UCS)/Supplement 0>> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${maps.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`)));
      fontIds.push(`/${id} ${add(`<</Type/Font/Subtype/Type0/BaseFont/${name}/Encoding/Identity-H/DescendantFonts[${child} 0 R]/ToUnicode ${uni} 0 R>>`)} 0 R`);
    }
    const imageIds = [];
    for (const [i, c] of images.entries()) {
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, rgb = new Uint8Array(c.width * c.height * 3), alpha = new Uint8Array(c.width * c.height);
      for (let j = 0; j < alpha.length; j++) { rgb.set(px.subarray(j * 4, j * 4 + 3), j * 3); alpha[j] = px[j * 4 + 3]; }
      const dict = `/Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/BitsPerComponent 8`, mask = add(await stream(dict + '/ColorSpace/DeviceGray', alpha));
      imageIds.push(`/I${i + 1} ${add(await stream(`${dict}/ColorSpace/DeviceRGB/SMask ${mask} 0 R`, rgb))} 0 R`);
    }
    const shared = add(`<</Font<<${fontIds.join('')}>>/XObject<<${imageIds.join('')}>>>>`), pages = [];
    for (const s of sheets) { const body = add(await stream('', utf(s))); pages.push(add(`<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${num(SHEET[0])} ${num(SHEET[1])}]/Resources ${shared} 0 R/Contents ${body} 0 R>>`)); }
    objects[catalog - 1] = `<</Type/Catalog/Pages ${tree} 0 R/Lang(ar)/ViewerPreferences<</Direction/R2L/DisplayDocTitle true>>>>`;
    objects[tree - 1] = `<</Type/Pages/Kids[${pages.map(p => p + ' 0 R').join(' ')}]/Count ${pages.length}>>`;
    const out = [utf('%PDF-1.7\n%\u00e2\u00e3\n')], where = []; let at = out[0].length;
    objects.forEach((o, i) => { const b = join([utf(`${i + 1} 0 obj\n`), typeof o === 'string' ? utf(o) : o, utf('\nendobj\n')]); where.push(at); at += b.length; out.push(b); });
    out.push(utf(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${where.map(w => String(w).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objects.length + 1}/Root ${catalog} 0 R/Info ${info} 0 R>>\nstartxref\n${at}\n%%EOF`));
    return join(out);
  }

  /* ================= حاوية Office: ملف مضغوط ================= */
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
  async function zip(files) {
    const body = [], index = []; let at = 0;
    for (const [name, data] of Object.entries(files)) {
      const raw = typeof data === 'string' ? utf(data) : data, z = canSqueeze ? await squeeze(raw, 'deflate-raw') : raw, n = utf(name);
      let crc = ~0; for (const b of raw) crc = CRC[(crc ^ b) & 255] ^ crc >>> 8;
      const h = new DataView(new ArrayBuffer(26));
      [[0, 20], [2, 0x800], [4, canSqueeze ? 8 : 0], [6, 0], [8, 0x5c21]].forEach(([o, v]) => h.setUint16(o, v, true));   // تاريخ ثابت
      h.setUint32(10, ~crc >>> 0, true); h.setUint32(14, z.length, true); h.setUint32(18, raw.length, true); h.setUint16(22, n.length, true);
      const head = new Uint8Array(h.buffer), tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, at, true);
      body.push(Uint8Array.of(0x50, 0x4b, 3, 4), head, n, z); index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), head, new Uint8Array(tail.buffer), n);
      at += 30 + n.length + z.length;
    }
    const dir = join(index), e = new DataView(new ArrayBuffer(22)), count = Object.keys(files).length;
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, count, true); e.setUint16(10, count, true); e.setUint32(12, dir.length, true); e.setUint32(16, at, true);
    return join([...body, dir, new Uint8Array(e.buffer)]);
  }
  const X = s => String(s).replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
  const rels = list => `${XML}<Relationships xmlns="${PKG}/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
  const types = list => `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${list.map(([p, t]) => `<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`;
  const hexOf = c => c.replace('#', '').toUpperCase(), mix = (c, part) => [0, 2, 4].map(i => Math.round(parseInt(hexOf(c).slice(i, i + 2), 16) * part + 255 * (1 - part)).toString(16).padStart(2, '0')).join('').toUpperCase();
  const colors = () => { const { primary: p, accent: a } = App.brand; return { petrol: hexOf(p), brass: hexOf(a), line: mix(p, .2), page: mix(p, .07), brassSoft: mix(a, .14), good: ['DDF2DF', '0A5C17'], ok: ['EEF6E4', '15191B'], warn: ['FBEDC9', '6B4600'], bad: ['FBDEDD', '9C2021'] }; };
  const TONES = { 't-green': 'good', 't-gray': 'ok', 't-yellow': 'warn', 't-red': 'bad', ok: 'good', warn: 'warn', bad: 'bad' };
  const toneOf = el => TONES[[...el.classList].find(c => TONES[c])];

  /* ================= Word: أجزاء الورقة نفسها جداول ونصوص قابلة للتعديل ================= */
  async function docx(paper, title) {
    const C = colors(), FULL = 10658;       // عرض الورقة بعد الهوامش
    const run = (t, o = {}) => t === '' || t == null ? '' : `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b ? '<w:b/><w:bCs/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}<w:sz w:val="${o.size || 19}"/><w:szCs w:val="${o.size || 19}"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}<w:rtl/></w:rPr>${String(t).split('\n').map(l => `<w:t xml:space="preserve">${X(l)}</w:t>`).join('<w:br/>')}</w:r>`;
    const para = (runs, o = {}) => `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.keep ? '<w:keepNext/>' : ''}${o.line ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="${o.line}"/></w:pBdr>` : ''}<w:bidi/><w:spacing w:before="${o.before || 0}" w:after="${o.after || 0}"/>${o.center ? '<w:jc w:val="center"/>' : ''}</w:pPr>${[runs].flat().join('')}</w:p>`;
    const cell = (body, w, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${Math.round(w)}" w:type="dxa"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${[body].flat().join('') || para('')}</w:tc>`;
    /* cols: عرض كل عمود. rows: صفوف من الخلايا */
    const table = (cols, rows, o = {}) => { const edge = o.bare ? 'nil' : 'single', b = k => `<w:${k} w:val="${edge}" w:sz="4" w:space="0" w:color="${o.edge || C.line}"/>`;
      return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${Math.round(cols.reduce((a, c) => a + c, 0))}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cols.map(c => `<w:gridCol w:w="${Math.round(c)}"/>`).join('')}</w:tblGrid>${rows.map((r, i) => `<w:tr><w:trPr><w:cantSplit/>${o.head && !i ? '<w:tblHeader/>' : ''}</w:trPr>${r.join('')}</w:tr>`).join('')}</w:tbl>`; };
    const even = n => Array(n).fill(FULL / n), gap = para('', { after: 60 }), small = o => ({ size: 17, ...o });
    const pills = el => para([...el.children].flatMap((p, i) => { const t = C[toneOf(p)] || (p.matches('.hl') ? [mix(App.brand.accent, .25), '15191B'] : null), note = p.matches('.nq'); return [i ? run(note ? '\n' : '  ', small()) : '', run(note ? txt(p) : ` ${txt(p)} `, small(note ? {} : { fill: t?.[0] || C.page, color: t?.[1] }))]; }));
    /* شبكة بطاقات: n في كل صف */
    const grid = (list, n, draw, fill) => { const rows = []; for (let i = 0; i < list.length; i += n) rows.push(Array.from({ length: n }, (_, j) => list[i + j] ? cell(draw(list[i + j]), FULL / n, { fill }) : cell('', FULL / n))); return table(even(n), rows); };
    const inside = {
      'pr-f': el => el.matches('.day') ? (w => table(w, kids(el).map((r, i) => i ? [cell(para(run(txt(r.children[0]), small({ b: 1, color: C.petrol })), { center: 1 }), w[0], { fill: C.brassSoft }), cell(para(run(txt(r.children[1]), { b: 1, color: 'FFFFFF' })), w[1], { fill: C.petrol }), cell(pills(r.children[2]), w[2])] : [...r.children].map((c, j) => cell(para(run(txt(c), small({ b: 1, color: C.petrol })), { center: 1 }), w[j], { fill: C.page }))), { head: 1 }))([1050, 2500, FULL - 3550]) : table([1900, FULL - 1900], kids(el).map(r => { const [when, what] = r.children, [a, b, c] = kids(when).map(txt); return [cell([a, c].some(Boolean) ? [para([run(b, { b: 1, color: 'FFFFFF' })], { center: 1 }), para(run([a, c].filter(Boolean).join('، '), small({ color: 'FFFFFF' })), { center: 1 })] : para(run(b, { b: 1, color: 'FFFFFF' }), { center: 1 }), 1900, { fill: C.petrol }), cell(pills(what), FULL - 1900)]; })),
      'TABLE': el => { const rows = [...el.rows], n = rows[0].cells.length, long = i => Math.min(34, Math.max(...rows.map(r => txt(r.cells[i]).length), 9)), sum = Array.from({ length: n }, (_, i) => long(i)).reduce((a, b) => a + b, 0), cols = Array.from({ length: n }, (_, i) => FULL * long(i) / sum);
        return table(cols, rows.map(r => [...r.cells].map((c, i) => { const t = C[toneOf(c)], th = c.tagName === 'TH'; return cell(para(run(txt(c), small({ b: th || c.matches('.nm, .v'), color: th ? 'FFFFFF' : t?.[1] })), { center: 1 }), cols[i], { fill: th ? C.petrol : t?.[0] }); })), { head: 1 }); },
      'pr-g': el => { const list = kids(el), w = FULL / list.length; return table(even(list.length), [list.map(d => cell(para(run(txt(d.querySelector('small')), small({ color: 'FFFFFF', b: 1 })), { center: 1 }), w, { fill: C.petrol })), list.map(d => cell(para(run(txt(d.querySelector('b')), { b: 1, size: 24 }), { center: 1 }), w, { fill: d.matches('.cur') ? C.brassSoft : '' }))]); },
      'pr-co': el => grid(kids(el), Math.min(4, el.children.length), c => [para(run(txt(c.querySelector('h3')), { b: 1, color: C.petrol }), { center: 1 }), para([run(txt(kids(c, 'b')[0]), { b: 1, size: 28, color: C.petrol }), run('  ' + txt(kids(c, 'small')[0]), small())], { center: 1 }), ...[...c.querySelectorAll('dl > div')].map(d => para([run(txt(d.children[0]) + ': ', small()), run(txt(d.children[1]), small({ b: 1 }))]))]),
      'pr-2': el => grid(kids(el), el.children.length, p => [para(run(txt(p.querySelector('h3')), { b: 1, color: C.petrol }), { after: 40 }), ...[...p.querySelectorAll('.pr-b > div, li')].map(d => para([run(txt(d.firstElementChild) + ': ', small()), run(txt(d.lastElementChild), small({ b: 1 }))])), ...kids(p, 'p').map(x => para(run(txt(x), small())))]),
      'pr-l': el => grid(kids(el), Math.min(2, el.children.length), d => [para(run(txt(d.children[0]), small({ b: 1, color: el.matches('.plain') ? C.petrol : C.bad[1] }))), d.children[1] ? para(run(txt(d.children[1]), small())) : ''], el.matches('.plain') ? C.page : 'FDF0EF'),
      'pr-k': el => para(run(txt(el), { size: 16, color: '636B6E' }), { before: 40 }),
    };
    let part = 0;
    const logo = paper.querySelector('.pr-h img'), pic = logo?.naturalWidth ? picture(logo) : null, side = pic ? 900000 : 0, [iw, ih] = pic ? [side * Math.min(1, pic.width / pic.height), side * Math.min(1, pic.height / pic.width)].map(Math.round) : [];
    const image = pic ? para(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${iw}" cy="${ih}"/><wp:docPr id="1" name="الشعار"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${iw}" cy="${ih}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`, { center: 1 }) : '';
    const whole = {
      'pr-h': el => { const d = kids(el, 'div')[0], w = [1700, FULL - 3400, 1700]; return table(w, [[cell(image, w[0], { fill: 'FFFFFF' }), cell([para(run(txt(d.children[0]), { color: 'FFFFFF' }), { center: 1 }), para(run(txt(d.children[1]), { b: 1, size: 34, color: 'FFFFFF' }), { center: 1 }), para(run(txt(d.children[2]), { b: 1, color: C.brass }), { center: 1 })], w[1], { fill: C.petrol }), cell(para(run(txt(kids(el, 'i')[0]), { color: 'FFFFFF' }), { center: 1 }), w[2], { fill: C.petrol })]], { edge: C.petrol }) + gap; },
      'pr-c': el => { const n = el.children.length; return table(even(n), [kids(el).map(c => cell([para(run(txt(c.children[0]) || ' ', { b: 1, size: 32, color: C.petrol }), { center: 1 }), para(run(txt(c.children[1]), small()), { center: 1 }), c.children[2] ? para(run(txt(c.children[2]), { size: 15, color: '636B6E' }), { center: 1 }) : ''], FULL / n, { fill: c.matches('.hot') ? C.brassSoft : '' }))]) + gap; },
      'pr-p': el => para(run(`${arabic(++part)}. ${txt(el.querySelector('h2'))}`, { b: 1, size: 24, color: C.petrol }), { style: 'Heading1', keep: 1, line: C.brass, before: 120, after: 80 }) + kids(el).slice(1).map(c => inside[c.tagName === 'TABLE' ? 'TABLE' : c.classList[0]](c)).join('') + gap,
      'pr-n': el => table([FULL], [[cell(kids(el).map(p => { const b = p.querySelector('b'); return para([run(txt(b) + ' ', { b: 1 }), run(txt(p).slice(txt(b).length).trim())]); }), FULL, { fill: C.brassSoft })]], { edge: C.brass }) + gap,
      'pr-s': el => table(even(2), [kids(el).map(s => cell([para(run(txt(s.children[0]), { b: 1, color: C.petrol }), { center: 1, before: 120 }), para(run(txt(s.children[1]) || ' '), { center: 1 }), para(run('........................................'), { center: 1, before: 280 })], FULL / 2))], { bare: 1 }),
    };
    const body = kids(paper).map(el => whole[el.classList[0]](el)).join('') + para('');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', files = {
      '[Content_Types].xml': types([['/word/document.xml', 'wordprocessingml.document.main'], ['/word/styles.xml', 'wordprocessingml.styles'], ['/word/footer1.xml', 'wordprocessingml.footer']]),
      '_rels/.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
      'docProps/core.xml': core(title),
      'word/_rels/document.xml.rels': rels([['rId1', 'styles', 'styles.xml'], ['rId3', 'footer', 'footer1.xml'], ...(pic ? [['rId2', 'image', 'media/logo.png']] : [])]),
      'word/footer1.xml': `${XML}<w:ftr xmlns:w="${W}">${para(run(App.brand.rights, { size: 14, color: '636B6E' }), { center: 1 })}</w:ftr>`,
      'word/styles.xml': `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:lang w:val="ar-SA" w:bidi="ar-SA"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>`,
      'word/document.xml': `${XML}<w:document xmlns:w="${W}" xmlns:r="${REL}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="624" w:right="624" w:bottom="624" w:left="624" w:header="300" w:footer="300" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`,
    };
    if (pic) files['word/media/logo.png'] = new Uint8Array(await (await new Promise(ok => pic.toBlob(ok, 'image/png'))).arrayBuffer());
    return zip(files);
  }
  const core = title => `${XML}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${X(title)}</dc:title><dc:creator>${X(App.brand.name)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`;

  /* ================= Excel: صفحة لكل فقرة، والأرقام أرقام تُحسب وتُفرز ================= */
  async function xlsx(paper, title) {
    const C = colors(), head = paper.querySelector('.pr-h > div'), notes = [...paper.querySelectorAll('.pr-n p')].map(p => { const b = txt(p.querySelector('b')); return [b.replace(/:\s*$/, ''), western(txt(p).slice(b.length).trim())]; });
    const first = { name: 'الملخص', title: western(txt(head.children[1])), sub: western(`${txt(head.children[0])}، ${txt(head.children[2])}`), head: ['البند', 'القيمة', 'توضيح'], rows: [...kids(paper.querySelector('.pr-c')).map(c => [txt(c.children[1]), western(txt(c.children[0])), western(txt(c.children[2]))]), ...notes] };
    /* فقرة عُدلت على الورقة تُكتب كما صارت فيها، وما بعدها من جداول تفصيلية يبقى من السجلات */
    const w = el => western(txt(el)), shapes = {
      'pr-f': el => el.matches('.day') ? [['النوبة', 'المقرر', 'وقت التنفيذ', 'الحالة', 'مكونات النوبة', 'ملاحظات'], kids(el).slice(1).map(r => { const p = [...r.querySelectorAll('.pill')], state = w(p.find(x => x.dataset.state)); return [w(r.children[1]), w(r.children[0]).replace(/^(\d\d)(\d\d)$/, '$1:$2'), (state.match(/\((\d{4})\)/)?.[1] || '').replace(/^(\d\d)/, '$1:'), state.replace(/\s*\(\d{4}\)/, ''), p.filter(x => !x.dataset.state).map(w).join('، '), w(r.querySelector('.nq > span'))]; })] : [['اليوم', 'التاريخ', 'ما سُجل فيه'], kids(el).map(r => [w(r.querySelector('b')), w(r.querySelector('small:last-child')), kids(r.children[1]).map(w).join('\n')])],
      TABLE: el => [[...el.rows[0].cells].map(w), [...el.rows].slice(1).map(r => [...r.cells].map(c => ({ v: w(c), tone: toneOf(c) })))],
      'pr-g': el => [['بداية الأسبوع', 'المؤشر العام'], kids(el).map(d => [w(d.querySelector('small')), w(d.querySelector('b'))])],
      'pr-co': el => [['السرية', 'القوة', ...[...el.querySelectorAll(':scope > div:first-child dt')].map(w)], kids(el).map(c => [w(c.querySelector('h3')), w(kids(c, 'b')[0]), ...[...c.querySelectorAll('dd')].map(w)])],
      'pr-2': el => [['القسم', 'البند', 'العدد'], kids(el).flatMap(p => [...p.querySelectorAll('.pr-b > div, li')].map(d => [w(p.querySelector('h3')), w(d.firstElementChild), w(d.lastElementChild)]))],
      'pr-l': el => [['العنوان', 'التفاصيل'], kids(el).map(d => [w(d.children[0]), w(d.children[1])])],
    };
    const seen = p => { const el = p.children[1], [head, rows] = shapes[el.tagName === 'TABLE' ? 'TABLE' : el.classList[0]](el); return { name: w(p.querySelector('h2')), head, rows }; };
    const sheets = [first, ...[...paper.querySelectorAll('.pr-p')].flatMap(p => p.changed || !p.sheets ? [seen(p), ...(p.sheets || []).slice(1)] : p.sheets).filter(s => s.rows.length)];
    /* الأنماط: 0 عادي، 1 عنوان الأعمدة، 2 خلية، 3 عنوان الصفحة، 4 تحت العنوان، ثم ألوان التقدير */
    const tones = ['good', 'ok', 'warn', 'bad'], ref = (c, r) => { let s = ''; for (c++; c; c = (c - 1) / 26 | 0) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s + r; };
    const value = (v, c, r, style) => { const n = v && typeof v === 'object' ? v.v : v, st = v?.tone ? 5 + tones.indexOf(v.tone) : style, isNum = typeof n === 'number' || typeof n === 'string' && /^-?\d{1,9}(\.\d+)?$/.test(n) && !/^0\d/.test(n); return n == null || n === '' ? `<c r="${ref(c, r)}" s="${st}"/>` : isNum ? `<c r="${ref(c, r)}" s="${st}"><v>${+n}</v></c>` : `<c r="${ref(c, r)}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${X(n)}</t></is></c>`; };
    const sheet = s => {
      const rows = [], top = s.title ? 3 : 0, w = s.head.map((h, i) => Math.min(60, Math.max(10, ...[h, ...s.rows.map(r => (r[i] && typeof r[i] === 'object' ? r[i].v : r[i]) ?? '')].map(t => Math.max(...String(t).split('\n').map(l => l.length)) * 1.15 + 3))));
      if (s.title) rows.push(`<row r="1" ht="26" customHeight="1">${value(s.title, 0, 1, 3)}</row>`, `<row r="2">${value(s.sub, 0, 2, 4)}</row>`);
      rows.push(`<row r="${top + 1}">${s.head.map((h, i) => value(h, i, top + 1, 1)).join('')}</row>`, ...s.rows.map((r, j) => `<row r="${top + 2 + j}">${s.head.map((_, i) => value(r[i], i, top + 2 + j, 2)).join('')}</row>`));
      return `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="${top + 1}" topLeftCell="A${top + 2}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${num(x)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="${s.head.length > 5 ? 'landscape' : 'portrait'}" fitToHeight="0"/><headerFooter><oddFooter>&amp;C${X(App.brand.rights.replace(/&/g, '&&'))}</oddFooter></headerFooter></worksheet>`;
    };
    const font = (o = '') => `<font>${o}<name val="Arial"/></font>`, solid = c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/></patternFill></fill>`, xf = (f, l, b, al) => `<xf numFmtId="0" fontId="${f}" fillId="${l}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${al} vertical="center" readingOrder="2"/></xf>`, edge = ['left', 'right', 'top', 'bottom'].map(k => `<${k} style="thin"><color rgb="FF${C.line}"/></${k}>`).join('');
    const styles = `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="8">${font('<sz val="11"/>')}${font('<b/><sz val="11"/><color rgb="FFFFFFFF"/>')}${font(`<b/><sz val="16"/><color rgb="FF${C.petrol}"/>`)}${font('<sz val="10"/><color rgb="FF636B6E"/>')}${tones.map(t => font(`<b/><sz val="11"/><color rgb="FF${C[t][1]}"/>`)).join('')}</fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${solid(C.petrol)}${tones.map(t => solid(C[t][0])).join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${edge}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9">${xf(0, 0, 0, 'horizontal="right"')}${xf(1, 2, 1, 'horizontal="center" wrapText="1"')}${xf(0, 0, 1, 'horizontal="right" wrapText="1"')}${xf(2, 0, 0, 'horizontal="right"')}${xf(3, 0, 0, 'horizontal="right"')}${tones.map((_, i) => xf(4 + i, 3 + i, 1, 'horizontal="center" wrapText="1"')).join('')}</cellXfs></styleSheet>`;
    const taken = new Set(), names = sheets.map(s => { const base = s.name.replace(/[[\]:*?/\\']/g, ' ').trim().slice(0, 28) || 'ورقة'; let n = base, i = 2; while (taken.has(n)) n = `${base} ${i++}`; taken.add(n); return n; });
    return zip({
      '[Content_Types].xml': types([['/xl/workbook.xml', 'spreadsheetml.sheet.main'], ['/xl/styles.xml', 'spreadsheetml.styles'], ...sheets.map((_, i) => [`/xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'])]),
      '_rels/.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
      'docProps/core.xml': core(title),
      'xl/workbook.xml': `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': rels([...sheets.map((_, i) => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]), [`rId${sheets.length + 1}`, 'styles', 'styles.xml']]),
      'xl/styles.xml': styles,
      ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)])),
    });
  }

  const KINDS = { pdf: [pdf, 'application/pdf'], docx: [docx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], xlsx: [xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] };
  /** يبني ملفًا من الورقة المعروضة في الصفحة، باسم التقرير وتاريخه */
  async function build(kind, date) {
    const paper = document.querySelector('#main .pr'), [make, type] = KINDS[kind];
    if (!paper) throw new Error('افتح التقرير أولًا ثم احفظه');
    await Promise.all([...paper.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    const title = `${western(paper.querySelector('.pr-h h1').textContent)} ${date}`, bytes = await make(paper, title);
    return new File([bytes], `${title.replace(/[\\/:*?"<>|]/g, ' ')}.${kind}`, { type });
  }
  function download(file) {
    const a = document.createElement('a'), url = URL.createObjectURL(file);
    a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return { build, download, stage, copy };
})();
