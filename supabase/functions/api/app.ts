/* خادم «عين التدريب». كل طلب يتحقق من الجلسة والصلاحية هنا، فلا يعتمد شيء على ما يخفيه المتصفح.
   لا يعرف هذا الملف شيئًا عن Deno: القاعدة والمخزن يصلانه من index.ts، فيمكن تجربته محليًا */
import * as schema from './schema.ts';
import * as stats from './stats.ts';
import { addDays, Bad, isObj, now, own, parseDate, text, today, weekday } from './schema.ts';
import { checkPw, hashPw, sha, strong, tidyPw, token } from './secret.ts';
import { seed } from './seed.ts';
import type { Plan, Rec, Student } from './stats.ts';
import type { Data } from './schema.ts';

export type Store = { put(name: string, bytes: Uint8Array): Promise<void>; get(name: string): Promise<Uint8Array>; del(names: string[]): Promise<void> };
export type Request_ = { method: string; path: string; query: URLSearchParams; session: string; ip: string; filename: string; bytes(limit: number): Promise<Uint8Array> };
export type Reply = { status: number; type?: string; name?: string; body: any };
type User = { id: number; username: string; name: string; real_name: string; role: string; real_role: string; must_change: boolean; token: string; can: Set<string> };

const MB = 1024 * 1024, DAYS = 86400, MINUTES = 60;
const REMEMBER = 30 * DAYS, IDLE = 12 * 3600;       // مدة الدخول لمن اختار البقاء داخلًا، ولغيره بعد آخر استعمال
const cmp = (a: any, b: any) => a < b ? -1 : a > b ? 1 : 0;

/* ---------- سياق الطلب الواحد داخل معاملة واحدة ---------- */
class Ctx {
  c: any; store: Store; req: Request_;
  settings: Data = {}; body: Data = {}; u!: User;
  after: (() => Promise<void>) | null = null;       // يُنفذ بعد نجاح الحفظ
  constructor(c: any, store: Store, req: Request_) { this.c = c; this.store = store; this.req = req; }

  async init() { for (const r of await this.c`select key, value from ayn.settings where key not in ('audit_key', 'setup')`) this.settings[r.key] = r.value; return this; }
  get<T = any>(key: string, or: T = undefined as T): T { return key in this.settings ? this.settings[key] : or; }
  async set(key: string, value: any) { this.settings[key] = value; await this.c`insert into ayn.settings values (${key}, ${this.c.json(value)}) on conflict (key) do update set value = excluded.value`; }
  async unset(...keys: string[]) { for (const k of keys) delete this.settings[k]; await this.c`delete from ayn.settings where key = any(${keys})`; }
  bump() { return this.set('rev', this.get('rev', 0) + 1); }
  get words(): Data { return this.get('words', {}); }
  get sections() { return schema.effective(this.words, this.get('lists', {})); }
  get late(): number { return this.get('brand', {} as Data).late ?? schema.BRAND.late; }

  /** سجل متسلسل: بصمة كل سطر تشمل بصمة ما قبله، فيظهر أي حذف أو تعديل فيه */
  async audit(who: string, action: string, detail: any = '') {
    await this.c`select ayn.log_audit(${now()}, ${who}, ${action}, ${typeof detail === 'string' ? detail : JSON.stringify(detail)})`;
  }
  need(...any: string[]) { if (!any.some(p => this.u.can.has(p))) throw new Bad('ليست لديك صلاحية لهذا الإجراء', 403); }
  date(key: string, or: string) { const v = this.req.query.get(key); return v ? parseDate(v) : or; }
}

/* ---------- القراءة ---------- */
async function load(x: Ctx, start: string, end: string, sections?: string[]): Promise<Rec[]> {
  return await x.c`select id, section, date, data, created_by, author, created_at, updated_at, version from ayn.records
    where not deleted and date between ${start} and ${end} ${sections ? x.c`and section = any(${sections})` : x.c``}
    order by date, case when section = 'shifts' then coalesce(nullif(data->>'planned', ''), nullif(data->>'actual', ''), '99') end, id`;
}
const students = async (x: Ctx): Promise<Map<number, Student>> => new Map((await x.c`select id, number, name, company, platoon, active::int as active from ayn.students order by id`).map((s: Student) => [s.id, s]));
const mayRead = (u: User, section: string) => u.can.has('read.' + section);
const readable = (u: User) => Object.keys(schema.SECTIONS).filter(k => mayRead(u, k));
const overseer = (u: User) => u.can.has('week') || u.can.has('review');
const visible = (u: User, r: Rec) => mayRead(u, r.section) && (r.section !== 'suggestions' || overseer(u) || r.created_by === u.id);

async function view(x: Ctx, all: Rec[]) {
  const recs = all.filter(r => visible(x.u, r)), files = new Map<number, Data[]>();
  if (recs.length) for (const f of await x.c`select id, record_id, name, size from ayn.files where record_id = any(${recs.map(r => r.id)}) order by id`)
    files.set(f.record_id, [...(files.get(f.record_id) || []), { id: f.id, name: f.name, size: f.size }]);
  const st = recs.some(r => r.section === 'breaks') ? await students(x) : null;
  return recs.map(({ created_by, ...r }) => {
    const s = r.section === 'breaks' ? st!.get(r.data.student_id) : null;
    return { ...r, files: files.get(r.id) || [], mine: created_by === x.u.id,
      ...(r.section === 'breaks' ? { student: { name: s?.name ?? '', number: s?.number ?? '', company: s?.company ?? '', platoon: s?.platoon ?? '' } } : {}) };
  });
}
async function getRecord(x: Ctx, id: number): Promise<Rec> {
  const [r] = await x.c`select id, section, date, data, created_by, author, created_at, updated_at, version from ayn.records where id = ${id} and not deleted`;
  if (!r || !visible(x.u, r)) throw new Bad('السجل غير موجود', 404);
  return r;
}

/* ---------- قواعد الكتابة ---------- */
function canDo(u: User, section: string, ...modes: string[]) {
  if (!modes.some(m => u.can.has(`${m}.${section}`))) throw new Bad('ليست لديك صلاحية التعديل في هذا القسم', 403);
}
/** ما ليس للمستخدم كتابته يبقى كما كان، مهما أرسل */
function ownFields(x: Ctx, section: string, data: any, old?: Data) {
  if (!isObj(data)) return data;
  const out = { ...data };
  for (const k of schema.FIELDS[section]) if (!x.u.can.has(`field.${section}.${k}`)) { delete out[k]; if (old && k in old) out[k] = old[k]; }
  if (section === 'shifts' && !old && !('planned' in out)) out.planned = (x.get('schedule') as [string, string][]).find(r => r[0] === String(out.type))?.[1];
  return out;
}
async function unlocked(x: Ctx, section: string, ...dates: string[]) {
  if (section === 'suggestions') return;
  const [r] = await x.c`select date from ayn.approvals where date = any(${dates}) limit 1`;
  if (r) throw new Bad(`إيجاز يوم ${r.date} معتمد ومقفل. اطلب من هيئة السيطرة إلغاء الاعتماد أولًا`, 423);
}
async function cleanRecord(x: Ctx, section: string, body: Data, id: number | null, old?: Data): Promise<[string, Data]> {
  const d = parseDate(body.date), data = schema.clean(section, body.data, false, x.sections[section], old);
  if (section === 'breaks' && !(await x.c`select 1 from ayn.students where id = ${data.student_id}`).length) throw new Bad('اختر طالبًا من القائمة');
  if (section === 'breaks' && data.hospital > data.days) throw new Bad('أيام المستشفى أكثر من مدة الاستراحة. صحح أحد الرقمين');
  if (section === 'rest' && data.done === 'لم تُنفذ' && data.actual_min > 0) throw new Bad('كتبت مدة فعلية لراحة لم تُنفذ. صحح أحد الحقلين');
  if (section === 'shifts') {
    if (data.done === 'لم تُنفذ' && (data.actual || data.ended)) throw new Bad('كتبت وقتًا لنوبة لم تُنفذ. احذف الوقت أو صحح التنفيذ');
    if (data.done !== 'لم تُنفذ' && !data.actual) throw new Bad(`اكتب وقت بداية نوبة «${data.type}»، أو اختر أنها لم تُنفذ`);
    if (data.ended && schema.lasted(data) > 720) throw new Bad('وقت الانتهاء قبل وقت البداية. صحح أحد الوقتين');
  }
  await noTwin(x, section, d, data, id);
  return [d, data];
}
/** النوبة والوجبة مرة واحدة في اليوم */
async function noTwin(x: Ctx, section: string, d: string, data: Data, id: number | null) {
  if (section !== 'meals' && section !== 'shifts') return;
  const same = section === 'meals' ? 'meal' : 'type';
  if (data[same] !== 'وجبة خفيفة' && (await load(x, d, d, [section])).some(r => r.data[same] === data[same] && r.id !== id))
    throw new Bad(`«${data[same]}» مسجلة لهذا اليوم. افتح السجل الموجود وعدّله`, 409);
}

