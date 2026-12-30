/* التحقق من المدخلات، وحساب الصلاحيات */
import { BRAND, COMPANIES, DOORS, INDEXES, MODES, PAGES, PERMS, ROLES, SECTIONS, STAGES } from './defs.ts';
import type { Section } from './defs.ts';
export * from './defs.ts';

export type Data = Record<string, any>;
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** خطأ يُعرض نصه للمستخدم */
export class Bad extends Error {
  code: number;
  constructor(msg: string, code = 400) { super(msg); this.code = code; }
}

/* ---------- تواريخ نصية YYYY-MM-DD، واليوم بتوقيت السعودية ---------- */
const DAY = 86400000;
const riyadh = () => new Date(Date.now() + 3 * 3600000).toISOString();
export const today = () => riyadh().slice(0, 10);
export const now = () => riyadh().slice(0, 19);
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
/** الأحد 0 والسبت 6 */
export const weekday = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay();

export const isObj = (v: any): v is Data => v !== null && typeof v === 'object' && !Array.isArray(v);
export const own = (o: object, k: any) => typeof k === 'string' && Object.hasOwn(o, k);

export function text(v: any, label: string, limit: number, req = false): string {
  v ??= '';
  if (typeof v !== 'string') throw new Bad(`قيمة غير صحيحة في «${label}»`);
  v = [...v].filter(c => c === '\n' || c === '\t' || c >= ' ').join('').trim();
  if (req && !v) throw new Bad(`املأ حقل «${label}»`);
  if ([...v].length > limit) throw new Bad(`«${label}» أطول من ${limit} حرف`);
  return v;
}
export function parseDate(v: any, label = 'التاريخ'): string {
  const t = typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? Date.parse(v + 'T00:00:00Z') : NaN;
  if (isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v) throw new Bad(`${label} غير صحيح`);
  if (v < '2015-01-01' || v > addDays(today(), 60)) throw new Bad(`${label} خارج النطاق المسموح`);
  return v;
}

/** سرية الطالب مهما كُتب اسمها: بهمزة أو دونها، ومع كلمة «سرية» أو دونها. وما لا يُعرف: other. مثلها companyKey في people.js */
const COMPANY_WORDS: Record<string, string> = { 'ابوبكر': 'abubakr', 'ابيبكر': 'abubakr', 'ابوبكرالصديق': 'abubakr', 'عمر': 'omar', 'عمربنالخطاب': 'omar', 'عثمان': 'othman', 'عثمانبنعفان': 'othman' };
export function companyKey(name: string): string {
  const words = name.replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').split(/[^\p{L}]+/u).filter(Boolean).map(w => w === 'ابن' ? 'بن' : w);
  if (/^(ال)?سريه$/.test(words[0] ?? '')) words.shift();
  return COMPANY_WORDS[words.join('')] ?? 'other';
}
/** عدد من هم على القوة في كل سرية */
export type Counts = Record<string, number>;
export function countCompanies(list: Iterable<{ company: string; active: number | boolean }>): Counts {
  const out: Counts = Object.fromEntries([...COMPANIES.map(c => c[0]), 'other'].map(k => [k, 0]));
  for (const s of list) if (s.active) out[companyKey(s.company)]++;
  return out;
}

/* ---------- الصلاحيات ----------
   في كل قسم: read يطّلع، add يضيف، edit يعدل، del يحذف ما أضافه، field.القسم.الخانة ما يكتبه بيده. الاقتراح لا يُعدل بعد إرساله */
const keys = Object.keys(SECTIONS), modes = Object.keys(MODES);
const each = (pick: (s: Section, k: string) => string[]): Record<string, string[]> => Object.fromEntries(keys.map(k => [k, pick(SECTIONS[k], k)]));
export const FIELDS = each(s => s.fields.filter(x => !x.review).map(x => x.key));
const MUST = each((s, k) => [...s.fields.filter(x => x.req).map(x => x.key), ...(k === 'shifts' ? ['actual'] : [])]);

const sectionPerms = (k: string, ms: string[]) => [...ms.filter(m => !(m === 'edit' && k === 'suggestions')).map(m => `${m}.${k}`), ...(ms.includes('add') ? FIELDS[k].map(x => `field.${k}.${x}`) : [])];

/* ما لا تعمل الصلاحية دونه */
export const NEEDS: Record<string, string[]> = {
  day: ['read.shifts'], daily: ['read.shifts'], week: ['read.breaks'], breakstats: ['read.breaks'], students: ['read.breaks'], returns: ['read.breaks'],
  export: ['browse'], roster: ['students'], request: ['returns'], supervise: ['returns'], approve: ['day'], review: ['read.suggestions'], arrange: ['week'],
  ...Object.fromEntries(keys.flatMap(k => ['add', 'edit', 'del'].map(m => [`${m}.${k}`, [`read.${k}`, ...(m === 'add' ? MUST[k].map(x => `field.${k}.${x}`) : [])]]))),
};
const ALL_PERMS = new Set([...Object.keys(PERMS), ...keys.flatMap(k => sectionPerms(k, modes))]);

