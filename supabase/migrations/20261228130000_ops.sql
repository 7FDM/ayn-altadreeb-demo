-- أرقام العمليات التي وصلت: تمنع تكرار التسجيل حين يعيد جهاز انقطع اتصاله إرسال الطلب نفسه. بلا صاحب، حتى لا تكشف صاحب اقتراح بلا اسم
create table ayn.ops (op uuid primary key, result jsonb not null, at timestamptz not null default now());
create index ops_at on ayn.ops (at);
alter table ayn.ops enable row level security;