/* ---------- المسارات ---------- */
type Handler = (x: Ctx, ...args: string[]) => Promise<any>;
const ROUTES: [string, RegExp, Handler][] = [];
const route = (method: string, pattern: string, fn: Handler) => ROUTES.push([method, new RegExp(`^/api/${pattern}$`), fn]);

route('GET', 'schema', async x => {
  const { u, words: w, sections } = x, out = schema.publicSchema(u.can, sections);
  out.pages = Object.fromEntries(Object.entries(schema.PAGES).map(([k, [label, hint]]) => [k, { label: w[`p.${k}.label`] ?? label, hint: w[`p.${k}.hint`] ?? hint }]));
  const wk = x.get('weekly', { order: schema.WEEK_BLOCKS, hidden: [] as string[] }), known = (k: string) => schema.WEEK_BLOCKS.includes(k), order = wk.order.filter(known);
  out.weekly = { order: [...order, ...schema.WEEK_BLOCKS.filter(k => !order.includes(k))], hidden: wk.hidden.filter(known) };
  out.schedule = x.get('schedule');
  out.doors = Object.fromEntries(Object.entries(schema.DOORS).map(([k, v]) => [k, w[`d.${k}`] ?? v]));
  out.roles = Object.fromEntries(Object.entries(out.roles).map(([k, v]) => [k, w[`r.${k}`] ?? v]));
  if (u.can.has('admin')) {
    out.access = schema.access(sections);
    out.perms = Object.entries(schema.PERMS).map(([k, v]) => [k, v[0], v[1]]); out.needs = schema.NEEDS; out.modes = Object.entries(schema.MODES);
    out.fields = Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.fields.filter(f => !f.review).map(f => [f.key, f.label])]));
  }
  if (u.can.has('students')) out.student_fields = x.get('student_fields', []);
  if (mayRead(u, 'breaks')) out.students = [...(await students(x)).values()].sort((a, b) => cmp(a.number, b.number));
  return out;
});

route('GET', 'version', async x => {
  const [r] = await x.c`select count(*)::int a, coalesce(sum(version), 0)::int b, (count(*) filter (where deleted))::int c, (select count(*)::int from ayn.files) d, (select count(*)::int from ayn.approvals) e,
    (select count(*)::int from ayn.acks) f, (select count(*)::int from ayn.students) g, (select count(*)::int from ayn.return_log) h from ayn.records`;
  return { v: [...Object.values(r), x.get('rev', 0)].join('-') };
});

route('GET', 'records/(\\w+)', async (x, section) => {
  if (!mayRead(x.u, section)) throw new Bad('ليست لديك صلاحية الاطلاع على هذا القسم', 403);
  return (await view(x, await load(x, x.date('from', addDays(today(), -30)), x.date('to', addDays(today(), 60)), [section]))).reverse();
});

route('POST', 'records/(\\w+)', async (x, section) => {
  if (!own(schema.SECTIONS, section)) throw new Bad('قسم غير معروف', 404);
  const { u, body } = x;
  canDo(u, section, 'add');
  const [d, data] = await cleanRecord(x, section, { ...body, data: ownFields(x, section, body.data) }, null);
  await unlocked(x, section, d);
  let uid: number | null = u.id, who = u.name;
  if (section === 'suggestions') {
    data.status = 'جديد';
    if (body.anonymous === true) { uid = null; who = 'بدون اسم'; }
  }
  const t = now(), [{ id }] = await x.c`insert into ayn.records (section, date, data, created_by, author, created_at, updated_at) values (${section}, ${d}, ${x.c.json(data)}, ${uid}, ${who}, ${t}, ${t}) returning id`;
  if (section === 'breaks') await x.c`insert into ayn.returns (record_id, updated) values (${id}, ${t})`;
  await x.audit(who, 'إضافة', { id, section, date: d, data });
  return { id, version: 1 };
});

route('PUT', 'records/(\\d+)', async (x, rid) => {
  const { u, body } = x, old = await getRecord(x, +rid), sec = old.section;
  let d = old.date, data: Data;
  if (sec === 'suggestions') {
    x.need('review');
    const sent = isObj(body.data) ? body.data : {}, full = { ...old.data };
    for (const k of ['status', 'reply']) if (k in sent) full[k] = sent[k];
    data = schema.clean(sec, full, true, x.sections[sec], old.data);
  } else {
    canDo(u, sec, 'edit');
    const day = u.can.has('add.' + sec) ? body.date : old.date;       // نقل السجل إلى يوم آخر لمن يضيف
    [d, data] = await cleanRecord(x, sec, { date: day, data: ownFields(x, sec, body.data, old.data) }, old.id, old.data);
  }
  if (body.version !== old.version) throw new Bad('عدّل شخص آخر هذا السجل قبلك. أغلق النافذة وافتح السجل من جديد', 409);
  await unlocked(x, sec, old.date, d);
  await x.c`update ayn.records set date = ${d}, data = ${x.c.json(data)}, updated_at = ${now()}, version = version + 1 where id = ${old.id}`;
  await x.audit(u.name, 'تعديل', { id: old.id, section: sec, before: old.data, after: data, date: [old.date, d] });
  return { id: old.id, version: old.version + 1 };
});

function mineOrAll(u: User, r: Rec) { if (!u.can.has('delall') && r.created_by !== u.id) throw new Bad('الحذف لمن أضاف السجل أو لهيئة السيطرة', 403); }
route('DELETE', 'records/(\\d+)', async (x, rid) => {
  const old = await getRecord(x, +rid);
  canDo(x.u, old.section, 'del'); mineOrAll(x.u, old);
  await unlocked(x, old.section, old.date);
  await x.c`update ayn.records set deleted = true where id = ${old.id}`;
  await x.audit(x.u.name, 'حذف', { id: old.id, section: old.section, data: old.data });
  return { undo: await toTrash(x, 'record', { id: old.id }) };
});

/* ---------- قوة الدفعة ----------
   تُحسب من جدول الطلاب. كل تغيير في الجدول يحفظ قوة يومه في ayn.strength، فتبقى للأيام السابقة قوتها كما كانت */
const approved = async (x: Ctx, d: string) => (await x.c`select 1 from ayn.approvals where date = ${d}`).length > 0;
async function strengthAt(x: Ctx, d: string, st?: Iterable<Student>): Promise<schema.Counts> {
  const live = async () => schema.countCompanies(st ?? (await students(x)).values());
  if (d >= today() && !await approved(x, d)) return live();
  const [r] = await x.c`select counts from ayn.strength where date <= ${d} order by date desc limit 1`;
  return r ? { ...schema.countCompanies([]), ...Object.fromEntries(Object.entries(r.counts).map(([k, n]) => [k, n ?? 0])) } : live();
}
const keepStrength = async (x: Ctx, d: string, counts: schema.Counts) => { await x.c`insert into ayn.strength values (${d}, ${x.c.json(counts)}, ${x.u.name}, ${now()}) on conflict (date) do update set counts = excluded.counts, by = excluded.by, at = excluded.at`; };
/** بعد كل تغيير في الطلاب. اليوم المعتمد لا يتغير، فيُحفظ لليوم الذي بعده */
async function rosterChanged(x: Ctx) {
  await keepStrength(x, await approved(x, today()) ? addDays(today(), 1) : today(), schema.countCompanies((await students(x)).values()));
  await x.bump();
}

route('GET', 'day', async x => {
  x.need('day', 'daily');
  const d = x.date('date', today()), recs = await load(x, d, d), day = stats.byDay(recs).get(d) || {}, st = await students(x), w = x.words;
  const [approval] = await x.c`select date, by, at, note from ayn.approvals where date = ${d}`;
  const counts = await strengthAt(x, d, st.values()), plans = d === today() ? await returnPlans(x) : [], shown = x.u.can.has('week') ? Object.keys(schema.SECTIONS) : readable(x.u);
  const on_break = (await load(x, addDays(d, -120), d, ['breaks'])).map(r => ({ r, until: addDays(r.date, r.data.days - 1), s: st.get(r.data.student_id) })).filter(b => b.until >= d)
    .map(({ r, until, s }) => ({ name: s?.name ?? '', number: s?.number ?? '', platoon: s?.platoon ?? '', injury: r.data.injury, cause: r.data.cause, until, id: r.id, hospital: r.data.hospital && addDays(r.date, r.data.hospital - 1) >= d ? addDays(r.date, r.data.hospital - 1) : '' }));
  return { partial: plans.filter(p => p.stage === 1 || p.stage === 2).length, date: d, records: await view(x, recs), approval: approval || null, missing: stats.missing(day).filter(k => shown.includes(k)),
    strength: Object.values(counts).reduce((a, b) => a + b, 0), on_break, schedule: x.get('schedule'), companies: { list: schema.COMPANIES, counts },
    indexes: schema.INDEXES.filter(([k]) => shown.includes(stats.sectionOf(k))).map(([k, l]) => ({ key: k, label: w[`i.${k}`] ?? l, value: stats.rnd(stats.index(k, day[stats.sectionOf(k)] || [], x.late)) })) };
});

