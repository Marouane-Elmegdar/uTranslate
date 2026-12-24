-- uTranslate team dashboard and reviewer assignments.
-- Run once after the initial uTranslate Sync schema.

create table if not exists public.review_workspace_admin_status (
  workspace_id uuid primary key references public.review_workspaces(id) on delete cascade,
  pushed_to_tolgee boolean not null default false,
  pushed_to_tolgee_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.review_workspace_admin_status enable row level security;

drop policy if exists "Admins can view workspace admin status"
  on public.review_workspace_admin_status;
create policy "Admins can view workspace admin status"
on public.review_workspace_admin_status for select to authenticated
using (public.is_admin());

revoke all on table public.review_workspace_admin_status from anon;
grant select on table public.review_workspace_admin_status to authenticated;

create table if not exists public.review_workspace_members (
  workspace_id uuid not null references public.review_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists review_workspace_members_user_idx
  on public.review_workspace_members (user_id, workspace_id);

-- A Tolgee project/target pair has one shared team workspace. The name is part
-- of the identity check requested by the review workflow.
create unique index if not exists review_workspaces_team_identity_unique
  on public.review_workspaces (
    project_id,
    lower(coalesce(project_name, '')),
    target_language_tag
  );

create or replace function public.limit_workspace_reviewers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) >= 3
    from public.review_workspace_members
    where workspace_id = new.workspace_id
  ) then
    raise exception 'A workspace can have at most three assigned reviewers.';
  end if;
  return new;
end;
$$;

drop trigger if exists limit_workspace_reviewers_trigger
  on public.review_workspace_members;
create trigger limit_workspace_reviewers_trigger
before insert on public.review_workspace_members
for each row execute function public.limit_workspace_reviewers();

