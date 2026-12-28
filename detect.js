/* يفهم محتوى كشف الطلاب: أي عمود اسم، وأي رقم عسكري، وأي رقم شيء آخر. يعمل داخل المتصفح ولا يرسل شيئًا.
   القاعدة: لا يُعتمد رقم على أنه عسكري إلا بدليل (عنوان صريح، أو أرقام مسجلة من قبل، أو جواب المستخدم) */
const AR = '\u0621-\u064a\u066e-\u06d3', LETTER = new RegExp(`[${AR}A-Za-z]`), WORD = new RegExp(`[${AR}A-Za-z]{2,}`, 'g');

export function norm(s) {
  return String(s ?? '').normalize('NFKC').replace(/[\x00-\x08\x0e-\x1f\ufffd]/g, '').replace(/[\u0660-\u0669]/g, c => c.charCodeAt(0) - 0x660).replace(/[\u06f0-\u06f9]/g, c => c.charCodeAt(0) - 0x6f0)
    .replace(/ی/g, 'ي').replace(/ک/g, 'ك').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u0640\u064b-\u0652]/g, '').replace(/\s+/g, ' ').trim();
}
/** للمقارنة فقط: يوحّد أشكال الألف والتاء والياء */
export const fold = s => norm(s).toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ');
/** مفتاح الاسم: «عبد الله» و«عبدالله» واحد */
export const nameKey = s => fold(s).replace(/(^|\s)(عبد|ابو|بن|ال)\s+/g, '$1$2').replace(/[^\u0621-\u064aa-z ]/g, '').replace(/\s+/g, ' ').trim();