route('GET', 'week', async x => {
  x.need('week');
  const { u, words: w } = x, d = x.date('start', today()), start = addDays(d, -weekday(d)), end = addDays(start, 6), out: Data = stats.week(await load(x, addDays(start, -120), end), start, today(), x.late);
  for (const r of out.rows) {
    r.label = w[`i.${r.key}`] ?? r.label;
    if (!mayRead(u, r.section)) r.why = null;                                    // يرى المستوى وعناصره دون سجلات القسم
  }
  out.lectures = mayRead(u, 'lectures') ? (await load(x, start, end, ['lectures'])).map(({ data: a }) => ({ title: a.title, lecturer: a.lecturer, impact: a.impact, before: a.before ?? null, after: a.after ?? null })) : [];
  const sug = await load(x, start, end, ['suggestions']);
  out.suggestions = { count: sug.length, done: sug.filter(r => ['معتمد', 'نُفذ'].includes(r.data.status)).length };
  out.locked = (await x.c`select date from ayn.approvals where date between ${start} and ${end} order by date`).map((r: Data) => r.date);
  out.approved = out.locked.length;
  return out;
});

route('GET', 'breakstats', async x => {
  x.need('breakstats', 'week');
  const a = x.date('from', addDays(today(), -55)), b = x.date('to', today());
  if (a > b) throw new Bad('تاريخ البداية بعد تاريخ النهاية');
  return stats.breakStats(await load(x, a, b), await students(x), a, b, today());
});

route('POST', 'approve', async x => {
  x.need('approve');
  const d = parseDate(x.body.date);
  if (d > today()) throw new Bad('لا يمكن اعتماد يوم لم يأتِ بعد');
  if ((await x.c`select 1 from ayn.approvals where date = ${d}`).length) throw new Bad('هذا اليوم معتمد مسبقًا', 409);
  const note = text(x.body.note, 'ملاحظة الاعتماد', 1000);
  await keepStrength(x, d, await strengthAt(x, d));       // قبل الاعتماد: قوة اليوم كما هي الآن
  await x.c`insert into ayn.approvals values (${d}, ${x.u.name}, ${now()}, ${note})`;
  await x.audit(x.u.name, 'اعتماد الإيجاز', { date: d, note });
  return {};
});
route('POST', 'unapprove', async x => {
  x.need('approve');
  const d = parseDate(x.body.date), why = text(x.body.note, 'سبب إلغاء الاعتماد', 500, true);
  await x.c`delete from ayn.approvals where date = ${d}`;
  if (d === today()) await rosterChanged(x);
  await x.audit(x.u.name, 'إلغاء اعتماد الإيجاز', { date: d, why });
  return {};
});

route('PUT', 'schedule', async x => {
  x.need('schedule');
  const { rows } = x.body;
  if (!Array.isArray(rows) || !rows.length || rows.length > 30) throw new Bad('أضف نوبة واحدة على الأقل');
  const out = rows.map(r => {
    if (!Array.isArray(r) || r.length !== 2 || typeof r[1] !== 'string' || !schema.TIME.test(r[1])) throw new Bad('حدد وقتًا لكل نوبة');
    return [text(r[0], 'اسم النوبة', 60, true), r[1]];
  });
  if (new Set(out.map(r => r[0])).size !== out.length) throw new Bad('يوجد اسم نوبة مكرر');
  await x.audit(x.u.name, 'تعديل جدول النوبات', { before: x.get('schedule'), after: out });
  await x.set('schedule', out); await x.bump();
  return {};
});

/* ---------- الطلاب والعودة للتدريب ---------- */
type Field = { key: string; label: string };
type Row = { id?: number; number: string; name: string; company: string; platoon: string; active: boolean; extra: Record<string, string> };
/** أعمدة أضافها المستخدم إلى جدول الطلاب، وقيمها في العمود extra. الرقم العسكري اختياري: كشف بلا أرقام يُحفظ بلا أرقام */
const extraFields = (x: Ctx) => x.get<Field[]>('student_fields', []);
const studentRow = (b: Data, keys: Map<string, Field>): Row => {
  const extra: Record<string, string> = {};
  if (b.extra !== undefined && !isObj(b.extra)) throw new Bad('بيانات الطالب غير صحيحة');
  for (const [k, v] of Object.entries(b.extra ?? {})) { const f = keys.get(k); if (!f) throw new Bad('تغيرت أعمدة الجدول. حدّث الصفحة ثم أعد المحاولة', 409); const t = text(v, f.label, 200); if (t) extra[f.key] = t; }
  return { number: text(b.number, 'الرقم', 30), name: text(b.name, 'الاسم', 120, true), company: text(b.company, 'السرية', 60), platoon: text(b.platoon, 'الفصيل', 60), active: b.active !== false, extra };
};
const allStudents = async (x: Ctx): Promise<(Row & { id: number })[]> => await x.c`select id, number, name, company, platoon, active, extra from ayn.students order by id for update`;
function cleanFields(list: any, old: Field[]): Field[] {
  if (!Array.isArray(list) || !list.every(isObj)) throw new Bad('أعمدة غير صحيحة');
  if (list.length > 30) throw new Bad('أقصى عدد للأعمدة المضافة 30');
  let n = Math.max(0, ...old.map(f => +f.key.slice(1)));
  const out = list.map((f: Data) => {
    if (f.key !== undefined && !old.some(o => o.key === f.key)) throw new Bad('تغيرت أعمدة الجدول. حدّث الصفحة ثم أعد المحاولة', 409);
    return { key: f.key ?? `x${++n}`, label: text(f.label, 'اسم العمود', 40, true) };
  }), names = [...out.map(f => f.label), 'الرقم العسكري', 'الاسم', 'السرية', 'الفصيل', 'مؤشر الخطر', 'الحالة'];
  if (new Set(out.map(f => f.key)).size !== out.length || new Set(names).size !== names.length) throw new Bad('يوجد عمود بالاسم نفسه');
  return out;
}
function uniqueNumbers(all: Iterable<Row>) {
  const seen = new Set<string>();
  for (const s of all) if (s.number) { if (seen.has(s.number)) throw new Bad(`الرقم ${s.number} مستخدم لطالب آخر`, 409); seen.add(s.number); }
}
/* قائمة مفرغة أولًا حتى لا يتعارض تبديل رقمين بين طالبين */
async function saveStudents(x: Ctx, list: Row[]) {
  if (!list.length) return;
  await x.c`update ayn.students set number = '' where id = any(${list.map(s => s.id!)})`;
  await x.c`update ayn.students s set number = t.number, name = t.name, company = t.company, platoon = t.platoon, active = t.active, extra = t.extra
    from jsonb_to_recordset(${x.c.json(list)}) as t(id int, number text, name text, company text, platoon text, active boolean, extra jsonb) where s.id = t.id`;
}
const rowsOf = (x: Ctx): Data[] => { const { rows } = x.body; if (!Array.isArray(rows) || !rows.length || rows.length > 3000 || !rows.every(isObj)) throw new Bad('لا توجد أسماء للحفظ'); return rows; };

