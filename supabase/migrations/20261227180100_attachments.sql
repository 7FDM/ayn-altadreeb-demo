-- مخزن المرفقات والشعارات: خاص، بلا أي سياسة وصول، فلا يقرؤه إلا خادم الموقع
insert into storage.buckets (id, name, public, file_size_limit) values ('attachments', 'attachments', false, 10485760) on conflict (id) do nothing;
