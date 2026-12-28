-- أعمدة يضيفها المستخدم إلى جدول الطلاب (أسماؤها في ayn.settings بالمفتاح student_fields)، وطلاب بلا رقم عسكري حتى يصل رقمهم
alter table ayn.students add column extra jsonb not null default '{}';
alter table ayn.students drop constraint students_number_key;
create unique index students_number on ayn.students (number) where number <> '';