/* استيراد: كل سطر طالب جديد، أو تحديث لمن طابقه المستخدم (id) أو طابق رقمه. الخانة الفارغة في الملف لا تمسح ما هو مسجل */
route('POST', 'students', async x => {
  x.need('roster');
  const rows = rowsOf(x), old = extraFields(x), added_ = x.body.fields ?? [];
  if (!Array.isArray(added_) || !added_.every(isObj)) throw new Bad('أعمدة غير صحيحة');
  const fields = added_.length ? cleanFields([...old, ...added_.map((f: Data) => ({ label: f.label }))], old) : old;
  const keys = new Map(old.map(f => [f.key, f])); added_.forEach((f: Data, i: number) => keys.set(String(f.id), fields[old.length + i]));
  const all: Row[] = await allStudents(x), byId = new Map(all.map(s => [s.id, s])), byNumber = new Map(all.filter(s => s.number).map(s => [s.number, s])), fresh: Row[] = [], changed = new Set<Row>();
  let updated = 0, skipped = 0;
  for (const b of rows) {
    const v = studentRow(b, keys), was = b.id != null ? byId.get(b.id) : v.number ? byNumber.get(v.number) : undefined;
    if (b.id != null && !was) throw new Bad('تغير جدول الطلاب قبل قليل. حدّث الصفحة ثم أعد المحاولة', 409);
    if (!was) { fresh.push(v); all.push(v); if (v.number) byNumber.set(v.number, v); }
    else if (x.body.update === true) {
      Object.assign(was, { number: v.number || was.number, name: v.name, company: v.company || was.company, platoon: v.platoon || was.platoon, active: true, extra: { ...was.extra, ...v.extra } });
      if (was.id) changed.add(was); updated++;
    } else skipped++;
  }
  uniqueNumbers(all);
  if (added_.length) await x.set('student_fields', fields);
  await saveStudents(x, [...changed]);
  if (fresh.length) await x.c`insert into ayn.students (number, name, company, platoon, extra) select number, name, company, platoon, extra from jsonb_to_recordset(${x.c.json(fresh)}) as t(number text, name text, company text, platoon text, extra jsonb)`;
  await rosterChanged(x);
  await x.audit(x.u.name, 'إضافة طلاب', { added: fresh.length, updated, skipped, ...(added_.length ? { columns: fields.slice(old.length).map(f => f.label) } : {}) });
  return { added: fresh.length, updated, skipped };
});
/* تعديل عدة طلاب دفعة واحدة من الجدول نفسه */
async function editStudents(x: Ctx, rows: Data[]) {
  const all = await allStudents(x), byId = new Map(all.map(s => [s.id, s])), keys = new Map(extraFields(x).map(f => [f.key, f])), changed: Row[] = [], log: Data[] = [];
  for (const b of rows) {
    const s = byId.get(b.id); if (!s) throw new Bad('الطالب غير موجود. حدّث الصفحة', 404);
    const before = { ...s }, { extra, ...v } = studentRow({ ...s, ...b, extra: b.extra ?? s.extra }, keys);
    Object.assign(s, v, { extra }); changed.push(s); log.push({ before, after: { ...s } });
  }
  uniqueNumbers(all);
  await saveStudents(x, changed); await rosterChanged(x);
  await x.audit(x.u.name, 'تعديل طالب', log.length === 1 ? log[0] : { count: log.length, changes: log.map(({ before, after }) => { const k = Object.keys(after).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k])); return { student: `${before.number} ${before.name}`.trim(), before: Object.fromEntries(k.map(k => [k, before[k]])), after: Object.fromEntries(k.map(k => [k, after[k]])) }; }) });
  return { updated: changed.length };
}
route('PUT', 'students', async x => { x.need('roster'); return editStudents(x, rowsOf(x)); });
route('PUT', 'students/(\\d+)', async (x, sid) => { x.need('roster'); await editStudents(x, [{ ...x.body, id: +sid }]); return {}; });
/* من له استراحات مسجلة لا يُحذف حتى لا يضيع سجله، ويصبح خارج القوة */
route('POST', 'students/delete', async x => {
  x.need('roster');
  const { ids } = x.body;
  if (!Array.isArray(ids) || !ids.length || ids.length > 3000 || !ids.every(Number.isInteger)) throw new Bad('حدد الطلاب أولًا');
  const used = new Set((await x.c`select distinct (data ->> 'student_id')::int as id from ayn.records where section = 'breaks' and (data ->> 'student_id')::int = any(${ids})`).map((r: Data) => r.id));
  const list = (await allStudents(x)).filter(s => ids.includes(s.id)), gone = list.filter(s => !used.has(s.id)), kept = list.filter(s => used.has(s.id));
  if (gone.length) await x.c`delete from ayn.students where id = any(${gone.map(s => s.id)})`;
  if (kept.length) await x.c`update ayn.students set active = false where id = any(${kept.map(s => s.id)})`;
  await rosterChanged(x);
  await x.audit(x.u.name, 'حذف طلاب', { deleted: gone.map(s => `${s.number} ${s.name}`.trim()), kept: kept.map(s => `${s.number} ${s.name}`.trim()) });
  return { deleted: gone.length, kept: kept.length, ...(list.length ? { undo: await toTrash(x, 'students', { gone, kept: kept.filter(s => s.active).map(s => s.id) }) } : {}) };
});
route('PUT', 'students/fields', async x => {
  x.need('roster');
  const old = extraFields(x), fields = cleanFields(x.body.fields, old), gone = old.map((f, at) => ({ ...f, at })).filter(o => !fields.some(f => f.key === o.key));
  const undo = gone.length ? await toTrash(x, 'fields', { gone, values: (await allStudents(x)).map(s => [s.id, Object.fromEntries(gone.filter(f => f.key in s.extra).map(f => [f.key, s.extra[f.key]]))]).filter(([, v]) => Object.keys(v).length) }) : undefined;
  for (const f of gone) await x.c`update ayn.students set extra = extra - ${f.key}::text where extra ? ${f.key}::text`;
  await x.set('student_fields', fields); await x.bump();
  await x.audit(x.u.name, 'تعديل أعمدة الطلاب', { before: old.map(f => f.label), after: fields.map(f => f.label) });
  return { fields, undo };
});

/** خطة واحدة لكل طالب، مرتبطة بآخر استراحة له. المكتملة تبقى ظاهرة 14 يومًا */
async function returnPlans(x: Ctx): Promise<Plan[]> {
  const day = today(), st = await students(x), last = new Map<number, Rec>(), logs = new Map<number, Data[]>(), out: Plan[] = [];
  const saved = new Map<number, Data>((await x.c`select record_id, stage, requested_by, request_note, updated from ayn.returns`).map((r: Data) => [r.record_id, r]));
  for (const r of await x.c`select id, record_id, at, who, action, stage, note from ayn.return_log order by id`) logs.set(r.record_id, [...(logs.get(r.record_id) || []), r]);
  for (const r of await load(x, '0000', day, ['breaks'])) last.set(r.data.student_id, r);
  for (const [sid, r] of last) {
    const s = st.get(sid), was = saved.get(r.id);
    if (!s?.active || !was && r.date < addDays(day, -30)) continue;
    const p = (was || { stage: 0, requested_by: '', request_note: '', updated: r.created_at }) as Pick<Plan, 'stage' | 'requested_by' | 'request_note' | 'updated'>;
    if (p.stage === 3 && p.updated.slice(0, 10) < addDays(day, -14)) continue;
    const until = addDays(r.date, r.data.days - 1);
    out.push({ ...p, record_id: r.id, student_id: sid, name: s.name, number: s.number, company: s.company, platoon: s.platoon, injury: r.data.injury, plan: r.data.plan ?? '', until, resting: until >= day, log: logs.get(r.id) || [] });
  }
  return out.sort((a, b) => +!a.requested_by - +!b.requested_by || cmp(a.until, b.until));
}
route('GET', 'returns', async x => { x.need('returns'); return returnPlans(x); });
route('POST', 'returns/(\\d+)', async (x, rid) => {
  x.need('supervise', 'request');
  const { action } = x.body, p = (await returnPlans(x)).find(p => p.record_id === +rid);
  if (!p) throw new Bad('الخطة غير موجودة، أو سُجلت للطالب استراحة أحدث', 404);
  if (x.body.stage !== p.stage) throw new Bad('تغيرت مرحلة الطالب قبل قليل. راجع الصفحة من جديد', 409);
  const note = text(x.body.note, 'الملاحظة', 500, action === 'back' || action === 'refuse');
  let stage = p.stage, by = '', byNote = '';
  if (action !== 'request' && !x.u.can.has('supervise')) throw new Bad('الموافقة على الانتقال من صلاحية المشرف', 403);
  if (action === 'request' || action === 'approve') {
    if (stage >= 3) throw new Bad('أكمل الطالب الخطة');
    if (p.resting) throw new Bad(`مدة الاستراحة مستمرة حتى ${p.until}. لا يبدأ التمرين قبل انتهائها`);
  }
  if (action === 'request') { x.need('request'); by = x.u.name; byNote = note; }
  else if (action === 'approve') stage++;
  else if (action === 'back') { if (!stage) throw new Bad('الطالب في المرحلة الأولى'); stage--; }
  else if (action !== 'refuse' || !p.requested_by) throw new Bad('إجراء غير معروف');
  const t = now();
  await x.c`insert into ayn.returns values (${p.record_id}, ${stage}, ${by}, ${byNote}, ${t}) on conflict (record_id) do update set stage = excluded.stage, requested_by = excluded.requested_by, request_note = excluded.request_note, updated = excluded.updated`;
  await x.c`insert into ayn.return_log (record_id, at, who, action, stage, note) values (${p.record_id}, ${t}, ${x.u.name}, ${action}, ${stage}, ${note})`;
  await x.audit(x.u.name, 'خطة العودة', { record: p.record_id, student: p.number, action, stage: schema.STAGES[stage], note });
  return {};
});

