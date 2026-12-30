/* تعريف الأقسام والحقول والأدوار والصلاحيات. التعديل هنا ينعكس على النماذج والتحقق معًا */

export type Field = { key: string; label: string; type: string; req?: boolean; list?: boolean; help?: string; options?: string[]; custom?: boolean; min?: number; max?: number; when?: [string, string]; review?: boolean };
export type Section = { label: string; icon: string; one: string; hint: string; fields: Field[] };

export const SECTIONS: Record<string, Section> = {
  shifts: { label: "النوبات والأنشطة", icon: "bugle", one: "نوبة",
    hint: "وقت الدخول والخروج من التعليم والميز والحصص المسائية، مع انضباط الطلاب وتأقلمهم.",
    fields: [
      { key: "type", label: "النوبة", type: "schedule", req: true, list: true },
      { key: "planned", label: "الوقت المقرر", type: "time", list: true },
      { key: "actual", label: "وقت البداية", type: "time", list: true, help: "مطلوب، إلا إذا لم تُنفذ النوبة" },
      { key: "ended", label: "وقت الانتهاء", type: "time", list: true, help: "اختياري. يظهر معه في التقرير متوسط وقت التنفيذ" },
      { key: "done", label: "التنفيذ", type: "select", options: ["نُفذت", "نُفذت جزئيًا", "لم تُنفذ"], list: true },
      { key: "contents", label: "مكونات النوبة", type: "long", help: "ما تتكون منه النوبة: الفقرات أو الأعمال التي نُفذت فيها" },
      { key: "present", label: "عدد الحاضرين", type: "int", min: 0, max: 5000, list: true },
      { key: "absent", label: "عدد الغائبين", type: "int", min: 0, max: 5000, list: true },
      { key: "discipline", label: "الانضباط", type: "rate", list: true },
      { key: "adaptation", label: "التأقلم", type: "rate", list: true },
      { key: "notes", label: "ملاحظات", type: "long" },
    ] },
  lectures: { label: "المحاضرات والداخليات", icon: "lecture", one: "محاضرة",
    hint: "ما ذُكر في المحاضرة ومن ألقاها وأثرها على الطالب.",
    fields: [
      { key: "title", label: "عنوان المحاضرة", type: "text", req: true, list: true },
      { key: "kind", label: "النوع", type: "select", custom: true, options: ["محاضرة", "داخلية تعليمية"], req: true, list: true },
      { key: "lecturer", label: "ألقاها", type: "text", req: true, list: true },
      { key: "content", label: "ما ذُكر في المحاضرة", type: "long", req: true },
      { key: "attendance", label: "عدد الحضور", type: "int", min: 0, max: 5000 },
      { key: "minutes", label: "المدة بالدقائق", type: "int", min: 1, max: 600 },
      { key: "impact", label: "الأثر على الطالب", type: "rate", req: true, list: true },
      { key: "before", label: "متوسط اختبار قصير قبلها %", type: "int", min: 0, max: 100, help: "اختياري: خمسة أسئلة سريعة تقيس الأثر بالأرقام" },
      { key: "after", label: "متوسط الاختبار بعدها %", type: "int", min: 0, max: 100 },
      { key: "notes", label: "ملاحظات", type: "long" },
    ] },
  meals: { label: "وجبات الإعاشة", icon: "meal", one: "وجبة",
    hint: "الوجبات المقدمة وسلامتها وكفايتها وفائدتها للطالب.",
    fields: [
      { key: "meal", label: "الوجبة", type: "select", custom: true, options: ["الفطور", "الغداء", "العشاء", "وجبة خفيفة"], req: true, list: true },
      { key: "items", label: "الأصناف المقدمة", type: "long", req: true, list: true },
      { key: "safety", label: "سلامة الأطعمة", type: "select", options: ["سليمة", "سليمة مع ملاحظة", "غير سليمة"], req: true, list: true },
      { key: "enough", label: "كفاية الكمية", type: "select", options: ["كافية", "ناقصة", "ناقصة جدًا"], req: true, list: true },
      { key: "benefit", label: "الفائدة الغذائية", type: "rate", req: true, list: true },
      { key: "benefit_for", label: "ما الفائدة للطالب", type: "text", help: "مثال: بروتين لبناء العضلات، نشويات للطاقة قبل التمرين" },
      { key: "inspector", label: "المشرف على الفحص", type: "text" },
      { key: "notes", label: "ملاحظات", type: "long" },
    ] },
  sports: { label: "الرياضة والمشاة", icon: "run", one: "حصة",
    hint: "تقارير الشؤون الرياضية وقسم التدريب: الأداء والتأقلم والتوافق الحركي العصبي.",
    fields: [
      { key: "kind", label: "نوع الحصة", type: "select", options: ["حصة رياضة", "حصة مشاة"], req: true, list: true },
      { key: "source", label: "الجهة", type: "select", custom: true, options: ["قسم الشؤون الرياضية", "قسم التدريب"], req: true, list: true },
      { key: "activity", label: "محتوى الحصة", type: "text", req: true, list: true },
      { key: "minutes", label: "المدة بالدقائق", type: "int", min: 1, max: 600 },
      { key: "intensity", label: "شدة الحصة (1 إلى 10)", type: "int", min: 1, max: 10, list: true, help: "1 خفيفة جدًا، 10 أقصى جهد" },
      { key: "performance", label: "أداء الطلاب", type: "rate", req: true, list: true },
      { key: "adaptation", label: "التأقلم مع الجدول", type: "rate" },
      { key: "fit", label: "هل الجدول مناسب", type: "select", options: ["مناسب", "مرهق", "أقل من المطلوب"], list: true },
      { key: "coordination", label: "التوافق الحركي العصبي", type: "rate", when: ["kind", "حصة مشاة"], list: true },
      { key: "struggling", label: "عدد من يجدون صعوبة بالتوافق", type: "int", min: 0, max: 5000, when: ["kind", "حصة مشاة"], help: "أي عدد أكبر من صفر يرسل تنبيهًا للشؤون الرياضية بمضاعفة التمارين التوافقية" },
      { key: "notes", label: "ملاحظات", type: "long" },
    ] },
  rest: { label: "نوبات الراحة", icon: "rest", one: "نوبة راحة",
    hint: "أوقات الراحة والاستشفاء المقررة، ومدتها وغرضها، وهل نُفذت.",
    fields: [
      { key: "kind", label: "نوع الراحة", type: "select", custom: true, options: ["راحة بين الحصص", "استشفاء عضلي", "نوم ليلي", "راحة ظهيرة"], req: true, list: true },
      { key: "start", label: "من", type: "time", list: true },
      { key: "planned_min", label: "المدة المقررة بالدقائق", type: "int", min: 1, max: 1440, req: true, list: true },
      { key: "done", label: "التنفيذ", type: "select", options: ["نُفذت", "نُفذت جزئيًا", "لم تُنفذ"], req: true, list: true },
      { key: "actual_min", label: "المدة الفعلية بالدقائق", type: "int", min: 0, max: 1440, req: true, list: true },
      { key: "purpose", label: "الغرض منها", type: "text", list: true },
      { key: "why_not", label: "سبب عدم التنفيذ أو النقص", type: "text" },
      { key: "notes", label: "ملاحظات", type: "long" },
    ] },
  open: { label: "الوقت المفتوح", icon: "open", one: "نشاط",
    hint: "المقرر في الوقت المفتوح: سباحة استشفائية، النادي الطلابي، وراحة الفكر.",
    fields: [
      { key: "activity", label: "النشاط", type: "select", custom: true, options: ["سباحة", "النادي الطلابي", "رياضة حرة", "تواصل مع الأهل", "وقت حر", "أخرى"], req: true, list: true },
      { key: "goal", label: "الغرض", type: "select", custom: true, options: ["استشفاء العضلات", "تعزيز اللياقة", "تعارف الطلاب", "راحة الفكر"], req: true, list: true },
      { key: "plan", label: "ما المقرر", type: "long", req: true },
      { key: "start", label: "من", type: "time", list: true },
      { key: "end", label: "إلى", type: "time", list: true },
      { key: "participants", label: "عدد المشاركين", type: "int", min: 0, max: 5000, list: true },
      { key: "done", label: "التنفيذ", type: "select", options: ["نُفذت", "نُفذت جزئيًا", "لم تُنفذ"], req: true, list: true },
      { key: "benefit", label: "الاستفادة", type: "rate", list: true },
      { key: "notes", label: "ملاحظات", type: "long" },
    ] },
  breaks: { label: "استراحات الطلبة", icon: "medical", one: "استراحة",
    hint: "من أخذ استراحة، وسببها ومدتها، لتفادي تكرار الإصابة.",
    fields: [
      { key: "student_id", label: "الطالب", type: "student", req: true, list: true },
      { key: "injury", label: "الإصابة أو الحالة", type: "select", options: ["شد عضلي", "التواء كاحل", "إصابة ركبة", "ألم أسفل الظهر", "إجهاد عظم الساق", "تقرحات القدم", "إجهاد حراري", "نزلة أو مرض", "أخرى"], custom: true, req: true, list: true },
      { key: "cause", label: "السبب المرجح", type: "select", options: ["ضعف لياقة الطالب", "إجهاد من الجدول الرياضي", "نقص الاحتياج الغذائي", "نقص النوم والراحة", "إصابة سابقة لم تكتمل معالجتها", "حادث عارض", "مرض", "غير محدد"], custom: true, req: true, list: true },
      { key: "days", label: "المدة بالأيام", type: "int", min: 1, max: 120, req: true, list: true },
      { key: "hospital", label: "أيام المستشفى", type: "int", min: 1, max: 120, list: true, help: "لمن دخل المستشفى. تُحسب من تاريخ الاستراحة، وتكون ضمن مدتها" },
      { key: "issued_by", label: "الجهة المانحة", type: "text", help: "مثال: العيادة" },
      { key: "plan", label: "خطة العودة للتدريب", type: "long" },
      { key: "notes", label: "ملاحظات", type: "long" },
    ] },
  suggestions: { label: "الاقتراحات والتوصيات", icon: "idea", one: "اقتراح",
    hint: "آراء هيئة السيطرة والطلبة، ومتابعة كل رأي حتى يُنفذ.",
    fields: [
      { key: "kind", label: "النوع", type: "select", custom: true, options: ["اقتراح", "معضلة", "توصية"], req: true, list: true },
      { key: "area", label: "يخص", type: "select", custom: true, options: ["التعليم والمحاضرات", "الإعاشة", "الرياضة والمشاة", "الراحة والنوم", "الوقت المفتوح", "الانضباط", "أخرى"], req: true, list: true },
      { key: "title", label: "العنوان", type: "text", req: true, list: true },
      { key: "details", label: "التفاصيل", type: "long", req: true },
      { key: "solution", label: "الحل المقترح", type: "long" },
      { key: "status", label: "الحالة", type: "select", options: ["جديد", "قيد الدراسة", "معتمد", "نُفذ", "غير مناسب"], review: true, list: true },
      { key: "reply", label: "رد هيئة السيطرة", type: "long", review: true },
    ] },
};

