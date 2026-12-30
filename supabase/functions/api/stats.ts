/* المؤشرات والإحصائيات. دوال صرفة تعمل على قوائم السجلات */
import { addDays, daysBetween, INDEXES, K_MARCH, K_SPORT, SECTIONS, STAGES, weekday } from './schema.ts';
import type { Data } from './schema.ts';

export type Rec = { id: number; section: string; date: string; data: Data; created_by: number | null; author: string; created_at: string; updated_at: string; version: number };
export type Student = { id: number; number: string; name: string; company: string; platoon: string; active: number };
type Students = Map<number, Student>;
type Item = [rec: Rec, score: number, weight: number, why: string];
type Part = [label: string, basis: string, items: Item[]];
type Day = Record<string, Rec[]>;

const GOOD = 70;          // حد المؤشر المقبول
const HARD = 8;           // شدة الحصة التي تُعد عالية

/* ---------- أدوات ---------- */
const mean = (xs: (number | null)[]) => { const v = xs.filter(x => x !== null) as number[]; return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
/* التقريب إلى الزوجي عند النصف، كما في النسخة السابقة، حتى تبقى الأرقام نفسها */
export const rnd = (x: number | null) => { if (x === null) return null; const f = Math.floor(x), d = x - f; return d > .5 || d === .5 && f % 2 ? f + 1 : f; };
const rnd1 = (x: number) => { const q = x * 4; return Number.isInteger(q) && q % 2 ? rnd(x * 10)! / 10 : +x.toFixed(1); };
function groupBy<K>(rows: Rec[], key: (r: Rec) => K) { const m = new Map<K, Rec[]>(); for (const r of rows) { const k = key(r); m.has(k) ? m.get(k)!.push(r) : m.set(k, [r]); } return m; }
/** الأكثر تكرارًا أولًا، والمتساوي بترتيب ظهوره */
function common(xs: string[]) { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }
const minutesWord = (n: number) => n >= 3 && n <= 10 ? 'دقائق' : 'دقيقة';
const range = (n: number) => [...Array(n).keys()];

export function delay(r: Data): number | null {
  if (!r.planned || !r.actual) return null;
  const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3), d = m(r.actual) - m(r.planned);
  return d > 720 ? d - 1440 : d < -720 ? d + 1440 : d;
}

const RATES = ['ضعيف', 'مقبول', 'جيد', 'جيد جدًا', 'ممتاز'];
const DONE_SCORE = { 'نُفذت': 100, 'نُفذت جزئيًا': 50, 'لم تُنفذ': 0 };
const NAME: Record<string, string> = { shifts: 'type', lectures: 'title', meals: 'meal', sports: 'activity', march: 'activity', rest: 'kind', open: 'activity' };
export const sectionOf = (key: string) => key === 'march' ? 'sports' : key;

/** الدرجة والسبب لتنفيذ النوبة في وقتها */
function onTime(r: Data, late: number): [number | null, string] {
  if (r.done === 'لم تُنفذ') return [0, 'لم تُنفذ'];
  const d = delay(r);
  if (d !== null && d > late) return [0, `تأخرت ${d} ${d <= 10 ? 'دقائق' : 'دقيقة'}`];
  if (r.done === 'نُفذت جزئيًا') return [50, 'نُفذت جزئيًا'];
  return [d === null ? null : 100, ''];
}