async function risks(x: Ctx, st: Map<number, Student>) {
  const day = today(), plans = new Map((await returnPlans(x)).map(p => [p.student_id, p]));
  return { plans, risk: stats.risk(await load(x, addDays(day, -60), day, ['breaks']), await load(x, addDays(day, -2), day, ['sports', 'rest']), st, plans, x.late) };
}
route('GET', 'people', async x => {
  x.need('students');
  const st = await students(x), { plans, risk } = await risks(x, st), extra = new Map((await x.c`select id, extra from ayn.students`).map((r: Data) => [r.id, r.extra]));
  return [...st.values()].sort((a, b) => cmp(a.number, b.number)).map(s => { const p = plans.get(s.id); return { ...s, extra: extra.get(s.id) ?? {}, risk: risk.get(s.id) || null, stage: p && p.stage < 3 ? p.stage : null, resting: !!p?.resting }; });
});
route('GET', 'people/(\\d+)', async (x, sid) => {
  x.need('students');
  const st = await students(x), student = st.get(+sid);
  if (!student) throw new Bad('الطالب غير موجود', 404);
  const { plans, risk } = await risks(x, st), recs = (await load(x, '0000', '9999', ['breaks'])).filter(r => r.data.student_id === student.id);
  const log = await x.c`select id, record_id, at, who, action, stage, note from ayn.return_log where record_id = any(${recs.map(r => r.id)}) order by id desc`;
  const [{ extra }] = await x.c`select extra from ayn.students where id = ${student.id}`;
  return { student: { ...student, extra }, risk: risk.get(student.id) || null, plan: plans.get(student.id) || null, breaks: (await view(x, recs)).reverse(), log };
});

/* ---------- إعدادات الموقع ---------- */
const LOGOS: Record<string, [string, string]> = { 'logo': ['تغيير الشعار', 'حذف الشعار'], 'print-logo': ['تغيير شعار الطباعة', 'حذف شعار الطباعة'] };
const pictures = new Map<string, string>();        // الشعار لا يتغير باسمه، فلا يُقرأ من المخزن مع كل طلب
async function brand(x: Ctx): Promise<Data> {
  const out: Data = { ...schema.BRAND, ...x.get('brand', {}) };
  for (const [k, key] of [['logo', 'logo'], ['print_logo', 'print-logo']]) {
    const p = x.get(key, null) as { file: string; type: string } | null;
    if (p && !pictures.has(p.file)) {
      if (pictures.size > 5) pictures.clear();
      const b = await x.store.get(p.file);
      let s = '';
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
      pictures.set(p.file, `data:${p.type};base64,${btoa(s)}`);
    }
    out[k] = p && pictures.get(p.file)!;
  }
  return out;
}
/** يرجع الإعداد إلى الأصل، وما كان مكتوبًا يبقى للتراجع مع ملفاته */
async function dropSettings(x: Ctx, ...which: string[]) {
  const was = Object.fromEntries(which.filter(k => x.get(k, null) !== null).map(k => [k, x.get(k)]));
  if (!Object.keys(was).length) return undefined;
  await x.unset(...which);
  return toTrash(x, 'settings', was, Object.keys(LOGOS).map(k => was[k]?.file).filter(Boolean));
}
route('GET', 'settings', async x => {
  x.need('admin');
  return { defaults: schema.wordDefaults(), words: x.words, list_defaults: schema.listDefaults(), lists: x.get('lists', {}), brand: await brand(x), brand_defaults: schema.BRAND };
});
const PARTS: Record<string, [(v: any) => Data, string]> = { words: [schema.cleanWords, 'تعديل كلمات الموقع'], lists: [schema.cleanLists, 'تعديل القوائم'], brand: [schema.cleanBrand, 'تعديل الهوية'] };
route('PUT', 'settings/(words|lists|brand)', async (x, part) => {
  x.need('admin');
  const [clean, title] = PARTS[part], after = clean(x.body.value), before = x.get(part, {});
  await x.set(part, after); await x.bump();
  await x.audit(x.u.name, title, { before, after });
  return {};
});
route('PUT', 'weekly', async x => {
  x.need('arrange');
  const { order, hidden } = x.body, all = schema.WEEK_BLOCKS;
  if (!Array.isArray(order) || !Array.isArray(hidden) || order.length !== all.length || !all.every(k => order.includes(k)) || !hidden.every(k => all.includes(k))) throw new Bad('ترتيب غير صحيح');
  await x.set('weekly', { order, hidden }); await x.bump();
  await x.audit(x.u.name, 'ترتيب التقرير الأسبوعي', { order, hidden });
  return {};
});
route('DELETE', '(logo|print-logo)', async (x, which) => {
  x.need('admin');
  const undo = await dropSettings(x, which); await x.bump();
  await x.audit(x.u.name, LOGOS[which][1]);
  return { undo };
});
/* يرجع الهوية والكلمات والقوائم والشعارين إلى الأصل. السجلات والحسابات والجدول لا تتأثر */
route('DELETE', 'settings', async x => {
  x.need('admin');
  const before = Object.fromEntries(['brand', 'words', 'lists'].map(k => [k, x.get(k, null)]));
  const undo = await dropSettings(x, ...Object.keys(before), ...Object.keys(LOGOS)); await x.bump();
  await x.audit(x.u.name, 'إرجاع كل الإعدادات', { before });
  return { undo };
});

route('POST', 'act-as', async x => {
  const role = x.body.role ?? null;
  if (role !== null && !(schema.SWITCH[x.u.real_role] || []).includes(role)) throw new Bad('لا يمكنك العمل بهذا الدور', 403);
  await x.c`update ayn.sessions set as_role = ${role} where token = ${x.u.token}`;
  await x.audit(x.u.real_name, 'تبديل الدور', role ? schema.ROLES[role].label : 'العودة إلى الحساب الأساسي');
  return {};
});

/* ---------- البحث ---------- */
const LETTERS: Record<string, string> = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ة': 'ه', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي' };
const fold = (s: any) => schema.latin(String(s).toLowerCase()).replace(/[\u064b-\u0652]/g, '').replace(/[أإآةىؤئ]/g, c => LETTERS[c]);
route('GET', 'search', async x => {
  x.need('search');
  const terms = fold(text(x.req.query.get('q'), 'البحث', 80)).split(/\s+/).filter(Boolean);
  if (!terms.length) return { students: [], records: [] };
  const hit = (s: string) => terms.every(t => s.includes(t)), st = await students(x), recs: Rec[] = [];
  const found = x.u.can.has('students') ? [...st.values()].filter(s => hit(fold(`${s.number} ${s.name} ${s.company} ${s.platoon}`)))
    .sort((a, b) => +(fold(a.number) !== terms[0]) - +(fold(b.number) !== terms[0]) || cmp(a.number, b.number)) : [];
  for (const r of (await load(x, addDays(today(), -400), addDays(today(), 60), readable(x.u))).reverse()) {
    if (recs.length >= 20) break;
    const name = r.section === 'breaks' ? st.get(r.data.student_id)?.name ?? '' : '';
    if (visible(x.u, r) && hit(fold([r.date, name, ...Object.values(r.data).filter(v => typeof v === 'string')].join(' ')))) recs.push(r);
  }
  return { students: found.slice(0, 8), records: await view(x, recs) };
});
route('GET', 'record/(\\d+)', async (x, rid) => (await view(x, [await getRecord(x, +rid)]))[0]);

