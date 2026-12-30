-- Run once in Supabase SQL Editor after team-project-dashboard.sql, before
-- deploying the web update. Existing workspaces are left in their original format.
begin;

-- Uploads start unlinked. The parent write publishes every part in the same
-- transaction as the version check, summary and any reviewer assignments.
create table if not exists public.review_workspace_parts (
  id uuid primary key,
  workspace_id uuid references public.review_workspaces(id) on delete cascade,
  uploaded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  payload text not null check (octet_length(payload) between 1 and 262144)
);

create index if not exists review_workspace_parts_parent
  on public.review_workspace_parts (workspace_id);
create index if not exists review_workspace_parts_staged
  on public.review_workspace_parts (created_at) where workspace_id is null;

alter table public.review_workspace_parts enable row level security;
revoke all on public.review_workspace_parts from public, anon, authenticated;
grant insert (id, payload), select (id, workspace_id, payload)
  on public.review_workspace_parts to authenticated;

drop policy if exists "Stage own unpublished parts" on public.review_workspace_parts;
create policy "Stage own unpublished parts"
  on public.review_workspace_parts for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and workspace_id is null);

-- Only readers of the parent can retrieve its parts. The dashboard summary
-- alone does not confer access. Clients cannot update or delete published data.
drop policy if exists "Read published workspace parts" on public.review_workspace_parts;
create policy "Read published workspace parts"
  on public.review_workspace_parts for select to authenticated
  using (exists (
    select 1 from public.review_workspaces w
    where w.id = review_workspace_parts.workspace_id
  ));

create or replace function public.publish_review_workspace_parts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  manifest jsonb := new.workspace_data;
  ids uuid[];
  expected integer;
begin
  if manifest ->> 'storage' = 'utranslate-parts-v1' then
    select array_agg(part_id::uuid) into ids
    from jsonb_array_elements_text(manifest -> 'part_ids') as p(part_id);
    select sum((item ->> 'count')::integer) into expected
    from jsonb_array_elements(manifest -> 'groups') as g(item);
    if expected is null or expected < 1 or cardinality(ids) is distinct from expected then
      raise exception 'Incomplete workspace part list';
    end if;

    -- Reuse immutable parts from the same project. A staged part can only
    -- be claimed by its uploader. Never link parts from another workspace.
    update public.review_workspace_parts
    set workspace_id = new.id
    where id = any(ids) and workspace_id is null and uploaded_by = auth.uid();

    if (select count(*) from public.review_workspace_parts
        where workspace_id = new.id and id = any(ids)) <> expected then
      raise exception 'Missing, duplicate or inaccessible workspace parts';
    end if;
  elsif tg_op = 'INSERT' then
    return new;
  elsif old.workspace_data ->> 'storage' is distinct from 'utranslate-parts-v1' then
    return new;
  end if;

  -- Only retire superseded parts of this same workspace on successful save.
  delete from public.review_workspace_parts
    where workspace_id = new.id and (ids is null or not (id = any(ids)));
  -- Abandoned uploads and version conflicts never become visible projects.
  delete from public.review_workspace_parts
    where workspace_id is null and created_at < now() - interval '24 hours';
  return new;
end;
$$;

revoke all on function public.publish_review_workspace_parts() from public, anon, authenticated;
drop trigger if exists publish_review_workspace_parts on public.review_workspaces;
create trigger publish_review_workspace_parts
  after insert or update of workspace_data on public.review_workspaces
  for each row execute function public.publish_review_workspace_parts();

notify pgrst, 'reload schema';
commit;
