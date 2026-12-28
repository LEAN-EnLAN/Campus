-- Campus — the study plan and the notebook, for whoever uses an account.
--
-- Until now both lived only in a folder of the student's computer, so an account
-- opened on an emptier Campus than the one the demo shows. Two tables:
--
--   user_study   one document per student: goals, sittings, week and lessons;
--   user_files   the notebook: a row per folder, note or attached file.
--
-- A note is the same Markdown a folder holds, byte for byte (campus-editor: there is
-- one document model). An attachment keeps its bytes in the private `notes` bucket.
--
-- Apply BEFORE deploying a client that reads these.

-- --------------------------------------------------------------------------
-- 1. The study document
-- --------------------------------------------------------------------------
-- `version` is what makes two devices safe: a write names the version it read, and one
-- that lost the race reads again and repeats its change on top.

create table public.user_study (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null,
  version    bigint not null default 1,
  updated_at timestamptz not null default now(),
  constraint user_study_is_a_document check (jsonb_typeof(data) = 'object'),
  constraint user_study_size check (octet_length(data::text) <= 4194304)
);

alter table public.user_study enable row level security;

create policy "own study readable" on public.user_study
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own study insertable" on public.user_study
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own study updatable" on public.user_study
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own study deletable" on public.user_study
  for delete to authenticated using (user_id = (select auth.uid()));

-- --------------------------------------------------------------------------
-- 2. The notebook
-- --------------------------------------------------------------------------

create table public.user_files (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  path         text not null,
  kind         text not null check (kind in ('dir', 'note', 'file')),
  contents     text,
  storage_path text,
  mime_type    text,
  size_bytes   bigint not null default 0,
  -- Milliseconds, as a disk says them: what a save compares before it writes.
  modified_ms  bigint not null,
  -- Where a thing in `.campus/trash` was, so it can go back.
  trashed_from text,
  primary key (user_id, path),
  constraint user_files_path check (
    octet_length(path) between 1 and 1200
    and path !~ '(^|/)\.{0,2}(/|$)'
    and path !~ '[\\<>:"|?*]'
    and path !~ '[[:cntrl:]]'
  ),
  constraint user_files_payload check (
    case kind
      when 'dir' then contents is null and storage_path is null
      when 'note' then contents is not null and storage_path is null
        and octet_length(contents) <= 5242880
      else contents is null and storage_path is not null and mime_type is not null
        and storage_path like user_id::text || '/%' and storage_path not like '%..%'
        and size_bytes between 0 and 20971520
    end
  )
);

alter table public.user_files enable row level security;

create policy "own files readable" on public.user_files
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own files insertable" on public.user_files
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own files updatable" on public.user_files
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own files deletable" on public.user_files
  for delete to authenticated using (user_id = (select auth.uid()));

-- Supabase hands every new table to anon as well; RLS would answer nothing, and the
-- privilege goes too.
revoke all on table public.user_study, public.user_files from public, anon, authenticated;
grant select, insert, update, delete on table public.user_study, public.user_files
  to authenticated;
grant all on table public.user_study, public.user_files to service_role;

-- --------------------------------------------------------------------------
-- 3. What a folder does in one step, in one step
-- --------------------------------------------------------------------------
-- SECURITY INVOKER on purpose: the policies above are the only authority on whose row
-- it is. A refusal is one of the vault's own codes (`src/lib/vault/errors.ts`), as the
-- message; the client turns it into a sentence.

create function public.files_clock(after bigint)
returns bigint language sql volatile set search_path = '' as $$
  -- Never the same twice for one file, even for two saves in a millisecond.
  select greatest((extract(epoch from clock_timestamp()) * 1000)::bigint, coalesce(after, 0) + 1)
$$;

/* The folders above `p_path`, made if they are missing. */
create function public.files_parents(p_path text)
returns void language plpgsql set search_path = '' as $$
declare
  parts text[] := string_to_array(p_path, '/');
  parent text;
  found_kind text;
begin
  for i in 1 .. coalesce(array_length(parts, 1), 0) - 1 loop
    parent := array_to_string(parts[1:i], '/');
    insert into public.user_files (path, kind, modified_ms)
      values (parent, 'dir', public.files_clock(0))
      on conflict (user_id, path) do nothing;
    select f.kind into found_kind from public.user_files f
      where f.user_id = auth.uid() and f.path = parent;
    if found_kind is distinct from 'dir' then
      raise exception 'not_found';
    end if;
  end loop;
end $$;

create function public.files_mkdir(p_path text)
returns void language plpgsql set search_path = '' as $$
begin
  perform public.files_parents(p_path || '/x');
end $$;