/* ---------- الحسابات ---------- */
const userPerms = (r: Data) => r.perms && r.role !== 'admin' ? new Set<string>(r.perms) : schema.rolePerms(r.role);
function usernameOk(v: any) {
  v = text(v, 'اسم المستخدم', 40, true);
  if (!/^[\p{L}\p{N}_.-]{3,40}$/u.test(v)) throw new Bad('اسم المستخدم من 3 أحرف على الأقل: حروف وأرقام ونقطة وشرطة دون مسافات');
  return v;
}
async function usernameFree(x: Ctx, name: string, id = 0) {
  if ((await x.c`select 1 from ayn.users where lower(username) = lower(${name}) and id <> ${id}`).length) throw new Bad('اسم المستخدم مستخدم مسبقًا', 409);
}
const roleOk = (v: any): string => { if (!own(schema.ROLES, v)) throw new Bad('اختر الصلاحية'); return v; };
const asJson = (x: Ctx, v: any) => v === null ? null : x.c.json(v);
async function userOf(x: Ctx, id: string): Promise<Data> {
  const [r] = await x.c`select id, username, name, role, perms from ayn.users where id = ${+id}`;
  if (!r) throw new Bad('المستخدم غير موجود', 404);
  return r;
}
route('GET', 'users', async x => {
  x.need('admin');
  return (await x.c`select id, username, name, role, active::int as active, must_change::int as must_change, last_login, perms from ayn.users order by id`)
    .map((r: Data) => ({ ...r, custom: !!r.perms, perms: [...userPerms(r)].filter(p => p !== 'admin').sort() }));
});
route('POST', 'users', async x => {
  x.need('admin');
  const b = x.body, username = usernameOk(b.username), role = roleOk(b.role), perms = schema.cleanPerms(role, b.perms);
  await usernameFree(x, username);
  await x.c`insert into ayn.users (username, name, role, pw, must_change, perms) values (${username}, ${text(b.name, 'الاسم', 120, true)}, ${role}, ${await hashPw(strong(b.password, username))}, ${b.must_change !== false}, ${asJson(x, perms)})`;
  await x.audit(x.u.name, 'إضافة مستخدم', { username, role, perms });
  return {};
});
route('PUT', 'users/(\\d+)', async (x, uid) => {
  x.need('admin');
  const b = x.body, old = await userOf(x, uid), role = roleOk(b.role), active = b.active !== false;
  if (old.id === x.u.id && (role !== 'admin' || !active)) throw new Bad('لا يمكنك إيقاف حسابك أو خفض صلاحيتك بنفسك');
  const username = usernameOk(b.username || old.username);
  await usernameFree(x, username, old.id);
  /* بلا perms: يبقى التخصيص ما لم يتغير الدور */
  const perms = 'perms' in b ? schema.cleanPerms(role, b.perms) : role === old.role ? old.perms : null;
  await x.c`update ayn.users set username = ${username}, name = ${text(b.name, 'الاسم', 120, true)}, role = ${role}, active = ${active}, perms = ${asJson(x, perms)} where id = ${old.id}`;
  if (b.password) await x.c`update ayn.users set pw = ${await hashPw(strong(b.password, username))}, must_change = ${b.must_change !== false} where id = ${old.id}`;
  if (b.password || role !== old.role || !active) await x.c`delete from ayn.sessions where user_id = ${old.id} and token <> ${x.u.token}`;
  await x.bump();
  await x.audit(x.u.name, 'تعديل مستخدم', { username, was: old.username, role, perms: { before: old.perms, after: perms }, active, reset: !!b.password });
  return {};
});
route('DELETE', 'users/(\\d+)', async (x, uid) => {
  x.need('admin');
  const old = await userOf(x, uid);
  if (old.id === x.u.id) throw new Bad('لا يمكنك حذف حسابك بنفسك');
  const [row] = await x.c`select * from ayn.users where id = ${old.id}`, records = (await x.c`select id from ayn.records where created_by = ${old.id}`).map((r: Data) => r.id);
  await x.c`delete from ayn.users where id = ${old.id}`;       // جلساته تُحذف معه، وسجلاته تبقى باسمه
  await x.audit(x.u.name, 'حذف مستخدم', { username: old.username, name: old.name, role: old.role });
  return { undo: await toTrash(x, 'user', { row, records }) };
});
route('GET', 'audit', async x => {
  x.need('admin');
  const [{ ok }] = await x.c`select ayn.audit_ok() as ok`;
  return { ok, rows: await x.c`select id, at, who, action, detail from ayn.audit order by id desc limit 500` };
});
/* كل البيانات في ملف واحد، دون كلمات المرور ولا محتوى المرفقات */
route('GET', 'backup', async x => {
  x.need('admin');
  const out: Data = { at: now(), settings: { ...x.settings } };
  out.users = await x.c`select id, username, name, role, active, perms, last_login from ayn.users order by id`;
  for (const t of ['students', 'records', 'returns', 'return_log', 'approvals', 'acks', 'strength', 'files', 'audit']) out[t] = await x.c`select * from ${x.c('ayn.' + t)}`;
  return out;
});

route('POST', 'password', async x => {
  const [row] = await x.c`select username, pw from ayn.users where id = ${x.u.id}`;
  if (typeof x.body.old !== 'string' || !await checkPw(x.body.old.slice(0, 200), row.pw)) throw new Bad('كلمة المرور الحالية غير صحيحة');
  const fresh = strong(x.body.new, row.username);
  if (await checkPw(fresh, row.pw)) throw new Bad('اختر كلمة مرور مختلفة عن الحالية');
  await x.c`update ayn.users set pw = ${await hashPw(fresh)}, must_change = false where id = ${x.u.id}`;
  await x.c`delete from ayn.sessions where user_id = ${x.u.id} and token <> ${x.u.token}`;
  await x.audit(x.u.name, 'تغيير كلمة المرور');
  return {};
});
route('POST', 'logout', async x => {
  await x.c`delete from ayn.sessions where token = ${x.u.token}`;
  await x.audit(x.u.name, 'تسجيل خروج');
  return {};
});

route('DELETE', 'files/(\\d+)', async (x, fid) => {
  const [f] = await x.c`select id, record_id, name, stored, size from ayn.files where id = ${+fid}`;
  if (!f) throw new Bad('المرفق غير موجود', 404);
  const r = await getRecord(x, f.record_id);
  canDo(x.u, r.section, 'add', 'edit');
  await unlocked(x, r.section, r.date);
  mineOrAll(x.u, r);
  await x.c`delete from ayn.files where id = ${f.id}`;
  await x.audit(x.u.name, 'حذف مرفق', { record: r.id, name: f.name });
  return { undo: await toTrash(x, 'file', f, [f.stored]) };
});

/* ---------- التراجع عن الحذف ----------
   كل حذف يترك ما حُذف في ayn.trash، ويرجع رقمه (undo). يسترجعه من حذفه خلال 7 أيام إن بقيت له صلاحية الحذف */