/* ---------- عناوين الأعمدة ---------- */
const HEADS = [
  ['serial', /^(م|ت|ر|#|no\.?|s\/?n|sn|serial( no\.?)?|م\.|(ال)?(ت?سلسل|مسلسل)|الرقم (ال)?(تسلسلي|مسلسل)|رقم (ال)?(تسلسلي|مسلسل|تسلسل)|العدد|عدد|(ال)?تعداد)$/],
  ['civil', /مدني|هويه|بطاقه|جواز|civil|passport|\bid card/], ['phone', /هاتف|جوال|موبايل|تلفون|تليفون|نقال|محمول|واتس|phone|mobile|\btel\b/],
  ['date', /تاريخ|ميلاد|birth|date/],
  ['number', /^(?!.*(رتب|وحد|جه|سجل)).*عسكر(ي|$)|military|service (no|num)|^ر\s?\.?\s?ع\.?$/],
  ['first', /^(الاسم الاول|first name)$/], ['middle', /^(اسم الاب|الاسم الثاني|الاب|second name|middle name|father name)$/], ['third', /^(اسم الجد|الاسم الثالث|الجد|third name)$/], ['last', /^((ال)?(اسم )?(العايله|عايله|لقب|القبيله|الاخير)|الاسم (الرابع|الاخير)|last name|family name|surname)$/],
  ['name', /^(?!.*(مدرب|دوره|مدرسه|ولي|قريب|مستخدم|منطقه|وحده|معلم|كليه|الام|user|file|مشرف|ضابط ا|قايد|سريه|فصيل)).*(^|[\s(])(ال)?(اسم|اسماء)([\s:)]|$)|(^|\s)(full )?name$|^(الطالب|الطلبه|الطلاب)$/],
  ['unit', /(سريه|سريا).*فصيل|فصيل.*سريه/], ['company', /سريه|company/], ['platoon', /^(?!.*(فصيله|دم)).*فصيل|platoon/],
  ['maybe', /^((ال)?رقم|رقم (الطالب|المنتسب|القيد)|الرقم (الوظيفي|الجامعي|الطلابي|التدريبي)|number|id|student (no|id|number)\.?)$/],
];
export function headRole(label) {
  const k = fold(label).replace(/[*:_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!k || k.length > 40) return '';
  const role = HEADS.find(([, re]) => re.test(k))?.[0] || '';
  if (role === 'company' || role === 'platoon') { const u = pullUnits(label); if (u.company || u.platoon) return ''; }      // «السرية الأولى» قيمة وليست عنوانًا
  return role;
}

/* ---------- قيم الأعمدة ---------- */
const ORD = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'], ORDM = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
const ORDRE = '(?:ال)?(?:اول[يى]?|ثاني[هة]?|ثالث[هة]?|رابع[هة]?|خامس[هة]?|سادس[هة]?|سابع[هة]?|ثامن[هة]?|تاسع[هة]?|عاشر[هة]?)(?: عشره?)?';
const KIND = { company: [/(?:ال)?سري[هة]/, 'السرية', ORD, 'س'], platoon: [/(?:ال)?فصيل(?!ه)/, 'الفصيل', ORDM, 'ف'] };
/** «١» و«س1» و«الاولى» تصبح «السرية الأولى». ما لا يُعرف يبقى كما كُتب */
export function unitName(kind, v, loose) {
  const [, word, ord, short] = KIND[kind], raw = norm(v), k = fold(raw).replace(new RegExp(`^(ال)?${kind === 'company' ? 'سريه' : 'فصيل'}\\s*|^${short}\\s*(?=\\d)`), '').replace(/^\((.*)\)$/, '$1').trim();
  if (/^\d{1,2}$/.test(k) && +k > 0) return `${word} ${ord[+k] || +k}`;
  const i = ord.findIndex(o => o && fold(o).replace(/^ال/, '') === k.replace(/^ال/, ''));
  if (i > 0) return `${word} ${ord[i]}`;
  const close = loose ? ord.filter(o => o && near(fold(o), k.replace(/^(?!ال)/, 'ال'))) : [];
  return close.length === 1 ? `${word} ${close[0]}` : raw;
}
/** يستخرج السرية والفصيل من سطر، ويعيد ما بقي منه */
function pullUnits(text) {
  const out = {};
  for (const [kind, [re]] of Object.entries(KIND)) {
    const rx = new RegExp(`${re.source}\\s*[:\\-]?\\s*\\(?\\s*(\\d{1,2}(?!\\d)|${ORDRE}(?![${AR}]))\\s*\\)?`), f = [...norm(text)].map(c => fold(c) || c).join(''), m = f.match(rx);
    if (m) { out[kind] = unitName(kind, m[1]); text = norm(text).slice(0, m.index) + ' ' + norm(text).slice(m.index + m[0].length); }
  }
  return { ...out, rest: norm(text) };
}
const FIRST = new Set('محمد احمد عبدالله عبدالرحمن عبدالعزيز خالد فهد سالم ناصر يوسف علي حسين حسن جاسم حمد بدر سعد سعود مشاري فيصل طلال نواف تركي مبارك عبداللطيف ابراهيم عمر عثمان صالح سليمان راشد مشعل بندر نايف ماجد وليد طارق زيد زياد حمود فواز ضاري عيسي موسي داود محمود مصطفي عبدالوهاب عبدالمحسن عبدالكريم عبدالهادي هادي غازي متعب مطلق محسن مساعد منصور ثامر عادل عمار انس براك جابر جراح دعيج رايد سلطان سلمان شاهين صباح عايض عويد غانم فلاح مرزوق مهدي نادر هشام ياسر يعقوب'.split(' '));
const FAMILY = new Set('العنزي المطيري الرشيدي العجمي الشمري الهاجري الكندري الدوسري الظفيري العازمي العتيبي الفضلي الحربي السبيعي القحطاني الخالدي الصليلي الشريكة العدواني المري الديحاني الصواغ الهولي الفيلكاوي البلوشي الانصاري الموسوي الحسيني القلاف الصفار الحداد النجار الخياط الشطي العلي الصباح الغانم المرزوق الخرافي البحر الشايع الروضان الرومي العوضي الكندي البناي السعيد السالم الفهد الناصر اليوسف الابراهيم العبدالله المحمد الحمد الصالح الراشد السهلي العصيمي الزعبي الهاشمي الجابر الحمدان العمر الفارس المنصور الشهري الغامدي الزهراني البغلي الاستاذ بوحمد اشكناني دشتي معرفي بهبهاني جمال كرم حيات الفدامه الجويهل الوعلان الميموني الهيفي البراك الطبطبايي المسلم الدويله العميري السعيدي الشلاحي المويزري الجدعي الصانع الحجرف'.split(' ').map(fold));
const known = w => FIRST.has(w) || FAMILY.has(w) || w === 'بن';
const near = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1); };
/** اسم قُرئ من صورة: يصل الحروف المتقطعة، ويصحح ما يفرق حرفًا واحدًا عن اسم معروف. كل تصحيح يُعلَّم ليراجعه المستخدم */
export function mendName(v) {
  const w = v.replace(/(^|\s)[1١اأ]\s?ل(?=[\u0621-\u064a]{2})/g, '$1ال').replace(/(^|\s)[^\s\u0621-\u064a]+(?=\s|$)/g, ' ').replace(/([\u0621-\u064a]{2,})ى(?=\s|$)/g, (m, a) => /^(مصطف|موس|عيس|يحي|مرتض|رض|هد|من|ليل|سلو)$/.test(a) ? m : a + 'ي').trim().split(/\s+/), out = []; let touched = false;
  for (let i = 0; i < w.length; i++) {
    let t = w[i];
    if (!known(fold(t))) {
      const n = [3, 2].find(n => i + n <= w.length && known(fold(w.slice(i, i + n).join(''))));
      if (n) { t = w.slice(i, i + n).join(''); i += n - 1; touched = true; }
      else if (fold(t).length > 2) { const f = fold(t), hits = [...FIRST, ...FAMILY].filter(k => k.length > 2 && (f[0] === 'ل' || k.startsWith('ال') === f.startsWith('ال')) && near(f, k)); touched = true; if (hits.length === 1) t = hits[0]; }
    }
    out.push(t);
  }
  return [out.join(' '), touched];
}
const RANK = /^(?:(?:ال)?(?:طالب ضابط|طالب|جندي اول|جندي|عريف|رقيب اول|رقيب|وكيل اول ضابط|وكيل ضابط|وكيل عريف|وكيل|ملازم اول|ملازم|نقيب|رايد|مقدم|عقيد|عميد|ضابط صف)|ط\.?ض)$/;
const STOP = /^(المجموع|الاجمالي|اجمالي|العدد|التوقيع|توقيع|ملاحظ|اعتماد|يعتمد|مدير|قايد|امر|الختم|التاريخ|صفحه|كشف|total|page)/;
const isName = v => { const f = fold(v), w = f.match(WORD) || []; return w.length >= 2 && w.length <= 9 && !/\d/.test(f) && !STOP.test(f) && !RANK.test(f) && !KIND.company[0].test(f) && !KIND.platoon[0].test(f); };
const nameScore = vals => { const n = vals.filter(isName); return vals.length ? n.length / vals.length * .7 + (n.length ? n.filter(v => FIRST.has(nameKey(v).split(' ')[0])).length / vals.length * .3 : 0) : 0; };
const digits = v => /^\d[\d\s\-/.]*$/.test(v) ? v.replace(/[\s\-/.]/g, '') : /^\+\d[\d\s-]+$/.test(v) ? v.replace(/\D/g, '') : '';
const civil = d => /^[123]\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{5}$/.test(d);
const phone = d => /^(00)?(965)?[24569]\d{7}$/.test(d) || /^(00)?(966|971|973|974|968)\d{8,9}$/.test(d) || /^05\d{8}$/.test(d);
const dateish = v => /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(v);

/** ما نوع أرقام هذا العمود؟ known: الأرقام العسكرية المسجلة في الموقع */
export function numberKind(vals, known = new Set()) {
  const v = vals.filter(Boolean), d = v.map(digits), n = d.filter(Boolean), share = f => n.filter(f).length / (n.length || 1);
  if (v.filter(dateish).length > v.length * .6) return ['date', 'تواريخ'];
  if (!v.length || n.length < v.length * .6) return ['', ''];
  if (n.length > 1 && share(x => known.has(x)) >= .3) return ['known', 'أرقام مسجلة عندك من قبل'];
  if (share(civil) > .6) return ['civil', 'أرقام مدنية'];
  if (share(phone) > .8) return ['phone', 'أرقام هواتف'];
  const x = n.map(Number), step = x.slice(1).filter((a, i) => a - x[i] === 1 || a === 1).length;
  if (x.length > 1 && x[0] <= 1 && step >= (x.length - 1) * .7 || x.length > 2 && Math.max(...x) <= n.length * 1.5 + 5 && step >= (x.length - 1) * .7) return ['serial', 'أرقام تسلسل'];
  if (v.some(a => /^\d+\.\d+$/.test(a)) || Math.max(...x) <= 250) return ['small', 'أرقام صغيرة مثل درجة أو عمر أو طول'];
  if (share(a => /^(19|20)\d\d$/.test(a)) > .8 && new Set(n).size < n.length * .7) return ['date', 'سنوات'];
  if (new Set(n).size < n.length * .9) return ['repeat', 'أرقام متكررة بين الطلاب'];
  return share(a => a.length >= 4 && a.length <= 11) > .8 ? ['maybe', 'أرقام مختلفة لكل طالب'] : ['other', 'أرقام غير معروفة'];
}

/* ---------- من مواضع الكلمات على الصفحة إلى جدول (PDF والصور) ---------- */
/** items: {x0, x1, y, h, t, low}. تُجمع الكلمات في أسطر ثم في أعمدة بحسب الفراغات المشتركة بين الأسطر */
export function gridFrom(items) {
  const lines = [];
  items = items.map(i => ({ ...i, t: i.t.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '') }));      // بعض الملفات تكتب كل حرف بشكله المتصل
  for (const it of items.filter(i => i.t.trim()).sort((a, b) => a.y - b.y)) {
    const l = lines.at(-1);
    if (l && Math.abs(l.y - it.y) < Math.max(l.h, it.h) * .55) { l.items.push(it); l.y = (l.y * (l.items.length - 1) + it.y) / l.items.length; l.h = Math.max(l.h, it.h); } else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  for (const l of lines) {
    l.segs = [];
    for (const it of l.items.sort((a, b) => b.x1 - a.x1)) {
      const s = l.segs.at(-1);
      if (s && s.x0 - it.x1 < l.h * .75) { s.parts.push(it); s.x0 = Math.min(s.x0, it.x0); s.low ||= it.low; } else l.segs.push({ x0: it.x0, x1: it.x1, parts: [it], low: it.low });
    }
    for (const s of l.segs) {
      /* الأجزاء من اليمين إلى اليسار، والأرقام واللاتيني المتجاور من اليسار إلى اليمين */
      const out = []; let run = [];
      const flush = () => { out.push(...run.reverse()); run = []; };
      for (const p of s.parts) { if (LETTER.test(p.t) && !/^[A-Za-z]/.test(p.t.trim())) { flush(); out.push(p); } else run.push(p); }
      flush();
      s.t = out.reduce((a, p, i) => { const q = out[i - 1]; return a + (q && Math.max(q.x0 - p.x1, p.x0 - q.x1) > l.h * .12 ? ' ' : '') + p.t; }, '');
    }
  }
  const mode = (a => a.sort((x, y) => a.filter(v => v === y).length - a.filter(v => v === x).length || y - x)[0])(lines.map(l => l.segs.length).filter(n => n > 1)) || 0;
  if (!mode) return lines.map(l => l.segs.map(s => s.t));
  const wide = lines.filter(l => l.segs.length >= Math.max(2, mode - 1)), lo = Math.min(...wide.flatMap(l => l.segs.map(s => s.x0))), hi = Math.max(...wide.flatMap(l => l.segs.map(s => s.x1))), N = 1200, cover = new Array(N + 1).fill(0), at = x => Math.max(0, Math.min(N, Math.round((x - lo) / (hi - lo || 1) * N)));
  for (const l of wide) for (const s of l.segs) for (let i = at(s.x0); i <= at(s.x1); i++) cover[i]++;
  const cut = Math.floor(wide.length * .04), bands = [];
  for (let i = N, on = false; i >= 0; i--) { if (cover[i] > cut) { if (!on) bands.push([i, i]); bands.at(-1)[0] = i; on = true; } else on = false; }
  /* اسم طويل التف على سطرين داخل خليته: يعود إلى سطره */
  const ys = wide.map(l => l.y), gaps = ys.slice(1).map((y, i) => y - ys[i]).sort((a, b) => a - b), pitch = gaps[gaps.length >> 1] || 0, few = lines.filter(l => !wide.includes(l) && l.segs.length <= Math.max(1, mode - 2));
  const homes = new Map(few.map(l => [l, wide.reduce((a, b) => Math.abs(b.y - l.y) < Math.abs(a.y - l.y) ? b : a)]).filter(([l, m]) => Math.abs(m.y - l.y) < Math.min(pitch * .7, Math.max(l.h, m.h) * 2.2)));
  for (const [l, m] of homes) for (const s of l.segs) {
    const t = m.segs.map(x => [Math.min(x.x1, s.x1) - Math.max(x.x0, s.x0), x]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0])[0]?.[1];
    if (!t) m.segs.push(s); else { t.t = l.y < m.y && !t.up ? `${s.t} ${t.t}` : `${t.t} ${s.t}`; t.low ||= s.low; }
  }
  return lines.filter(l => !homes.has(l)).map(l => {
    if (l.segs.length === 1 && at(l.segs[0].x1) - at(l.segs[0].x0) > N * .5) return [l.segs[0].t];
    const row = bands.map(() => ''); row.low = [];
    for (const s of l.segs) {
      const a = at(s.x0), b = at(s.x1); let best = 0, gain = -Infinity;
      bands.forEach(([p, q], i) => { const g = Math.min(b, q) - Math.max(a, p); if (g > gain) { gain = g; best = i; } });
      row[best] = row[best] ? `${row[best]} ${s.t}` : s.t; if (s.low) row.low[best] = true;
    }
    return row;
  });
}

