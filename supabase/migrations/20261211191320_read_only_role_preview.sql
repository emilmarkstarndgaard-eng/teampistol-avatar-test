-- A preview never issues an Auth token. All synthetic rows are rolled back before returning.
create function tp_next.role_preview_read_snapshot()
returns jsonb language sql stable security definer set search_path=''
as $$
  select jsonb_build_object(
    'capabilities',(select to_jsonb(c) from tp_next.my_admin_capabilities() c),
    'coach_roster_count',(select count(*) from tp_next.my_coach_roster()),
    'managed_groups',(select coalesce(jsonb_agg(g.group_name order by g.group_name),'[]'::jsonb)
      from (select distinct group_name from tp_next.admin_group_roster()) g),
    'qualification_groups',(select coalesce(jsonb_agg(q.group_name order by q.group_name),'[]'::jsonb)
      from tp_next.qualification_coach_groups() q),
    'visible_activities',(select count(*) from tp_next.events),
    'visible_results',(select count(*) from tp_next.results),
    'visible_people',(select count(*) from tp_next.people)
  );
$$;

-- Evaluate table policies as the same database role used by signed-in users.
grant create on schema tp_next to authenticated;
alter function tp_next.role_preview_read_snapshot() owner to authenticated;
revoke create on schema tp_next from authenticated;
revoke all on function tp_next.role_preview_read_snapshot() from public,anon,authenticated;
grant execute on function tp_next.role_preview_read_snapshot() to postgres;

create function tp_next.role_preview_scopes()
returns table(id uuid,name text,kind text)
language sql stable security definer set search_path=''
as $$
  select g.id,g.name::text,'group' from tp_next.groups g
  join tp_next.organizations o on o.id=g.organization_id and o.active
  where g.active and tp_next.is_current_system_admin()
    and auth.jwt()->>'iss' = 'https://jclhpdsfyfdojeeptbfr.supabase.co/auth/v1'
  union all
  select o.id,o.name::text,'organization' from tp_next.organizations o
  where o.active and tp_next.is_current_system_admin()
    and auth.jwt()->>'iss' = 'https://jclhpdsfyfdojeeptbfr.supabase.co/auth/v1'
  order by 3,2,1;
$$;

create function tp_next.read_role_preview(p_role text,p_scope uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  synthetic_login uuid := gen_random_uuid();
  synthetic_person uuid;
  allowed_scope text;
  snapshot jsonb;
begin
  if tp_next.current_person_id() is null or tp_next.is_current_system_admin() is distinct from true
    or auth.jwt()->>'iss' is distinct from 'https://jclhpdsfyfdojeeptbfr.supabase.co/auth/v1' then
    raise exception 'Vis som kræver systemadministratoradgang.' using errcode='42501';
  end if;
  if p_role is null or p_role not in ('athlete','coach','guest_coach','group_admin','organization_admin') then
    raise exception 'Vælg en gyldig testrolle.';
  end if;
  allowed_scope := case when p_role='organization_admin' then 'organization' else 'group' end;
  if not exists(select from tp_next.role_preview_scopes() s where s.id=p_scope and s.kind=allowed_scope) then
    raise exception 'Vælg en aktiv gruppe eller organisation.';
  end if;
  begin
    insert into auth.users(id,banned_until) values(synthetic_login,'infinity'::timestamptz);
    insert into tp_next.people(full_name,status,auth_user_id)
      values('Vis som', 'active',synthetic_login) returning id into synthetic_person;
    if allowed_scope='organization' then
      insert into tp_next.organization_memberships(person_id,organization_id,status) values(synthetic_person,p_scope,'active');
      insert into tp_next.organization_role_grants(person_id,organization_id,role) values(synthetic_person,p_scope,p_role);
    else
      insert into tp_next.group_memberships(person_id,group_id,status) values(synthetic_person,p_scope,'active');
      insert into tp_next.group_role_grants(person_id,group_id,role) values(synthetic_person,p_scope,p_role);
    end if;
    perform set_config('request.jwt.claim.sub',synthetic_login::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',synthetic_login,'role','authenticated')::text,true);
    snapshot := tp_next.role_preview_read_snapshot();
    raise sqlstate 'PZ001';
  exception when sqlstate 'PZ001' then
    -- Roll back the synthetic account, memberships, role grants and claim settings.
    null;
  end;
  if snapshot is null then raise exception 'Testvisningen kunne ikke beregnes.'; end if;
  return snapshot;
end;
$$;

revoke all on function tp_next.role_preview_scopes(),tp_next.read_role_preview(text,uuid) from public,anon;
grant execute on function tp_next.role_preview_scopes(),tp_next.read_role_preview(text,uuid) to authenticated;