async function toTrash(x: Ctx, kind: string, data: Data, stored: string[] = []): Promise<string> {
  const op = x.req.query.get('op') || crypto.randomUUID();
  await x.c`insert into ayn.trash (op, by, kind, data, stored) values (${op}, ${x.u.id}, ${kind}, ${x.c.json(data)}, ${stored})`;
  return op;
}
/** ما مضت مدته يُحذف نهائيًا. يُستدعى مع كل كتابة */
async function emptyTrash(x: Ctx) {
  const old: string[] = (await x.c`delete from ayn.trash where at < now() - interval '7 days' returning stored`).flatMap((r: Data) => r.stored);
  if (old.length) x.after = () => x.store.del(old);
}
const RESTORE: Record<string, (x: Ctx, data: Data) => Promise<any>> = {
  async record(x, { id }) {
    const [r] = await x.c`select id, section, date, data, created_by from ayn.records where id = ${id} and deleted`;
    if (!r) throw new Bad('السجل غير موجود', 404);
    canDo(x.u, r.section, 'del'); mineOrAll(x.u, r);
    await unlocked(x, r.section, r.date); await noTwin(x, r.section, r.date, r.data, r.id);
    await x.c`update ayn.records set deleted = false where id = ${id}`;
    return { id, section: r.section, data: r.data };
  },
  async file(x, f) {
    const r = await getRecord(x, f.record_id);
    canDo(x.u, r.section, 'add', 'edit'); mineOrAll(x.u, r);
    await unlocked(x, r.section, r.date);
    if ((await x.c`select count(*)::int n from ayn.files where record_id = ${r.id}`)[0].n >= 10) throw new Bad('الحد الأعلى 10 مرفقات لكل سجل', 409);
    await x.c`insert into ayn.files (id, record_id, name, stored, size) values (${f.id}, ${r.id}, ${f.name}, ${f.stored}, ${f.size})`;
    return { record: r.id, name: f.name };
  },
  async students(x, { gone, kept }) {
    x.need('roster');
    const all = await allStudents(x), keys = extraFields(x).map(f => f.key), back = gone.map((s: Data) => ({ ...s, extra: Object.fromEntries(Object.entries(s.extra).filter(([k]) => keys.includes(k))) }));
    uniqueNumbers([...all, ...back]);
    if (back.length) await x.c`insert into ayn.students (id, number, name, company, platoon, active, extra) select id, number, name, company, platoon, active, extra from jsonb_to_recordset(${x.c.json(back)}) as t(id int, number text, name text, company text, platoon text, active boolean, extra jsonb)`;
    if (kept.length) await x.c`update ayn.students set active = true where id = any(${kept})`;
    await rosterChanged(x);
    return { students: [...back, ...all.filter(s => kept.includes(s.id))].map(s => `${s.number} ${s.name}`.trim()) };
  },
  async fields(x, { gone, values }) {
    x.need('roster');
    const now_ = extraFields(x), list = [...now_], key: Record<string, string> = {};
    let n = Math.max(0, ...[...now_, ...gone].map((f: Data) => +f.key.slice(1)));
    /* قد يأخذ عمود جديد مفتاح المحذوف، فيُعطى المحذوف مفتاحًا آخر */
    for (const f of gone) { key[f.key] = now_.some(o => o.key === f.key) ? `x${++n}` : f.key; list.splice(f.at, 0, { key: key[f.key], label: f.label }); }
    await x.set('student_fields', cleanFields(list, list));
    const rows = values.map(([id, v]: [number, Data]) => ({ id, extra: Object.fromEntries(Object.entries(v).map(([k, t]) => [key[k], t])) }));
    if (rows.length) await x.c`update ayn.students s set extra = s.extra || t.extra from jsonb_to_recordset(${x.c.json(rows)}) as t(id int, extra jsonb) where s.id = t.id`;
    await x.bump();
    return { columns: gone.map((f: Data) => f.label) };
  },
  async user(x, { row, records }) {
    x.need('admin');
    await usernameFree(x, row.username);
    await x.c`insert into ayn.users (id, username, name, role, pw, active, must_change, last_login, perms) values (${row.id}, ${row.username}, ${row.name}, ${row.role}, ${row.pw}, ${row.active}, ${row.must_change}, ${row.last_login}, ${asJson(x, row.perms)})`;
    if (records.length) await x.c`update ayn.records set created_by = ${row.id} where id = any(${records}) and created_by is null`;
    return { username: row.username, name: row.name, role: row.role };
  },
  async settings(x, was) {
    x.need('admin');
    if (Object.keys(was).some(k => x.get(k, null) !== null)) throw new Bad('تغيرت الإعدادات بعد الحذف، فلم تُستبدل', 409);
    for (const [k, v] of Object.entries(was)) await x.set(k, v);
    await x.bump();
    return { settings: Object.keys(was) };
  },
};
route('POST', 'undo/([0-9a-f]{8}-[0-9a-f-]{27})', async (x, op) => {
  const [t] = await x.c`select kind, data from ayn.trash where op = ${op} and by = ${x.u.id}`;
  if (!t) throw new Bad('انتهت مدة التراجع عن هذا الحذف، أو استُرجع من قبل', 404);
  const what = await RESTORE[t.kind](x, t.data);
  await x.c`delete from ayn.trash where op = ${op}`;
  await x.audit(x.u.name, 'تراجع عن الحذف', what);
  return {};
});

/* ---------- الملفات ---------- */
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], JPG = [0xff, 0xd8, 0xff], ZIP = [0x50, 0x4b, 3, 4], OLE = [0xd0, 0xcf, 0x11, 0xe0];
const SNIFF: Record<string, number[]> = { pdf: [0x25, 0x50, 0x44, 0x46], png: PNG, jpg: JPG, jpeg: JPG, docx: ZIP, xlsx: ZIP, pptx: ZIP, doc: OLE, xls: OLE, ppt: OLE };
const starts = (b: Uint8Array, m: number[]) => m.every((v, i) => b[i] === v);