/** صلاحيات صفحة التنبيهات بعد حذفها: قد تبقى في حساب محفوظ أو متصفح لم يُحدَّث */
const RETIRED = new Set(['alerts', 'act']);

function expand(perms: string[]): Set<string> {
  const out = new Set<string>(), todo = [...perms];
  while (todo.length) {
    const p = todo.pop()!;
    if (!out.has(p)) { out.add(p); todo.push(...(NEEDS[p] || [])); }
  }
  return out;
}
export function rolePerms(role: string): Set<string> {
  if (role === 'admin') return new Set([...ALL_PERMS, 'admin']);
  const r = ROLES[role];
  return new Set([...Object.keys(PERMS).filter(k => PERMS[k][2].includes(role)), ...r.read.flatMap(k => sectionPerms(k, r.write.includes(k) ? modes : ['read']))]);
}
/** يرجع null إن طابقت صلاحيات الدور، فيتبع الحساب دوره */
export function cleanPerms(role: string, v: any): string[] | null {
  if (v == null || role === 'admin') return null;
  if (Array.isArray(v)) v = v.filter(x => !RETIRED.has(x));
  if (!Array.isArray(v) || !v.every(x => typeof x === 'string' && ALL_PERMS.has(x))) throw new Bad('صلاحيات غير معروفة');
  const all = expand(v), writes = (s: string) => all.has('add.' + s) || all.has('edit.' + s);
  const out = [...all].filter(p => !p.startsWith('field.') || writes(p.split('.')[1])).sort(), base = rolePerms(role);
  return out.length === base.size && out.every(p => base.has(p)) ? null : out;
}

/* ---------- كلمات الموقع وقوائمه ---------- */
export function wordDefaults(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, s] of Object.entries(SECTIONS)) {
    out[`s.${k}.label`] = s.label; out[`s.${k}.one`] = s.one; out[`s.${k}.hint`] = s.hint;
    for (const f of s.fields) out[`f.${k}.${f.key}`] = f.label;
  }
  for (const [k, [label, hint]] of Object.entries(PAGES)) { out[`p.${k}.label`] = label; if (hint) out[`p.${k}.hint`] = hint; }
  for (const [k, v] of INDEXES) out[`i.${k}`] = v;
  for (const [k, v] of Object.entries(DOORS)) out[`d.${k}`] = v;
  for (const [k, v] of Object.entries(ROLES)) out[`r.${k}`] = v.label;
  return out;
}
export const listDefaults = (): Record<string, string[]> => Object.fromEntries(keys.flatMap(k => SECTIONS[k].fields.filter(f => f.custom).map(f => [`${k}.${f.key}`, f.options!])));

/** الأقسام بعد تطبيق كلمات الجهة وقوائمها */
export const effective = (words: Data, lists: Data): Record<string, Section> => Object.fromEntries(Object.entries(SECTIONS).map(([k, s]) => [k, {
  ...s, label: words[`s.${k}.label`] ?? s.label, one: words[`s.${k}.one`] ?? s.one, hint: words[`s.${k}.hint`] ?? s.hint,
  fields: s.fields.map(f => ({ ...f, label: words[`f.${k}.${f.key}`] ?? f.label, ...(f.custom ? { options: lists[`${k}.${f.key}`] ?? f.options } : {}) })),
}]));

export function cleanWords(v: any) {
  const base = wordDefaults(), out: Data = {};
  if (!isObj(v) || !Object.keys(v).every(k => own(base, k))) throw new Bad('كلمات غير معروفة');
  for (const [k, x] of Object.entries(v)) {
    const t = text(x, base[k], k.endsWith('.hint') ? 300 : 60);
    if (t && t !== base[k]) out[k] = t;
  }
  return out;
}
export function cleanLists(v: any) {
  const base = listDefaults(), out: Data = {};
  if (!isObj(v) || !Object.keys(v).every(k => own(base, k))) throw new Bad('قائمة غير معروفة');
  for (const [k, raw] of Object.entries(v)) {
    if (!Array.isArray(raw) || !raw.length || raw.length > 40) throw new Bad('كل قائمة تحتاج خيارًا واحدًا على الأقل و40 على الأكثر');
    const items = raw.map(x => text(x, 'الخيار', 80, true));
    if (new Set(items).size !== items.length) throw new Bad('يوجد خيار مكرر في إحدى القوائم');
    if (JSON.stringify(items) !== JSON.stringify(base[k])) out[k] = items;
  }
  return out;
}

