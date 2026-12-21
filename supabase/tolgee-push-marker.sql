-- Adds the admin-only "pushed to Tolgee" marker.
-- This migration does not modify review_workspaces or stored project progress.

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

notify pgrst, 'reload schema';

select 'Tolgee push marker enabled without changing project progress' as result;
