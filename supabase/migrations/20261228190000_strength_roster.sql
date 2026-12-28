-- القوة صارت تُحسب من جدول الطلاب: يُكتب عدد اليوم من الجدول مكان ما كُتب باليد، والسابق محفوظ في سجل التدقيق
insert into ayn.strength (date, counts, by, at)
select to_char(now() at time zone 'Asia/Riyadh', 'YYYY-MM-DD'), jsonb_build_object(
  'abubakr', count(*) filter (where company = 'أبو بكر'), 'omar', count(*) filter (where company = 'عمر بن الخطاب'), 'othman', count(*) filter (where company = 'عثمان بن عفان'),
  'other', count(*) filter (where company not in ('أبو بكر', 'عمر بن الخطاب', 'عثمان بن عفان'))), 'النظام', to_char(now() at time zone 'Asia/Riyadh', 'YYYY-MM-DD"T"HH24:MI:SS')
from ayn.students where active having count(*) > 0
on conflict (date) do update set counts = excluded.counts, by = excluded.by, at = excluded.at;