export function server(sql: any, store: Store) {
  /* الكتابة واحدة بعد الأخرى، فلا يتداخل تعديلان ولا يتفرع سجل التدقيق */
  const tx = <T>(write: boolean, req: Request_, fn: (x: Ctx) => Promise<T>): Promise<T> => sql.begin(write ? '' : 'isolation level repeatable read read only', async (c: any) => {
    if (write) await c`select pg_advisory_xact_lock(7262)`;
    return fn(await new Ctx(c, store, req).init());
  });

  /* عدد المحاولات خلال ربع ساعة. تُسجل المحاولة قبل فحصها حتى لا تمر محاولات متزامنة */
  async function attempt(...limits: [string, number][]) {
    await sql`delete from ayn.attempts where at < now() - interval '1 day'`;
    for (const [key, max] of limits) {
      const [{ n }] = await sql`with a as (insert into ayn.attempts (key) values (${key})) select count(*)::int n from ayn.attempts where key = ${key} and at > now() - interval '15 minutes'`;
      if (n >= max) throw new Bad('محاولات كثيرة. انتظر 15 دقيقة ثم أعد المحاولة', 429);
    }
  }
  const forget = (...keys: string[]) => sql`delete from ayn.attempts where key = any(${keys})`;

  async function userFor(x: Ctx): Promise<User | null> {
    if (!/^[0-9a-f]{64}$/.test(x.req.session)) return null;
    const hash = await sha(x.req.session);
    const [r] = await x.c`select u.id, u.username, u.name, u.role, u.must_change, u.perms, s.as_role from ayn.sessions s join ayn.users u on u.id = s.user_id where s.token = ${hash} and u.active and s.expires > now()`;
    if (!r) return null;
    const u: User = { id: r.id, username: r.username, name: r.name, real_name: r.name, role: r.role, real_role: r.role, must_change: r.must_change, token: hash, can: userPerms(r) };
    if (r.as_role && (schema.SWITCH[r.role] || []).includes(r.as_role)) {
      u.role = r.as_role; u.can = schema.rolePerms(r.as_role);
      u.name = `${r.name} (بدور ${x.words['r.' + r.as_role] ?? schema.ROLES[r.as_role].label})`;
    }
    return u;
  }
  /* من لم يختر البقاء داخلًا تتجدد مدته ما دام يستعمل الموقع */
  const touch = (u: User) => sql`update ayn.sessions set expires = now() + ${IDLE} * interval '1 second' where token = ${u.token} and not remember and expires < now() + ${IDLE - 5 * MINUTES} * interval '1 second'`;
  async function open(x: Ctx, userId: number, remember: boolean) {
    const t = token();
    await x.c`delete from ayn.sessions where expires < now()`;
    await x.c`insert into ayn.sessions (token, user_id, remember, expires) values (${await sha(t)}, ${userId}, ${remember}, now() + ${remember ? REMEMBER : IDLE} * interval '1 second')`;
    await x.c`update ayn.users set last_login = ${now()} where id = ${userId}`;
    return { token: t };
  }
  async function signed(x: Ctx) {
    const u = await userFor(x);
    if (!u) throw new Bad('انتهت الجلسة. سجّل الدخول من جديد', 401);
    if (u.must_change && !['/api/password', '/api/logout'].includes(x.req.path)) throw new Bad('غيّر كلمة المرور أولًا', 403);
    x.u = u;
  }

  /* جهاز انقطع اتصاله قبل وصول الرد يعيد الطلب نفسه برقم العملية نفسه (op)، فيأخذ الرد الأول ولا يتكرر الحفظ.
     لا يُحفظ مع الرقم صاحبه، لأن الاقتراح قد يكون بلا اسم */
  async function once<T>(x: Ctx, fn: () => Promise<T>): Promise<T> {
    const op = x.req.query.get('op');
    if (!op || x.req.method === 'GET') return fn();
    if (!/^[0-9a-f-]{36}$/.test(op)) throw new Bad('رقم العملية غير صحيح');
    const [was] = await x.c`select result from ayn.ops where op = ${op}`;
    if (was) return was.result;
    const out = await fn();
    await x.c`delete from ayn.ops where at < now() - interval '60 days'`;
    await x.c`insert into ayn.ops (op, result) values (${op}, ${x.c.json(out as any)})`;
    return out;
  }

  async function json(req: Request_): Promise<Data> {
    let b: any;
    try { b = JSON.parse(new TextDecoder().decode(await req.bytes(req.path.startsWith('/api/students') ? 4 * MB : MB)) || '{}'); } catch (e) { if (e instanceof Bad) throw e; }
    if (!isObj(b)) throw new Bad('بيانات غير صحيحة');
    return b;
  }

  const state = (req: Request_) => tx(false, req, async x => {
    const u = await userFor(x), [{ setup }] = await x.c`select not exists (select 1 from ayn.users) as setup`;
    return { setup, demo: false, trial: x.get('trial', false), brand: await brand(x),
      user: u && { id: u.id, username: u.username, name: u.name, role: u.role, real_role: u.real_role, must_change: u.must_change, switch: schema.SWITCH[u.real_role] || [] } };
  });

  async function login(req: Request_) {
    const b = await json(req), name = String(b.username ?? '').replace(/\p{Cc}/gu, '').trim().toLowerCase().slice(0, 40), keys = [`login:${name}:${req.ip}`, `login:${name}`];
    await attempt([keys[0], 8], [keys[1], 40], [`ip:${req.ip}`, 100]);
    const [row] = await sql`select id, name, pw from ayn.users where lower(username) = ${name} and active`, ok = await checkPw(String(b.password ?? '').slice(0, 200), row?.pw);
    const out = await tx(true, req, async x => {
      await x.audit(ok ? row.name : 'غير معروف', ok ? 'تسجيل دخول' : 'محاولة دخول فاشلة', ok ? '' : name);
      return ok ? open(x, row.id, b.remember === true) : null;
    });
    if (!out) throw new Bad('اسم المستخدم أو كلمة المرور غير صحيحة', 401);
    await forget(...keys);
    return out;
  }

  /* أول تشغيل: ينشئ مدير النظام حسابه برمز يُستعمل مرة واحدة، فلا يسبقه إليه زائر */
  async function setup(req: Request_) {
    const b = await json(req);
    await attempt([`setup:${req.ip}`, 10], ['setup', 50]);
    const username = usernameOk(b.username), name = text(b.name, 'الاسم', 120, true), pw = await hashPw(strong(b.password, username)), code = await sha(tidyPw(String(b.code ?? '')).toUpperCase());
    return tx(true, req, async x => {
      if ((await x.c`select 1 from ayn.users limit 1`).length) throw new Bad('أُنشئ حساب المدير من قبل. سجّل الدخول', 409);
      if (!(await x.c`select 1 from ayn.settings where key = 'setup' and value->>'hash' = ${code} and (value->>'until')::timestamptz > now()`).length) throw new Bad('رمز التفعيل غير صحيح أو انتهت مدته', 403);
      await x.unset('setup');
      const [{ id }] = await x.c`insert into ayn.users (username, name, role, pw) values (${username}, ${name}, 'admin', ${pw}) returning id`;
      if (x.get('trial', false) && !(await x.c`select 1 from ayn.records limit 1`).length) { await seed(x.c); await x.audit('النظام', 'توليد بيانات مختلقة للتجربة'); }
      await x.audit(name, 'إنشاء حساب مدير النظام', username);
      return open(x, id, true);
    });
  }

  async function upload(req: Request_, rid: number) {
    const name = text(req.filename, 'اسم الملف', 150, true).replace(/[\\/:*?"<>|\n\t]/g, '_'), ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
    if (!own(SNIFF, ext)) throw new Bad('الأنواع المسموحة: PDF وصور PNG وJPG وملفات Word وExcel وPowerPoint');
    const repeated = async (x: Ctx) => { await signed(x); const op = req.query.get('op'); return !!op && (await x.c`select 1 from ayn.ops where op = ${op}`).length > 0; };
    if (await tx(false, req, repeated)) return {};
    const check = async (x: Ctx) => {
      await signed(x);
      const { u } = x, r = await getRecord(x, rid);
      canDo(u, r.section, ...(r.section === 'suggestions' ? ['add', 'review'] : r.created_by === u.id ? ['add', 'edit'] : ['edit']));
      if (r.section === 'suggestions' && !u.can.has('review') && r.created_by !== u.id) throw new Bad('ليست لديك صلاحية لهذا الإجراء', 403);
      await unlocked(x, r.section, r.date);
      if ((await x.c`select count(*)::int n from ayn.files where record_id = ${rid}`)[0].n >= 10) throw new Bad('الحد الأعلى 10 مرفقات لكل سجل');
    };
    await tx(false, req, check);
    const data = await req.bytes(10 * MB), stored = token().slice(0, 32);
    if (!starts(data, SNIFF[ext])) throw new Bad('محتوى الملف لا يطابق نوعه');
    await store.put(stored, data);
    try {
      await tx(true, req, async x => {
        await check(x);
        await once(x, async () => {
          await x.c`insert into ayn.files (record_id, name, stored, size) values (${rid}, ${name}, ${stored}, ${data.length})`;
          await x.audit(x.u.name, 'إضافة مرفق', { record: rid, name });
          return {};
        });
      });
    } catch (e) { await store.del([stored]); throw e; }
    return {};
  }
  async function logoUpload(req: Request_, which: string) {
    const check = async (x: Ctx) => { await signed(x); x.need('admin'); };
    await tx(false, req, check);
    const data = await req.bytes(2 * MB), type = starts(data, PNG) ? 'image/png' : starts(data, JPG) ? 'image/jpeg' : null, file = token().slice(0, 32);
    if (!type) throw new Bad('الشعار يجب أن يكون صورة PNG أو JPG');
    await store.put(file, data);
    let old: string | undefined;
    try {
      await tx(true, req, async x => { await check(x); old = x.get(which)?.file; await x.set(which, { file, type }); await x.bump(); await x.audit(x.u.name, LOGOS[which][0]); });
    } catch (e) { await store.del([file]); throw e; }
    if (old) await store.del([old]);
    return {};
  }
  async function download(req: Request_, fid: number): Promise<Reply> {
    const f = await tx(false, req, async x => {
      await signed(x);
      const [f] = await x.c`select record_id, name, stored from ayn.files where id = ${fid}`;
      if (!f) throw new Bad('المرفق غير موجود', 404);
      await getRecord(x, f.record_id);
      return f;
    });
    return { status: 200, type: 'application/octet-stream', name: f.name, body: await store.get(f.stored) };
  }
  const exportCsv = (req: Request_, section: string): Promise<Reply> => tx(true, req, async x => {
    await signed(x); x.need('export');
    if (!mayRead(x.u, section)) throw new Bad('ليست لديك صلاحية الاطلاع على هذا القسم', 403);
    const a = x.date('from', addDays(today(), -30)), b = x.date('to', addDays(today(), 60)), sec = x.sections[section], rows = await view(x, await load(x, a, b, [section]));
    await x.audit(x.u.name, 'تصدير', { section, rows: rows.length });
    /* الفاصلة العليا تمنع Excel من تنفيذ نص يبدأ كمعادلة */
    const cell = (v: any) => { const s = String(v ?? ''); return /^[=+\-@\t]/.test(s) ? "'" + s : s; }, line = (vs: string[]) => vs.map(v => /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v).join(',') + '\r\n';
    const csv = line(['التاريخ', ...sec.fields.map(f => f.label), 'أضافه']) + rows.map((r: Data) => line([r.date, ...sec.fields.map(f => cell(f.type === 'student' ? `${r.student.number} ${r.student.name}`.trim() : r.data[f.key])), cell(r.author)])).join('');
    return { status: 200, type: 'text/csv; charset=utf-8', name: `${sec.label} ${a} إلى ${b}.csv`, body: new TextEncoder().encode('\ufeff' + csv) };
  });

  async function dispatch(req: Request_): Promise<Reply> {
    const { method, path } = req, ok = (body: any): Reply => ({ status: 200, body });
    if (method === 'GET' && path === '/api/state') return ok(await state(req));
    if (method === 'POST' && path === '/api/login') return ok(await login(req));
    if (method === 'POST' && path === '/api/setup') return ok(await setup(req));
    let m = /^\/api\/files\/(\d{1,9})$/.exec(path);
    if (m && method === 'POST') return ok(await upload(req, +m[1]));
    if (m && method === 'GET') return download(req, +m[1]);
    if (method === 'POST' && (m = /^\/api\/(logo|print-logo)$/.exec(path))) return ok(await logoUpload(req, m[1]));
    if (method === 'GET' && (m = /^\/api\/export\/(\w+)$/.exec(path))) return exportCsv(req, m[1]);
    for (const [verb, rx, fn] of ROUTES) if (verb === method && (m = rx.exec(path))) {
      const args = m.slice(1), write = method !== 'GET', body = write ? await json(req) : {};
      if (args.some(a => /^\d{10,}$/.test(a))) break;
      if (path === '/api/password') await attempt([`pw:${await sha(req.session)}`, 6]);
      let after: (() => Promise<void>) | null = null, me!: User;
      const out = await tx(write, req, async x => { await signed(x); x.body = body; me = x.u; if (write) { await emptyTrash(x); after = x.after; } return once(x, async () => { const r = await fn(x, ...args); after = x.after; return r; }); });
      if (after) await (after as () => Promise<void>)().catch(e => console.error('after', e));       // الحفظ تم، وملف زائد في المخزن لا يضر
      await touch(me);
      return ok(out);
    }
    throw new Bad('المسار غير موجود', 404);
  }
  return async (req: Request_): Promise<Reply> => {
    try { return await dispatch(req); } catch (e) {
      if (e instanceof Bad) return { status: e.code, body: { error: e.message } };
      console.error(e);
      return { status: 500, body: { error: 'حدث خطأ ولم يُحفظ شيء. أعد المحاولة' } };
    }
  };
}