/** عناصر المؤشر، وهي متساوية الوزن. late: دقائق التأخير المسموحة */
function parts(key: string, recs: Rec[], late: number): Part[] {
  if (key === 'sports' || key === 'march') recs = recs.filter(r => r.data.kind === (key === 'sports' ? K_SPORT : K_MARCH));
  const rated = (k: string, label: string): Part => [label, 'متوسط التقييم: ممتاز 100، جيد جدًا 75، جيد 50، مقبول 25، ضعيف 0',
    recs.filter(r => r.data[k]).map(r => [r, (r.data[k] - 1) / 4 * 100, 1, `${label}: ${RATES[r.data[k] - 1]}`])];
  const picked = (k: string, label: string, score: Record<string, number>): Part => [label, Object.entries(score).map(([n, v]) => `${n} ${v}`).join('، '),
    recs.filter(r => Object.hasOwn(score, r.data[k] ?? '')).map(r => [r, score[r.data[k]], 1, `${label}: ${r.data[k]}`])];
  let out: Part[];
  if (key === 'shifts') {
    const timed = recs.map((r): [Rec, number | null, number, string] => { const [v, why] = onTime(r.data, late); return [r, v, 1, why]; }).filter((x): x is Item => x[1] !== null);
    out = [['التنفيذ في الوقت', `في الوقت أو بتأخر لا يزيد على ${late} ${minutesWord(late)} 100، نُفذت جزئيًا 50، متأخرة أو لم تُنفذ 0`, timed], rated('discipline', 'الانضباط'), rated('adaptation', 'التأقلم')];
  } else if (key === 'lectures') out = [rated('impact', 'الأثر على الطالب')];
  else if (key === 'meals') out = [picked('safety', 'السلامة', { 'سليمة': 100, 'سليمة مع ملاحظة': 60, 'غير سليمة': 0 }), picked('enough', 'الكفاية', { 'كافية': 100, 'ناقصة': 50, 'ناقصة جدًا': 0 }), rated('benefit', 'الفائدة الغذائية')];
  else if (key === 'sports') out = [rated('performance', 'الأداء'), rated('adaptation', 'التأقلم'), picked('fit', 'مناسبة الجدول', { 'مناسب': 100, 'أقل من المطلوب': 50, 'مرهق': 0 })];
  else if (key === 'march') out = [rated('performance', 'الأداء'), rated('coordination', 'التوافق الحركي')];
  else if (key === 'rest') out = [['الدقائق المنفذة', 'مجموع دقائق الراحة المنفذة من مجموع المقررة', recs.map(r => {
    const d = r.data;
    return [r, Math.min(d.actual_min, d.planned_min) / d.planned_min * 100, d.planned_min, `نُفذ ${d.actual_min} من ${d.planned_min} دقيقة` + (d.why_not ? `، السبب: ${d.why_not}` : '')];
  })]];
  else out = [picked('done', 'التنفيذ', DONE_SCORE), rated('benefit', 'الاستفادة')];
  return out.filter(p => p[2].length);
}
const weight = (items: Item[]) => items.reduce((s, [, , w]) => s + w, 0);
const score = (items: Item[]) => items.reduce((s, [, v, w]) => s + v * w, 0) / weight(items);

/** مؤشر من 0 إلى 100، أو null عند عدم وجود بيانات */
export const index = (key: string, recs: Rec[], late: number) => mean(parts(key, recs, late).map(p => score(p[2])));