/* `p_expected` is the version that was read; null is "there is nothing there". */
create function public.files_write_note(p_path text, p_contents text, p_expected bigint)
returns bigint language plpgsql set search_path = '' as $$
declare
  now_there public.user_files;
  written bigint;
begin
  select * into now_there from public.user_files f
    where f.user_id = auth.uid() and f.path = p_path for update;
  if not found then
    if p_expected is not null then
      raise exception 'conflict_missing';
    end if;
    perform public.files_parents(p_path);
    written := public.files_clock(0);
    begin
      insert into public.user_files (path, kind, contents, size_bytes, modified_ms)
        values (p_path, 'note', p_contents, octet_length(p_contents), written);
    exception when unique_violation then
      raise exception 'already_exists';
    end;
    return written;
  end if;
  if p_expected is null then
    raise exception 'already_exists';
  end if;
  if now_there.kind <> 'note' then
    raise exception 'not_text';
  end if;
  if now_there.modified_ms <> p_expected then
    raise exception 'conflict_changed';
  end if;
  written := public.files_clock(now_there.modified_ms);
  update public.user_files f
    set contents = p_contents, size_bytes = octet_length(p_contents), modified_ms = written
    where f.user_id = auth.uid() and f.path = p_path;
  return written;
end $$;

/* The attached file is in the bucket already; this is its place in the notebook. */
create function public.files_add(p_path text, p_storage_path text, p_mime text, p_size bigint)
returns bigint language plpgsql set search_path = '' as $$
declare
  written bigint := public.files_clock(0);
begin
  perform public.files_parents(p_path);
  insert into public.user_files (path, kind, storage_path, mime_type, size_bytes, modified_ms)
    values (p_path, 'file', p_storage_path, p_mime, p_size, written);
  return written;
exception when unique_violation then
  raise exception 'already_exists';
end $$;

/* A note, a file or a whole folder. Never over something. */
create function public.files_rename(p_from text, p_to text)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.user_files f
    where f.user_id = auth.uid() and f.path = p_from for update;
  if not found then
    raise exception 'not_found';
  end if;
  if starts_with(p_to, p_from || '/') then
    raise exception 'path_traversal';
  end if;
  if exists (select 1 from public.user_files f
             where f.user_id = auth.uid() and f.path = p_to) then
    raise exception 'destination_exists';
  end if;
  perform public.files_parents(p_to);
  update public.user_files f
    set path = p_to || substr(f.path, length(p_from) + 1), trashed_from = null
    where f.user_id = auth.uid()
      and (f.path = p_from or starts_with(f.path, p_from || '/'));
exception when unique_violation then
  raise exception 'destination_exists';
end $$;

/* Moved, never deleted. Answers where it is now, which is how "Deshacer" brings it back. */
create function public.files_trash(p_path text, p_name text)
returns text language plpgsql set search_path = '' as $$
declare
  going text := '.campus/trash/' || p_name;
begin
  perform public.files_rename(p_path, going);
  update public.user_files f set trashed_from = p_path
    where f.user_id = auth.uid() and f.path = going;
  return going;
end $$;

/* Many notes in one request: the index of the notebook reads them all once. */
create function public.files_read_notes(p_paths text[])
returns table (path text, kind text, contents text, modified_ms bigint)
language sql stable set search_path = '' as $$
  select f.path, f.kind, f.contents, f.modified_ms from public.user_files f
  where f.user_id = auth.uid() and f.path = any (p_paths)
$$;

revoke execute on function
  public.files_clock(bigint), public.files_parents(text), public.files_mkdir(text),
  public.files_write_note(text, text, bigint), public.files_add(text, text, text, bigint),
  public.files_rename(text, text), public.files_trash(text, text),
  public.files_read_notes(text[])
  from public, anon;
grant execute on function
  public.files_clock(bigint), public.files_parents(text), public.files_mkdir(text),
  public.files_write_note(text, text, bigint), public.files_add(text, text, text, bigint),
  public.files_rename(text, text), public.files_trash(text, text),
  public.files_read_notes(text[])
  to authenticated;

-- --------------------------------------------------------------------------
-- 4. What is attached to a note
-- --------------------------------------------------------------------------
-- Private, 20 MB each, one folder per student. A type outside the list arrives as
-- `application/octet-stream`: kept, and never served as something a browser would run.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'notes', 'notes', false, 20971520,
  array['image/*', 'audio/*', 'video/*', 'application/pdf', 'application/octet-stream']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "own attachments readable" on storage.objects for select to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own attachments insertable" on storage.objects for insert to authenticated
  with check (bucket_id = 'notes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own attachments deletable" on storage.objects for delete to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = (select auth.uid())::text);