/* read ما يفتح سجلاته، write ما يسجل فيه */
export const ROLES: Record<string, { label: string; read: string[]; write: string[] }> = {
  admin: { label: "مدير النظام", read: ["shifts", "lectures", "meals", "sports", "rest", "open", "breaks", "suggestions"], write: ["shifts", "lectures", "meals", "sports", "rest", "open", "breaks", "suggestions"] },
  officer: { label: "ضابط التدريب", read: ["shifts", "lectures", "meals", "sports", "rest", "open", "breaks", "suggestions"], write: [] },
  manager: { label: "مدير قسم التدريب", read: ["shifts", "lectures", "meals", "sports", "rest", "open", "breaks", "suggestions"], write: ["shifts", "lectures", "rest", "open", "breaks", "suggestions"] },
  control: { label: "هيئة السيطرة", read: ["shifts", "rest", "open", "breaks", "suggestions"], write: ["shifts", "rest", "open", "breaks", "suggestions"] },
  training: { label: "قسم التدريب", read: ["shifts", "lectures", "rest", "open", "breaks", "suggestions"], write: ["shifts", "lectures", "rest", "open", "breaks", "suggestions"] },
  sports: { label: "الشؤون الرياضية", read: ["sports", "breaks", "suggestions"], write: ["sports", "suggestions"] },
  catering: { label: "قسم الإعاشة", read: ["meals", "suggestions"], write: ["meals", "suggestions"] },
  viewer: { label: "القيادة (اطلاع)", read: ["shifts", "breaks", "suggestions"], write: ["suggestions"] },
  student: { label: "طالب", read: ["suggestions"], write: ["suggestions"] },
};
/* العمل بدور آخر لمدير النظام وحده */
export const SWITCH: Record<string, string[]> = {"admin": ["catering", "control", "manager", "officer", "sports", "student", "training", "viewer"]};