function contrast(a: string, b: string) {
  const lum = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
    .reduce((s, x, i) => s + x * [.2126, .7152, .0722][i], 0);
  const [x, y] = [lum(a), lum(b)].sort((m, n) => m - n);
  return (y + .05) / (x + .05);
}
export function cleanBrand(v: any) {
  if (!isObj(v)) throw new Bad('بيانات غير صحيحة');
  const out: Data = { name: text(v.name, 'اسم الموقع', 40, true), unit: text(v.unit, 'اسم الجهة', 80), tagline: text(v.tagline, 'العبارة التعريفية', 200) };
  for (const [k, label] of [['primary', 'اللون الأساسي'], ['accent', 'لون التمييز'], ['chart', 'لون الرسوم']]) {
    const c = k in v ? v[k] : BRAND[k];
    if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) throw new Bad(`${label} غير صحيح`);
    out[k] = c.toLowerCase();
  }
  if (contrast(out.primary, '#ffffff') < 6) throw new Bad('اللون الأساسي فاتح ولن تُقرأ الكتابة البيضاء فوقه. اختر درجة أغمق');
  if (contrast(out.accent, out.primary) < 3) throw new Bad('لون التمييز قريب من اللون الأساسي ولن يظهر فوقه. اختر لونًا أفتح');
  if (contrast(out.chart, '#ffffff') < 3) throw new Bad('لون الرسوم فاتح ولن تظهر الأعمدة والخطوط على الأبيض. اختر درجة أغمق');
  for (const [k, label, ok] of [['size', 'حجم الخط', ['small', 'normal', 'large']], ['head', 'خط العناوين', ['kufi', 'plex']]] as [string, string, string[]][]) {
    out[k] = k in v ? v[k] : BRAND[k];
    if (!ok.includes(out[k])) throw new Bad(`${label} غير صحيح`);
  }
  out.late = 'late' in v ? v.late : BRAND.late;
  if (!Number.isInteger(out.late) || out.late < 1 || out.late > 30) throw new Bad('مهلة التأخر من دقيقة واحدة إلى 30 دقيقة');
  out.rights = text('rights' in v ? v.rights : BRAND.rights, 'سطر الحقوق', 120);
  return out;
}

/** مدة النوبة بالدقائق. ما ينتهي بعد منتصف الليل يُحسب من اليوم التالي */
export const lasted = (d: Data): number => { const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3); return (m(d.ended) - m(d.actual) + 1440) % 1440; };

/* أرقام عربية وفارسية إلى لاتينية */
export const latin = (s: string) => s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, c => String(c.charCodeAt(0) & 15));

/** يتحقق من كل حقل ويرجع القيم المعروفة فقط. الحقول غير المعرّفة تُرفض بصمت */
export function clean(section: string, data: any, review: boolean, sec: Section = SECTIONS[section], old?: Data | null): Data {
  if (!isObj(data)) throw new Bad('بيانات غير صحيحة');
  const out: Data = {};
  for (const f of sec.fields) {
    const { key: k, label, type: t } = f;
    if (f.review && !review || f.when && data[f.when[0]] !== f.when[1]) continue;
    let v = own(data, k) ? data[k] : null;
    if (v == null || v === '') {
      if (f.req) throw new Bad(`املأ حقل «${label}»`);
      continue;
    }
    if (t === 'text' || t === 'schedule') v = text(v, label, 200, f.req);
    else if (t === 'long') v = text(v, label, 5000, f.req);
    else if (t === 'select') {
      /* خيار حُذف من القائمة يبقى في سجله القديم */
      if (!f.options!.includes(v) && !(old && v === old[k])) throw new Bad(`اختر قيمة من القائمة في «${label}»`);
    } else if (t === 'time') {
      if (typeof v !== 'string' || !TIME.test(v)) throw new Bad(`وقت غير صحيح في «${label}»`);
    } else {
      const [lo, hi] = t === 'rate' ? [1, 5] : [f.min ?? 1, f.max ?? 1e9];
      const n = typeof v === 'number' ? v : typeof v === 'string' && /^[+-]?\d+$/.test(latin(v).trim()) ? +latin(v) : NaN;
      if (!Number.isInteger(n)) throw new Bad(`اكتب رقمًا صحيحًا في «${label}»`);
      if (n < lo || n > hi) throw new Bad(`«${label}» يجب أن يكون بين ${lo} و ${hi}`);
      v = n;
    }
    out[k] = v;
  }
  return out;
}

/** صلاحيات كل دور، تُعرض لمدير النظام في صفحة إدارة الحسابات */
export function access(secs: Record<string, Section>) {
  const names = (ks: string[]) => keys.filter(k => ks.includes(k)).map(k => secs[k].label);
  return Object.entries(ROLES).map(([key, r]) => ({ key, label: r.label, read: names(r.read), write: names(r.write), perms: [...rolePerms(key)].filter(p => p !== 'admin').sort() }));
}
export function publicSchema(can: Set<string>, secs: Record<string, Section>): Data {
  const show = (k: string, s: Section) => ({ ...s, key: k, can_add: can.has('add.' + k), can_edit: can.has('edit.' + k), can_del: can.has('del.' + k), can_write: can.has('add.' + k) || can.has('edit.' + k),
    fields: s.fields.map(x => ({ ...x, locked: !x.review && !can.has(`field.${k}.${x.key}`) })) });
  return {
    labels: Object.fromEntries(keys.map(k => [k, secs[k].label])),
    sections: Object.fromEntries(keys.filter(k => can.has('read.' + k)).map(k => [k, show(k, secs[k])])),
    roles: Object.fromEntries(Object.entries(ROLES).map(([k, r]) => [k, r.label])), stages: STAGES,
    can: Object.fromEntries([...Object.keys(PERMS), 'admin'].map(k => [k, can.has(k)])),
  };
}
