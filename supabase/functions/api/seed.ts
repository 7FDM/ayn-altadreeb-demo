/* بيانات مختلقة بالكامل لتجربة الموقع قبل بدء العمل الفعلي. تُولّد مرة واحدة عند إنشاء حساب المدير، ما دام الإعداد trial مفعلًا */
import { addDays, clean, DEFAULT_SCHEDULE, DEPT_SPORT, DEPT_TRAIN, K_MARCH, K_SPORT, today, weekday } from './schema.ts';
import type { Data } from './schema.ts';

export async function seed(c: any) {
  let state = 7;
  const random = () => { state = state + 0x6d2b79f5 | 0; let t = Math.imul(state ^ state >>> 15, 1 | state); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = <T>(xs: T[]) => xs[Math.floor(random() * xs.length)], int = (a: number, b: number) => a + Math.floor(random() * (b - a + 1)), chance = (p: number) => random() < p;
  const near = (mean: number, sd: number) => mean + sd * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()), rate = (mean: number, sd: number) => Math.max(1, Math.min(5, Math.round(near(mean, sd))));
  const day = today(), pad = (n: number) => String(n).padStart(2, '0');
  const students = Array.from({ length: 80 }, (_, i) => ({ number: String(1001 + i), name: `طالب تجريبي ${pad(i + 1)}`, company: i < 40 ? 'السرية الأولى' : 'السرية الثانية', platoon: `الفصيل ${['الأول', 'الثاني', 'الثالث', 'الرابع'][i % 4]}` }));
  const ids: number[] = (await c`insert into ayn.students (number, name, company, platoon) select number, name, company, platoon from jsonb_to_recordset(${c.json(students)}) as t(number text, name text, company text, platoon text) returning id`).map((r: Data) => r.id);

  const records: Data[] = [];
  const add = (section: string, date: string, data: Data, author = 'مدرب تجريبي') => records.push({ section, date, author, data: clean(section, data, true), at: `${date}T20:00:00` });
  const at = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`, LASTS: Record<string, number> = { 'الاستيقاظ': 20, 'ميز الفطور': 40, 'دخول التعليم': 15, 'خروج من التعليم': 15, 'ميز الغداء': 45, 'الحصة المسائية': 90, 'ميز العشاء': 40, 'نوبة النوم': 20 };
  const contents: Record<string, string> = { 'الاستيقاظ': 'إيقاظ الطلاب، ترتيب الأسرّة، النظافة الشخصية، صلاة الفجر', 'ميز الفطور': 'الاصطفاف، دخول الميز، الإفطار، تنظيف المكان', 'دخول التعليم': 'طابور الصباح، أخذ التمام، توزيع الفصول',
    'خروج من التعليم': 'أخذ التمام، تسليم الفصول، العودة إلى السكن', 'ميز الغداء': 'الاصطفاف، دخول الميز، الغداء، تنظيف المكان', 'الحصة المسائية': 'إحماء، حصة الرياضة، حصة المشاة، إطالات',
    'ميز العشاء': 'الاصطفاف، دخول الميز، العشاء، تنظيف المكان', 'نوبة النوم': 'تمام المساء، تفقد السكن، إطفاء الأنوار' };
  const weak: [number, string][] = [[4, 'إجهاد عظم الساق'], [11, 'شد عضلي'], [23, 'إصابة ركبة'], [38, 'التواء كاحل'], [52, 'ألم أسفل الظهر']], stress: boolean[] = [];
  for (let back = 62; back >= 0; back--) {
    const d = addDays(day, -back), wd = weekday(d), weekend = wd === 5 || wd === 6, prog = (62 - back) / 62, bad = chance(.34 - .14 * prog);
    stress.push(bad);
    for (const [type, planned] of DEFAULT_SCHEDULE) {
      if (weekend && ['دخول التعليم', 'خروج من التعليم', 'الحصة المسائية'].includes(type) || !back && planned > '13:10') continue;
      const m = +planned.slice(0, 2) * 60 + +planned.slice(3) + pick([0, 0, 1, 2, 3, 4]) + (bad && chance(.3) ? pick([4, 9, 18]) : 0), absent = int(0, 4);
      add('shifts', d, { type, planned, actual: at(m), ended: at(m + LASTS[type]), done: 'نُفذت', contents: contents[type], present: 80 - absent, absent, discipline: rate(3.3 + prog, .5), adaptation: rate(2.8 + 1.4 * prog, .5) });
    }
    for (const [meal, items, benefit_for] of [['الفطور', 'بيض، فول، خبز بر، حليب، تمر', 'طاقة تدوم حتى نهاية الحصص الصباحية'], ['الغداء', 'أرز، دجاج مشوي، سلطة، لبن', 'بروتين لبناء العضلات ونشويات لتعويض الطاقة'], ['العشاء', 'شوربة عدس، تونة، خبز، فاكهة', 'وجبة خفيفة تساعد على النوم والاستشفاء']]) {
      if (!back && meal === 'العشاء') continue;
      const low = bad && chance(.55);
      add('meals', d, { meal, items, safety: chance(.06) ? 'سليمة مع ملاحظة' : 'سليمة', enough: low ? chance(.15) ? 'ناقصة جدًا' : 'ناقصة' : 'كافية', benefit: rate(low ? 2.6 : 4, .5), benefit_for }, 'مشرف إعاشة تجريبي');
    }
    if (back) for (const [kind, start, plan, purpose] of [['نوم ليلي', '22:00', 390, 'استعادة النشاط والتركيز'], ['استشفاء عضلي', '17:30', 45, 'تخفيف الإجهاد بعد الرياضة']] as [string, string, number, string][]) {
      const act = bad && plan < 60 && chance(.5) ? 0 : Math.round(plan * (bad ? .35 + .4 * random() : .88 + .12 * random()));
      add('rest', d, { kind, start, planned_min: plan, actual_min: act, purpose, done: act ? act > plan * .85 ? 'نُفذت' : 'نُفذت جزئيًا' : 'لم تُنفذ', why_not: act < plan * .85 ? 'تمديد الحصة المسائية' : null });
    }
    if (weekend) add('open', d, { ...(wd === 5 ? { activity: 'سباحة', goal: 'استشفاء العضلات', plan: 'سباحة خفيفة 40 دقيقة ثم إطالات' } : { activity: 'النادي الطلابي', goal: 'تعارف الطلاب', plan: 'ألعاب جماعية وجلسة حرة' }),
      start: '16:00', end: '17:30', participants: int(45, 78), done: chance(.85) ? 'نُفذت' : 'نُفذت جزئيًا', benefit: rate(4, .6) });
    else {
      const hard = bad ? pick([8, 9]) : pick([5, 6, 6, 7, 7]);
      add('sports', d, { kind: K_SPORT, source: DEPT_SPORT, activity: pick(['جري 3 كم وتمارين جذع', 'تمارين ضغط وعقلة', 'تدريب دائري', 'جري متقطع']), minutes: 60, intensity: hard, performance: rate(2.9 + 1.2 * prog, .4), adaptation: rate(2.8 + 1.2 * prog, .4), fit: hard > 7 ? 'مرهق' : 'مناسب' }, 'مشرف رياضي تجريبي');
      add('sports', d, { kind: K_MARCH, source: DEPT_TRAIN, activity: pick(['المشية العسكرية والدوران', 'الوقوف والتحية', 'المشي بالخطوة السريعة']), minutes: 50, intensity: 4, performance: rate(2.7 + 1.5 * prog, .4), coordination: rate(2.6 + 1.5 * prog, .4), struggling: chance(.45) ? Math.max(0, Math.round(near(9 - 8 * prog, 1.5))) : 0 });
      if ([0, 2, 4].includes(wd)) {
        const before = int(42, 60), [title, content] = pick([['الانضباط العسكري', 'مفهوم الانضباط وأثره على الفرد والجماعة'], ['التغذية والتعافي', 'شرب الماء وتوزيع الوجبات وأهمية النوم'], ['الإسعافات الأولية', 'التعامل مع الإجهاد الحراري والشد العضلي'], ['إدارة الوقت', 'ترتيب اليوم بين التعليم والراحة'], ['السلامة في التدريب', 'الإحماء والإبلاغ المبكر عن الألم']]);
        add('lectures', d, { title, kind: chance(.4) ? 'داخلية تعليمية' : 'محاضرة', lecturer: pick(['محاضر تجريبي أ', 'محاضر تجريبي ب']), content, attendance: int(74, 80), minutes: 45, impact: rate(3.4 + .7 * prog, .6), before, after: before + int(12, 32) });
      }
    }
    const tired = stress.slice(-4, -1).filter(Boolean).length;
    for (let n = +chance(.25) + Array.from({ length: tired }, () => +chance(.5)).reduce((a, b) => a + b, 0); n > 0; n--) {
      const [who, injury] = chance(.4) ? pick(weak) : [int(1, 80), pick(['شد عضلي', 'شد عضلي', 'تقرحات القدم', 'التواء كاحل', 'نزلة أو مرض', 'إجهاد حراري'])] as [number, string];
      add('breaks', d, { student_id: ids[who - 1], injury, cause: injury === 'نزلة أو مرض' ? 'مرض' : pick(['إجهاد من الجدول الرياضي', 'إجهاد من الجدول الرياضي', 'نقص النوم والراحة', 'نقص الاحتياج الغذائي', 'ضعف لياقة الطالب']), days: pick([1, 2, 2, 3, 3, 5]), issued_by: 'العيادة' });
    }
  }
  for (const [back, kind, area, title, details, status, reply] of [
    [2, 'معضلة', 'الراحة والنوم', 'الحصة المسائية تأخذ من وقت الاستشفاء', 'تمتد الحصة أحيانًا إلى وقت الاستشفاء المقرر.', 'جديد', ''], [4, 'اقتراح', 'الإعاشة', 'وجبة خفيفة قبل الحصة المسائية', 'تمر وموز قبل الحصة بساعة.', 'قيد الدراسة', 'أُحيل إلى قسم الإعاشة.'],
    [9, 'توصية', 'الرياضة والمشاة', 'إحماء موحد عشر دقائق', 'توحيد الإحماء قبل كل حصة لتقليل الشد العضلي.', 'نُفذ', 'طُبق على جميع الفصائل.'], [15, 'اقتراح', 'الوقت المفتوح', 'بطولة كرة طائرة بين الفصائل', 'تزيد التعارف بين الطلاب.', 'معتمد', 'تبدأ الأسبوع القادم.'],
  ] as [number, ...string[]][]) add('suggestions', addDays(day, -back), { kind, area, title, details, status, reply }, 'بدون اسم');
  await c`insert into ayn.records (section, date, data, author, created_at, updated_at) select section, date, data, author, at, at from jsonb_to_recordset(${c.json(records)}) as t(section text, date text, data jsonb, author text, at text)`;

  /* خطة عودة لآخر استراحة لكل طالب */
  const last = new Map<number, [number, string]>(), returns: Data[] = [], log: Data[] = [], min = (a: string, b: string) => a < b ? a : b;
  for (const r of await c`select id, date, data from ayn.records where section = 'breaks' order by date, id`) last.set(r.data.student_id, [r.id, addDays(r.date, r.data.days - 1)]);
  for (const [record_id, end] of last.values()) {
    const gone = Math.round((Date.parse(day) - Date.parse(end)) / 86400000), stage = gone <= 0 ? 0 : gone <= 3 ? int(0, 1) : gone <= 16 ? int(1, 2) : 3, ask = gone > 0 && stage < 3 && chance(.5);
    returns.push({ record_id, stage, requested_by: ask ? 'مدرب تجريبي' : '', request_note: ask ? 'أدى المرحلة دون ألم' : '', updated: `${min(day, addDays(end, stage * 3))}T09:00:00` });
    for (let s = 1; s <= stage; s++) log.push({ record_id, at: `${min(day, addDays(end, s * 3))}T09:00:00`, stage: s });
  }
  await c`insert into ayn.returns select * from jsonb_to_recordset(${c.json(returns)}) as t(record_id int, stage int, requested_by text, request_note text, updated text)`;
  await c`insert into ayn.return_log (record_id, at, who, action, stage, note) select record_id, at, 'مشرف رياضي تجريبي', 'approve', stage, 'لا يوجد ألم أثناء الأداء' from jsonb_to_recordset(${c.json(log)}) as t(record_id int, at text, stage int)`;
  const approved = Array.from({ length: 58 }, (_, i) => addDays(day, -(i + 2)));
  await c`insert into ayn.approvals select d, 'ضابط سيطرة تجريبي', d || 'T21:00:00', '' from unnest(${approved}::text[]) as d`;
}
