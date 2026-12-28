-- قوة كل سرية: ما يُكتب ليوم يبقى ساريًا حتى يُكتب غيره في يوم بعده
create table ayn.strength (
  date text collate "C" primary key check (date ~ '^\d{4}-\d\d-\d\d$'), counts jsonb not null, by text not null, at text not null);
alter table ayn.strength enable row level security;