/* ---------- الأسطر الحرة: «1- محمد أحمد 41230 السرية الأولى» ---------- */
function explode(cells) {
  const { company = '', platoon = '', rest } = pullUnits(cells.join('  '));
  let line = rest, serial = '';
  const m = line.match(/^\(?(\d{1,3})\s*[-.):]+\s*(?=\D)/) || line.match(/^(\d{1,3})\s+(?=\D|\d{4,})/);
  if (m) { serial = m[1]; line = line.slice(m[0].length); }
  const nums = line.match(/\d[\d\-/]*\d|\d/g) || [], text = norm(line.replace(/\d[\d\-/]*\d|\d/g, ' ').replace(/[-_.:()#*•،,;|/]+/g, ' '));
  return { serial, nums, text, company, platoon };
}

const tidyName = v => { let rank = ''; const s = norm(v).replace(/^\d{1,3}\s*[-.)]\s*/, ''), m = s.match(/^([^/]{2,16})\s*\/\s*(.+)$/); let name = s; if (m && RANK.test(fold(m[1]))) { rank = norm(m[1]); name = m[2]; } return [norm(name.replace(/[.\-_:،*]+$/g, '')), rank]; };

/** يحوّل جدولًا واحدًا إلى أعمدة معنونة وأسطر */
function sheet(rows, out, sheetName) {
  const ctx = {}, named = pullUnits(sheetName || ''); for (const k of ['company', 'platoon']) if (named[k]) ctx[k] = named[k];
  const body = rows.map(r => Object.assign(r.map(norm), { low: r.low })).filter(r => r.some(Boolean));
  let head = null, loose = [], block = null;
  const left = r => { const t = r.filter(Boolean).join('  '); if (LETTER.test(t)) out.left.push(t.slice(0, 300)); };
  const isHead = r => {
    if (r.some(c => /\d{3,}/.test(c)) || r.some(c => c.length > 60)) return false;
    const roles = r.map(headRole), sure = roles.filter(x => x && x !== 'serial').length, filled = r.filter(Boolean).length;
    const nm = roles.some(x => ['name', 'first'].includes(x));
    return nm ? filled > 1 || r.filter(Boolean)[0].length < 25 && /^(ال)?(اسم|اسماء|name)/.test(fold(r.find(Boolean))) : sure >= 2;
  };
  const flush = () => {
    if (!loose.length) return;
    const list = loose; loose = [];
    const real = list.filter(r => r.cells.some(c => LETTER.test(c) || /\d/.test(c)) );
    const cols = Math.max(...real.map(r => r.cells.length), 0), multi = real.filter(r => r.cells.filter(Boolean).length > 1).length > real.length / 2;
    if (multi && cols > 1 && Array.from({ length: cols }, (_, i) => nameScore(real.map(r => r.cells[i] || '').filter(Boolean))).some(s => s > .5)) {
      const seg = { labels: Array.from({ length: cols }, () => ''), rows: [] };
      for (const r of real) seg.rows.push(r);
      out.segs.push(seg); return;
    }
    const ex = real.map(r => ({ ...explode(r.cells), r })), n = Math.max(0, ...ex.map(e => e.nums.length)), seg = { labels: ['', ...Array.from({ length: n }, () => ''), 'السرية', 'الفصيل'], rows: [], free: true };
    for (const e of ex) {
      const words = e.text.match(WORD) || [];
      if (words.length < 2 && !e.nums.length || !words.length || STOP.test(fold(e.text)) || !e.serial && !e.nums.length && (words.length > 5 || !FIRST.has(nameKey(e.text).split(' ')[0]))) { left(e.r.cells); continue; }
      seg.rows.push({ cells: [e.text, ...Array.from({ length: n }, (_, i) => e.nums[i] || ''), e.company, e.platoon], ctx: e.r.ctx });
    }
    if (seg.rows.length) out.segs.push(seg);
  };
  for (const r of body) {
    if (isHead(r)) {
      flush();
      const roles = r.map(headRole), names = roles.flatMap((x, i) => x === 'name' ? [i] : []);
      /* جدولان متجاوران في الصفحة الواحدة: يتكرر العنوان نفسه */
      const twin = names.length > 1 && fold(r[names[0]]) === fold(r[names[1]]) ? names[1] - names[0] : 0;
      head = { labels: (twin ? r.slice(0, twin) : [...r]).map(c => LETTER.test(c) || c === '#' ? c : ''), twin };
      block = { labels: head.labels, rows: [] }; out.segs.push(block);
      continue;
    }
    const full = r.filter(Boolean), line = full.join(' '), u = pullUnits(line);
    if ((u.company || u.platoon) && !/\d{3,}/.test(u.rest) && (u.rest.match(WORD) || []).length < 2 && (full.length === 1 || !head)) { if (u.company) delete ctx.platoon; for (const k of ['company', 'platoon']) if (u[k]) ctx[k] = u[k]; continue; }
    if (!head) { loose.push({ cells: r, ctx: { ...ctx }, low: r.low }); continue; }
    if (full.length === 1 && head.labels.filter(Boolean).length > 1 && (!isName(full[0]) || r.length === 1)) { left(r); continue; }
    const step = head.twin || r.length || 1;
    for (let i = 0; i < Math.max(r.length, 1); i += step) { const cells = r.slice(i, i + step); if (cells.some(Boolean)) block.rows.push({ cells, ctx: { ...ctx }, low: r.low?.slice(i, i + step) }); }
  }
  flush();
}

/** النتيجة: الأعمدة ودور كل منها وسببه، والأسطر، وما لم يُفهم من الأسطر، والعمود الذي يحتاج جواب المستخدم.
    known: أرقام مسجلة، fields: أعمدة أضيفت سابقًا، memory: أجوبة سابقة عن عناوين الأعمدة */
export function analyze(grids, { known = new Set(), fields = [], memory = {}, ocr = false } = {}) {
  const raw = { segs: [], left: [] };
  for (const g of grids) sheet(g.rows, raw, g.name);
  const cols = new Map(), rows = [];
  for (const seg of raw.segs) {
    const width = Math.max(seg.labels.length, ...seg.rows.map(r => r.cells.length)), used = new Set(), ids = [];
    for (let i = 0; i < width; i++) {
      const label = norm(seg.labels[i] || ''); let id = label ? fold(label) : `#${i}`;
      while (used.has(id)) id += '\u0001';
      used.add(id); ids.push(id);
      if (!cols.has(id)) cols.set(id, { id, label, head: headRole(label), vals: [] });
    }
    for (const r of seg.rows) {
      const cells = {}, low = {};
      ids.forEach((id, i) => { const v = r.cells[i] || ''; if (v) { cells[id] = v.slice(0, 200); cols.get(id).vals.push(v); if (r.low?.[i]) low[id] = true; } });
      rows.push({ cells, ctx: r.ctx, low });
    }
  }
  const list = [...cols.values()].filter(c => c.vals.length && (c.label || c.vals.length >= Math.max(1, rows.length * (ocr ? .2 : .08)))), taken = {}, set = (c, role, why, sure = true) => { c.role = role; c.why = why; c.sure = sure; taken[role] = c; };
  const byHead = `العنوان «${'%'}»`;
  for (const c of list) { [c.kind, c.kindWhy] = numberKind(c.vals, known); c.role = ''; c.why = ''; }
  /* الاسم */
  const named = list.filter(c => c.head === 'name' && c.vals.filter(v => LETTER.test(v)).length > c.vals.length / 2).sort((a, b) => nameScore(b.vals) - nameScore(a.vals))[0];
  if (named) set(named, 'name', byHead.replace('%', named.label));
  const parts = named ? [] : ['first', 'middle', 'third', 'last'].map(k => list.find(c => c.head === k)).filter(Boolean);
  if (parts.length > 1) {
    const c = { id: '@name', label: parts.map(p => p.label).join(' + '), vals: [], kind: '', head: 'name' };
    for (const r of rows) { const v = parts.map(p => r.cells[p.id]).filter(Boolean).join(' '); if (v) { r.cells['@name'] = v; c.vals.push(v); } }
    list.unshift(c); set(c, 'name', 'جُمعت أجزاء الاسم في عمود واحد'); parts.forEach(p => { p.role = 'skip'; p.why = 'ضمن الاسم'; });
  }
  if (!taken.name) { const best = list.filter(c => !c.head || parts.includes(c)).map(c => [nameScore(c.vals), c]).sort((a, b) => b[0] - a[0])[0]; if (best?.[0] > .5) set(best[1], 'name', 'محتواه أسماء أشخاص', best[0] > .75); }
  /* الرقم العسكري */
  const free = () => list.filter(c => !c.role), hasDigits = c => c.vals.filter(v => /\d/.test(v)).length > c.vals.length * .3;
  const mil = free().find(c => c.head === 'number' && hasDigits(c)) || free().find(c => c.kind === 'known' && (!c.head || ['maybe', 'number'].includes(c.head))) || free().find(c => c.kind !== 'serial' && hasDigits(c) && c.label && memory[fold(c.label)] === 'number');
  if (mil) set(mil, 'number', mil.head === 'number' ? byHead.replace('%', mil.label) : mil.kind === 'known' ? mil.kindWhy : 'كما اخترت في ملف سابق');
  const ask = mil ? null : free().filter(c => (c.head === 'maybe' && !['serial', 'civil', 'phone', 'date', 'small'].includes(c.kind) && hasDigits(c)) || !c.head && !c.label && c.kind === 'maybe').filter(c => memory[fold(c.label)] !== 'no').sort((a, b) => (b.head === 'maybe') - (a.head === 'maybe'))[0] || null;
  /* السرية والفصيل */
  for (const c of free()) if (c.head === 'unit') {
    for (const k of ['company', 'platoon']) if (!taken[k]) {
      const x = { id: '@' + k, label: c.label, vals: [], kind: '', head: k };
      for (const r of rows) { const v = r.cells[c.id]; if (!v) continue; const p = pullUnits(v), s = v.split(/[/\\-]/), first = /سري/.test(fold(c.label).split(/فصيل/)[0]), got = p[k] || s.length === 2 && unitName(k, s[(k === 'company') === first ? 0 : 1]); if (got) { r.cells[x.id] = got; x.vals.push(got); } }
      if (x.vals.length) { list.push(x); set(x, k, byHead.replace('%', c.label)); }
    }
    if (taken.company || taken.platoon) { c.role = 'skip'; c.why = 'قُسّم إلى سرية وفصيل'; }
  }
  for (const k of ['company', 'platoon']) {
    const c = !taken[k] && (free().find(c => c.head === k) || free().find(c => !c.label && c.vals.filter(v => KIND[k][0].test(fold(v))).length > c.vals.length * .6));
    if (c) set(c, k, c.label ? byHead.replace('%', c.label) : 'محتواه أسماء ' + (k === 'company' ? 'سرايا' : 'فصائل'));
  }
  /* الرتبة المكتوبة قبل الاسم «طالب ضابط / محمد» */
  if (taken.name) {
    if (ocr) for (const r of rows) { const k = taken.name.id, v = r.cells[k]; if (v) { const [n, touched] = mendName(v); if (n) r.cells[k] = n; if (touched) r.low[k] = true; } }
    const rank = { id: '@rank', label: 'الرتبة', vals: [], kind: '', head: '' }, has = list.some(c => /رتبه/.test(fold(c.label)));
    for (const r of rows) { const v = r.cells[taken.name.id]; if (!v) continue; const [n, k] = tidyName(v); r.cells[taken.name.id] = n; if (k && !has) { r.cells['@rank'] = k; rank.vals.push(k); } }
    if (rank.vals.length) list.push(rank);
  }
  for (const k of ['company', 'platoon']) { for (const r of rows) { const c = taken[k]; if (c && r.cells[c.id]) r.cells[c.id] = unitName(k, r.cells[c.id], ocr); } }
  /* البقية: عمود مضاف سابقًا، أو تسلسل يُتجاهل، أو عمود جديد يُسأل عنه */
  const known2 = new Map(fields.map(f => [fold(f.label), f.key]));
  for (const c of free()) {
    const key = c.label && known2.get(fold(c.label));
    if (key) { c.role = 'f:' + key; c.why = 'عمود موجود في جدولك'; }
    else if (c.head === 'serial' || !c.label && ['serial', 'small'].includes(c.kind)) { c.role = 'skip'; c.why = 'أرقام تسلسل'; }
    else { c.role = 'new'; c.why = c.kindWhy || ''; if (!c.label) c.label = { civil: 'الرقم المدني', phone: 'الهاتف', date: 'التاريخ' }[c.kind] || (c.vals.filter(v => RANK.test(fold(v))).length > c.vals.length / 2 ? 'الرتبة' : c.vals.filter(v => /^(A|B|AB|O)\s?[+-]$/i.test(v)).length > c.vals.length / 2 ? 'فصيلة الدم' : ''); }
  }
  const n = taken.name?.id, good = [];
  for (const r of rows) {
    const v = n && r.cells[n];
    if (v && (v.match(WORD) || []).length && !STOP.test(fold(v))) good.push(r);
    else { const t = Object.entries(r.cells).filter(([k]) => k[0] !== '@').map(([, x]) => x).join('  '); if (LETTER.test(t)) raw.left.push(t.slice(0, 300)); else if (Object.values(r.cells).some(x => /\d{4,}/.test(x))) raw.left.push(t.slice(0, 300)); }
  }
  let anon = 0;
  return { cols: list.map(({ id, label, role, why, sure, kind, vals }) => ({ id, label: label || `عمود ${++anon}`, role, why, sure: sure !== false, kind, count: vals.length, samples: [...new Set(vals)].slice(0, 3) })), rows: good, left: [...new Set(raw.left)].slice(0, 200), ask: ask?.id ?? null };
}
