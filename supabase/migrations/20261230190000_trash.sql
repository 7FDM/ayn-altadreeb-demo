-- ما حُذف يبقى هنا 7 أيام ليُسترجع بالتراجع، ثم يُحذف نهائيًا مع ملفاته. op رقم عملية الحذف، وby من حذف، وstored ملفاته في المخزن
create table ayn.trash (
  op uuid primary key, by int not null, at timestamptz not null default now(), kind text not null, data jsonb not null, stored text[] not null default '{}');
create index trash_at on ayn.trash (at);
alter table ayn.trash enable row level security;