/* الصلاحية: [المجموعة، الاسم، الأدوار التي تبدأ بها] */
export const PERMS: Record<string, [string, string, string[]]> = {
  day: ["ما يفتحه ويطّلع عليه", "التقرير اليومي", ["admin", "officer", "manager", "control", "training", "viewer"]],
  daily: ["ما يفتحه ويطّلع عليه", "تقرير النوبات اليومي", ["admin", "officer", "manager", "control", "training", "viewer"]],
  week: ["ما يفتحه ويطّلع عليه", "التقرير الأسبوعي", ["admin", "officer", "manager", "control", "viewer"]],
  breakstats: ["ما يفتحه ويطّلع عليه", "إحصائيات الاستراحات", ["admin", "manager", "control", "training", "sports", "viewer"]],
  browse: ["ما يفتحه ويطّلع عليه", "صفحات الأقسام", ["admin", "manager", "control", "training", "sports", "catering", "viewer", "student"]],
  search: ["ما يفتحه ويطّلع عليه", "البحث", ["admin", "manager", "control", "training", "sports", "catering", "viewer", "student"]],
  students: ["ما يفتحه ويطّلع عليه", "الطلاب وملفاتهم", ["admin", "manager", "control", "training", "sports", "viewer"]],
  returns: ["ما يفتحه ويطّلع عليه", "العودة للتدريب", ["admin", "manager", "control", "training", "sports", "viewer"]],
  alerts: ["ما يفتحه ويطّلع عليه", "التنبيهات", ["admin", "manager", "control", "training", "sports", "catering", "viewer"]],
  print: ["ما يفعله", "طباعة التقارير", ["admin", "officer", "manager", "control", "training", "sports", "viewer"]],
  export: ["ما يفعله", "تصدير السجلات إلى Excel", ["admin", "manager", "control", "training", "sports", "viewer"]],
  schedule: ["ما يفعله", "تعديل جدول النوبات", ["admin", "officer", "manager", "control", "training"]],
  roster: ["ما يفعله", "إضافة الطلاب وتعديل بياناتهم", ["admin", "manager", "control", "training"]],
  request: ["ما يفعله", "طلب انتقال الطالب بين مراحل العودة", ["manager", "training"]],
  supervise: ["ما يفعله", "الموافقة على مراحل العودة", ["admin", "control", "sports"]],
  act: ["ما يفعله", "تسجيل الإجراء المتخذ في التنبيه", ["admin", "manager", "control", "training", "sports", "catering"]],
  approve: ["ما يفعله", "اعتماد الإيجاز وإلغاء اعتماده", ["admin", "control"]],
  review: ["ما يفعله", "الرد على الاقتراحات", ["admin", "control"]],
  delall: ["ما يفعله", "حذف سجلات غيره في الأقسام التي يحذف فيها", ["admin", "control"]],
  arrange: ["ما يفعله", "ترتيب التقرير الأسبوعي", ["admin", "control"]],
};
export const MODES: Record<string, string> = {"read": "يطّلع", "add": "يضيف", "edit": "يعدل", "del": "يحذف سجلاته"};
/** السرايا الثلاث، وألوانها في app.css بالمفتاح نفسه */
export const COMPANIES: [string, string][] = [["abubakr", "أبو بكر"], ["omar", "عمر بن الخطاب"], ["othman", "عثمان بن عفان"]];
export const STAGES = ["راحة", "تمرين خفيف", "نصف حصة", "حصة كاملة"];
export const PAGES: Record<string, [string, string]> = {
  day: ["التقرير اليومي", ""],
  week: ["التقرير الأسبوعي", ""],
  daily: ["تقرير النوبات اليومي", ""],
  breakstats: ["إحصائيات الاستراحات", "لماذا تتكرر الاستراحات، ومن يحتاج خطة وقاية."],
  alerts: ["التنبيهات", "تستخرجها المنصة من السجلات، وكل موضوع في قسمه."],
  students: ["الطلاب", ""],
  returns: ["العودة للتدريب", "لا ينتقل الطالب من مرحلة إلى التي بعدها إلا بموافقة المشرف."],
  schedule: ["جدول النوبات", "النوبات التي تظهر كل يوم مرتبة حسب وقتها المقرر. التعديل لا يغير السجلات السابقة."],
};
export const INDEXES: [string, string][] = [["shifts", "انضباط النوبات"], ["lectures", "أثر المحاضرات"], ["meals", "جودة الإعاشة"], ["sports", "حصص الرياضة"], ["march", "حصص المشاة"], ["rest", "تنفيذ الراحة"], ["open", "الوقت المفتوح"]];
export const WEEK_BLOCKS: string[] = ["summary", "levels", "matrix", "trend", "breaks", "causes", "lectures"];
export const BRAND: Record<string, any> = {"name": "عين التدريب", "unit": "", "tagline": "متابعة نوبات الطلاب وإنجازهم خلال فترة الاستجداد، من أول نوبة في اليوم حتى الإيجاز الأسبوعي.", "primary": "#12343b", "accent": "#dba53c", "chart": "#257de0", "size": "normal", "head": "kufi", "late": 5, "rights": "جميع الحقوق محفوظة © 2026 | سالم عبدالوهاب الفدامه"};
export const DOORS: Record<string, string> = {"today": "اليوم", "reports": "التقارير", "people": "الطلاب", "admin": "الإدارة"};
export const DEFAULT_SCHEDULE: [string, string][] = [["الاستيقاظ", "04:30"], ["ميز الفطور", "06:00"], ["دخول التعليم", "07:00"], ["خروج من التعليم", "13:00"], ["ميز الغداء", "13:30"], ["الحصة المسائية", "16:00"], ["ميز العشاء", "19:00"], ["نوبة النوم", "22:00"]];
export const DEPT_SPORT = "قسم الشؤون الرياضية", DEPT_TRAIN = "قسم التدريب", K_SPORT = "حصة رياضة", K_MARCH = "حصة مشاة";