create or replace function public.assign_workspace_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.user_roles r
    where r.user_id = new.user_id and r.role = 'admin'
  ) then
    insert into public.review_workspace_members (workspace_id, user_id, assigned_by)
    values (new.id, new.user_id, new.user_id)
    on conflict (workspace_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists assign_workspace_creator_trigger
  on public.review_workspaces;
create trigger assign_workspace_creator_trigger
after insert on public.review_workspaces
for each row execute function public.assign_workspace_creator();

insert into public.review_workspace_members (workspace_id, user_id, assigned_by)
select w.id, w.user_id, w.user_id
from public.review_workspaces w
left join public.user_roles r on r.user_id = w.user_id
where coalesce(r.role, 'reviewer') <> 'admin'
on conflict (workspace_id, user_id) do nothing;

create or replace function public.is_workspace_member(workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.review_workspace_members m
    where m.workspace_id = workspace
      and m.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;

alter table public.review_workspace_members enable row level security;

drop policy if exists "Members can view their assignments"
  on public.review_workspace_members;
create policy "Members can view their assignments"
on public.review_workspace_members for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists "Admins can assign reviewers"
  on public.review_workspace_members;
create policy "Admins can assign reviewers"
on public.review_workspace_members for insert to authenticated
with check (public.is_admin());

drop policy if exists "Admins can remove reviewer assignments"
  on public.review_workspace_members;
create policy "Admins can remove reviewer assignments"
on public.review_workspace_members for delete to authenticated
using (public.is_admin());

revoke all on table public.review_workspace_members from anon;
grant select, insert, delete on table public.review_workspace_members to authenticated;

drop policy if exists "Users and admins can view workspaces"
  on public.review_workspaces;
drop policy if exists "Owners members and admins can view workspaces"
  on public.review_workspaces;
create policy "Owners members and admins can view workspaces"
on public.review_workspaces for select to authenticated
using (
  user_id = (select auth.uid())
  or public.is_workspace_member(id)
  or public.is_admin()
);

drop policy if exists "Users and admins can update workspaces"
  on public.review_workspaces;
drop policy if exists "Owners members and admins can update workspaces"
  on public.review_workspaces;
create policy "Owners members and admins can update workspaces"
on public.review_workspaces for update to authenticated
using (
  user_id = (select auth.uid())
  or public.is_workspace_member(id)
  or public.is_admin()
)
with check (
  user_id = (select auth.uid())
  or public.is_workspace_member(id)
  or public.is_admin()
);

-- The return shape now includes the read-only Tolgee push marker. PostgreSQL
-- requires the previous function to be dropped before changing OUT columns.
drop function if exists public.list_team_workspace_summaries();
create function public.list_team_workspace_summaries()
returns table (
  id uuid,
  user_id uuid,
  owner_display_name text,
  assigned_reviewers text,
  reviewer_count bigint,
  owner_is_current_user boolean,
  can_edit boolean,
  workspace_key text,
  project_id text,
  project_name text,
  base_language_tag text,
  target_language_tag text,
  workflow_mode text,
  total_entries integer,
  completed_entries integer,
  pending_entries integer,
  unable_to_translate_entries integer,
  unchecked_unchanged_entries integer,
  completion_percent numeric,
  ready_for_export boolean,
  pushed_to_tolgee boolean,
  sync_version bigint,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.id,
    w.user_id,
    coalesce(nullif(owner_profile.display_name, ''), 'Reviewer'),
    coalesce(member_list.names, 'No reviewers assigned'),
    coalesce(member_list.member_count, 0),
    w.user_id = (select auth.uid()),
    (
      public.is_workspace_member(w.id)
      or public.is_admin()
    ),
    w.workspace_key,
    w.project_id,
    w.project_name,
    w.base_language_tag,
    w.target_language_tag,
    w.workflow_mode,
    w.total_entries,
    w.completed_entries,
    w.pending_entries,
    w.unable_to_translate_entries,
    w.unchecked_unchanged_entries,
    w.completion_percent,
    w.ready_for_export,
    coalesce(admin_status.pushed_to_tolgee, false),
    w.sync_version,
    w.updated_at
  from public.review_workspaces w
  left join public.profiles owner_profile on owner_profile.id = w.user_id
  left join public.review_workspace_admin_status admin_status
    on admin_status.workspace_id = w.id
  left join lateral (
    select
      string_agg(
        coalesce(nullif(p.display_name, ''), 'Reviewer'),
        ', ' order by m.created_at
      ) as names,
      count(*) as member_count
    from public.review_workspace_members m
    left join public.profiles p on p.id = m.user_id
    where m.workspace_id = w.id
  ) member_list on true
  where (select auth.uid()) is not null
  order by w.updated_at desc;
$$;

revoke all on function public.list_team_workspace_summaries() from public;
grant execute on function public.list_team_workspace_summaries() to authenticated;

create or replace function public.set_workspace_tolgee_push_status(
  workspace uuid,
  pushed boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_status boolean;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can change the Tolgee push status.';
  end if;

  if not exists (
    select 1 from public.review_workspaces where id = workspace
  ) then
    raise exception 'Workspace not found.';
  end if;

  insert into public.review_workspace_admin_status (
    workspace_id,
    pushed_to_tolgee,
    pushed_to_tolgee_at,
    updated_by
  ) values (
    workspace,
    coalesce(pushed, false),
    case when coalesce(pushed, false) then now() else null end,
    (select auth.uid())
  )
  on conflict (workspace_id) do update
  set
    pushed_to_tolgee = excluded.pushed_to_tolgee,
    pushed_to_tolgee_at = excluded.pushed_to_tolgee_at,
    updated_by = excluded.updated_by
  returning pushed_to_tolgee into next_status;

  return next_status;
end;
$$;

revoke all on function public.set_workspace_tolgee_push_status(uuid, boolean)
  from public;
grant execute on function public.set_workspace_tolgee_push_status(uuid, boolean)
  to authenticated;

-- Make newly created tables and RPC functions immediately visible to PostgREST.
notify pgrst, 'reload schema';

select 'uTranslate team collaboration enabled' as result;