/** مم يتكون المستوى، وكم نقطة خصم كل سجل. مجموع الخصم يساوي 100 ناقص المؤشر */
function explain(key: string, recs: Rec[], late: number) {
  const ps = parts(key, recs, late), why = new Map<number, { id: number; date: string; name: string; reasons: string[]; lost: number }>();
  for (const [, , items] of ps) {
    const total = weight(items) * ps.length;
    for (const [r, v, w, reason] of items) if (v < 100) {
      if (!why.has(r.id)) why.set(r.id, { id: r.id, date: r.date, name: r.data[NAME[key]] ?? '', reasons: [], lost: 0 });
      const x = why.get(r.id)!;
      x.reasons.push(reason); x.lost += (100 - v) * w / total;
    }
  }
  return { parts: ps.map(([label, basis, i]) => ({ label, basis, value: rnd(score(i)), lost: rnd1((100 - score(i)) / ps.length) })),
    why: [...why.values()].sort((a, b) => b.lost - a.lost || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map(x => ({ ...x, lost: rnd1(x.lost) })) };
}

export function byDay(recs: Rec[]): Map<string, Day> {
  const out = new Map<string, Day>();
  for (const r of recs) { if (!out.has(r.date)) out.set(r.date, {}); (out.get(r.date)![r.section] ||= []).push(r); }
  return out;
}
/* أعلى شدة في اليوم، لأن متوسط حصة شاقة مع حصة مشاة خفيفة يخفي الحِمل */
const intensity = (day?: Day): number | null => (day?.sports || []).reduce((m: number | null, r) => r.data.intensity ? Math.max(m ?? 0, r.data.intensity) : m, null);

/** أيام الاستراحة الواقعة فعلًا داخل الفترة حتى اليوم */
function lostDays(breaks: Rec[], start: string, end: string, today: string) {
  if (today < end) end = today;
  return breaks.reduce((n, b) => {
    const e = addDays(b.date, b.data.days - 1);
    return n + Math.max(0, daysBetween(b.date > start ? b.date : start, e < end ? e : end) + 1);
  }, 0);
}

/** recs: سجلات تسبق الأسبوع بما يكفي لثمانية أسابيع وتنتهي بنهايته */
export function week(recs: Rec[], start: string, today: string, late: number) {
  const days = byDay(recs), span = (s: string) => range(7).map(i => addDays(s, i));
  const pick = (s: string, sec: string) => span(s).flatMap(d => days.get(d)?.[sec] || []);
  const weeks = range(8).map(i => addDays(start, -7 * (7 - i))), before = addDays(start, -7);
  const rows = INDEXES.map(([key, label]) => {
    const sec = sectionOf(key), trend = weeks.map(w => rnd(index(key, pick(w, sec), late))), these = pick(start, sec);
    return { key, section: sec, label, value: trend[7], prev: trend[6], trend, count: these.length, ...explain(key, these, late) as { parts: any; why: any } };
  });
  const brk = recs.filter(r => r.section === 'breaks'), these = pick(start, 'breaks');
  return {
    daily: span(start).map(date => {
      const values = Object.fromEntries(INDEXES.map(([k]) => [k, rnd(index(k, days.get(date)?.[sectionOf(k)] || [], late))]));
      return { date, values, overall: rnd(mean(Object.values(values))), breaks: (days.get(date)?.breaks || []).length };
    }),
    start, end: addDays(start, 6), weeks, rows, overall: range(8).map(i => rnd(mean(rows.map(r => r.trend[i])))),
    breaks: { count: these.length, prev: pick(before, 'breaks').length, trend: weeks.map(w => pick(w, 'breaks').length),
      lost: lostDays(brk, start, addDays(start, 6), today), lost_prev: lostDays(brk, before, addDays(start, -1), today), causes: common(these.map(b => b.data.cause)) },
  };
}

export function breakStats(recs: Rec[], students: Students, start: string, end: string, today: string) {
  const brk = recs.filter(r => r.section === 'breaks' && r.date >= start && r.date <= end), per = groupBy(brk, b => b.data.student_id), all = [...students.values()];
  const none = 'بدون سرية', size = new Map(common(all.filter(s => s.active).map(s => s.company || none)));
  const top = [...per].filter(([, bs]) => bs.length > 1).map(([sid, bs]) => {
    const [injury, same] = common(bs.map(b => b.data.injury))[0], s = students.get(sid);
    return { student_id: sid, name: s?.name ?? 'محذوف', number: s?.number ?? '', platoon: [s?.company, s?.platoon].filter(Boolean).join(' '), count: bs.length, days: bs.reduce((n, b) => n + b.data.days, 0),
      injury, same, cause: common(bs.map(b => b.data.cause))[0][0], last: bs.reduce((m, b) => b.date > m ? b.date : m, '') };
  }).sort((a, b) => b.same - a.same || b.count - a.count || b.days - a.days);
  const trend = [];
  for (let w = addDays(start, -weekday(start)); w <= end; w = addDays(w, 7)) trend.push({ date: w, value: brk.filter(b => b.date >= w && b.date <= addDays(w, 6)).length });
  return { total: brk.length, students: per.size, repeated: top.length, lost: lostDays(brk, start, end, today), injuries: common(brk.map(b => b.data.injury)), causes: common(brk.map(b => b.data.cause)), top: top.slice(0, 30), trend,
    companies: all.some(s => s.company) ? common(brk.map(b => students.get(b.data.student_id)?.company || none)).map(([name, count]) => ({ name, count, size: size.get(name) || 0 })) : [] };
}

export type Plan = { record_id: number; stage: number; requested_by: string; request_note: string; updated: string; student_id: number; name: string; number: string; company: string; platoon: string;
  injury: string; plan: string; until: string; resting: boolean; log: Data[] };

/** مؤشر أولي لتنبيه المدرب، لا تشخيص. الأوزان تقديرية وتحتاج مراجعة مختص بعد تراكم البيانات.
    breaks: استراحات آخر 60 يومًا. recent: الرياضة والراحة في آخر 3 أيام */
export function risk(breaks: Rec[], recent: Rec[], students: Students, plans: Map<number, Plan>, late: number) {
  const load = [...byDay(recent).values()].map(intensity).filter(x => x !== null) as number[], rest = index('rest', recent.filter(r => r.section === 'rest'), late);
  const hard = load.some(x => x >= HARD), tired = rest !== null && rest < GOOD, per = groupBy(breaks, b => b.data.student_id);
  const out = new Map<number, { score: number; level: string; reasons: string[] }>();
  for (const [sid, s] of students) {
    if (!s.active) continue;
    const bs = per.get(sid) || [], reasons: string[] = [], plan = plans.get(sid);
    let n = 0;
    if (bs.length) {
      n += bs.length === 1 ? 20 : bs.length === 2 ? 40 : 55;
      reasons.push(`عدد استراحاته خلال 60 يومًا: ${bs.length}`);
      const [inj, times] = common(bs.map(b => b.data.injury))[0];
      if (times >= 2) { n += 15; reasons.push(`تكررت لديه «${inj}» (العدد: ${times})`); }
    }
    if (plan && plan.stage < 3) { n += 10; reasons.push(`لم يكمل خطة العودة: ${STAGES[plan.stage]}`); }
    if (hard) { n += 15; reasons.push('حِمل تدريبي عالٍ في آخر 3 أيام'); }
    if (tired) { n += 15; reasons.push(`راحة ناقصة في آخر 3 أيام (${rnd(rest)}%)`); }
    if (!bs.length && !plan) n = Math.min(n, 25);                             // الحِمل العام وحده لا يرفع كل الدفعة إلى الأصفر
    n = Math.min(n, 100);
    out.set(sid, { score: n, level: n >= 60 ? 'high' : n >= 30 ? 'medium' : 'low', reasons });
  }
  return out;
}

export const missing = (day: Day) => Object.keys(SECTIONS).filter(k => !['breaks', 'suggestions'].includes(k) && !day[k]?.length);
