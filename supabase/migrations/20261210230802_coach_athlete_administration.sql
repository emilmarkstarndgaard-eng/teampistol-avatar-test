create function tp_next.coach_athlete_groups()
returns table(group_id uuid, group_name text, organization_id uuid)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name::text, g.organization_id
  from tp_next.groups g
  join tp_next.organizations o on o.id = g.organization_id
  join tp_next.group_memberships m on m.group_id = g.id
  join tp_next.group_role_grants r on r.person_id = m.person_id and r.group_id = m.group_id
  where g.active and o.active and m.status = 'active'
    and m.person_id = tp_next.current_person_id() and r.role = 'coach'
  order by g.name, g.id;
$$;

create function tp_next.coach_athlete_directory(p_group_id uuid)
returns table(person_id uuid, full_name text, can_attach boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name::text, target.person_id is null
  from tp_next.coach_athlete_groups() allowed
  join tp_next.groups source on source.organization_id = allowed.organization_id and source.active
  join tp_next.group_memberships m on m.group_id = source.id and m.status = 'active'
  join tp_next.group_role_grants r on r.person_id = m.person_id and r.group_id = m.group_id
  join tp_next.people p on p.id = m.person_id and p.status = 'active'
  left join tp_next.group_memberships target on target.group_id = allowed.group_id and target.person_id = p.id
  where allowed.group_id = p_group_id and r.role = 'athlete'
  group by p.id, p.full_name, target.person_id
  order by p.full_name, p.id;
$$;

create function tp_next.coach_attach_athlete(p_group_id uuid, p_person_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from tp_next.coach_athlete_directory(p_group_id) d
    where d.person_id = p_person_id and d.can_attach
  ) then
    raise exception 'Skytten kan ikke tilføjes til gruppen.' using errcode = '42501';
  end if;

  insert into tp_next.group_memberships (person_id, group_id, status)
  values (p_person_id, p_group_id, 'active');
  insert into tp_next.group_role_grants (person_id, group_id, role)
  values (p_person_id, p_group_id, 'athlete');
  insert into tp_next.access_audit_log
    (actor_person_id, action, target_type, target_id, person_id, group_id, details)
  values
    (tp_next.current_person_id(), 'coach_athlete_attached', 'person', p_person_id,
     p_person_id, p_group_id, jsonb_build_object('role', 'athlete'));
end;
$$;

revoke all on function tp_next.coach_athlete_groups(), tp_next.coach_athlete_directory(uuid),
  tp_next.coach_attach_athlete(uuid, uuid) from public, anon;
grant execute on function tp_next.coach_athlete_groups(), tp_next.coach_athlete_directory(uuid),
  tp_next.coach_attach_athlete(uuid, uuid) to authenticated;

create or replace function tp_next.my_admin_capabilities()
returns table(can_manage_organizations boolean, can_manage_groups boolean,
  can_manage_coaches boolean, can_manage_guest_coaches boolean,
  can_create_athletes boolean, can_invite_users boolean)
language sql stable security definer set search_path = ''
as $$
  with access as (
    select coalesce(tp_next.is_current_system_admin(), false) as system_admin,
      exists (
        select 1 from tp_next.organizations o
        where o.active and tp_next.has_active_organization_role(o.id, 'organization_admin')
      ) as org_admin,
      exists (
        select 1 from tp_next.groups g
        join tp_next.organizations o on o.id = g.organization_id
        join tp_next.group_memberships m on m.group_id = g.id
        join tp_next.group_role_grants r on r.person_id = m.person_id and r.group_id = m.group_id
        where g.active and o.active and m.status = 'active'
          and m.person_id = tp_next.current_person_id() and r.role = 'group_admin'
      ) as group_admin,
      exists (select 1 from tp_next.coach_athlete_groups()) as coach
  )
  select system_admin, system_admin or org_admin, system_admin or group_admin,
    system_admin or group_admin, system_admin or group_admin or coach,
    system_admin or group_admin or coach
  from access;
$$;

CREATE OR REPLACE FUNCTION tp_next.admin_group_person_candidates(p_group_id uuid)
 RETURNS TABLE(person_id uuid, full_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select p.id,p.full_name::text from tp_next.groups g join tp_next.organizations o on o.id=g.organization_id join tp_next.organization_memberships m on m.organization_id=o.id join tp_next.people p on p.id=m.person_id
where g.id=p_group_id and g.active and o.active and p.status='active' and m.status='active' and m.revoked_at is null and (m.valid_from is null or m.valid_from<=current_date) and (m.valid_until is null or m.valid_until>=current_date) and tp_next.current_person_id() is not null and (tp_next.is_current_system_admin() or exists(select 1 from tp_next.group_memberships a join tp_next.group_role_grants r using(person_id,group_id) where a.group_id=g.id and a.person_id=tp_next.current_person_id() and a.status='active' and r.role='group_admin')) and not exists(select 1 from tp_next.group_memberships x where x.group_id=g.id and x.person_id=p.id) order by p.full_name
$function$;

CREATE OR REPLACE FUNCTION tp_next.admin_group_roster()
 RETURNS TABLE(group_id uuid, group_name text, person_id uuid, full_name text, person_status text, membership_status text, roles text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select g.id,g.name::text,p.id,p.full_name::text,p.status::text,m.status::text,coalesce(array(select r.role::text from tp_next.group_role_grants r where r.group_id=g.id and r.person_id=p.id order by r.role),array[]::text[])
from tp_next.groups g left join tp_next.group_memberships m on m.group_id=g.id left join tp_next.people p on p.id=m.person_id
where g.active and exists(select 1 from tp_next.organizations o where o.id=g.organization_id and o.active) and tp_next.current_person_id() is not null and (tp_next.is_current_system_admin() or exists(select 1 from tp_next.group_memberships a join tp_next.group_role_grants b on b.group_id=a.group_id and b.person_id=a.person_id where a.group_id=g.id and a.person_id=tp_next.current_person_id() and a.status='active' and b.role='group_admin'))
order by g.name,p.full_name
$function$;

CREATE OR REPLACE FUNCTION tp_next.admin_set_group_admin(p_group_id uuid, p_person_id uuid, p_allow boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid;
  v_org_id uuid;
  v_changed integer;
begin
  v_actor := tp_next.current_person_id();
  if v_actor is null then
    raise exception 'Login required' using errcode = '42501';
  end if;
  if p_group_id is null or p_person_id is null or p_allow is null then
    raise exception 'Invalid input';
  end if;

  select g.organization_id into v_org_id
  from tp_next.groups g
  where g.id = p_group_id and g.active = true and exists(select 1 from tp_next.organizations o where o.id=g.organization_id and o.active);

  if v_org_id is null then
    raise exception 'Active group not found';
  end if;

  if not tp_next.is_current_system_admin()
     and not tp_next.has_active_organization_role(v_org_id, 'organization_admin')
     and not exists (
       select 1 from tp_next.group_memberships gm
       join tp_next.group_role_grants gr on gr.person_id=gm.person_id and gr.group_id=gm.group_id
       where gm.person_id=v_actor and gm.group_id=p_group_id and gm.status='active' and gr.role='group_admin'
     ) then
    raise exception 'Not authorized to manage this group'
      using errcode = '42501';
  end if;

  if p_allow and not tp_next.is_current_system_admin() and not exists(select 1 from tp_next.group_memberships m where m.group_id=p_group_id and m.person_id=p_person_id) and not exists (
    select 1 from tp_next.organization_memberships m
    where m.person_id = p_person_id and m.organization_id = v_org_id
      and m.status = 'active' and m.revoked_at is null
      and (m.valid_from is null or m.valid_from <= current_date)
      and (m.valid_until is null or m.valid_until >= current_date)
  ) then raise exception 'Person outside group scope' using errcode='42501'; end if;
  if p_allow then
    if not exists (
      select 1 from tp_next.people
      where id = p_person_id and status = 'active'
    ) then
      raise exception 'Active person not found';
    end if;

    insert into tp_next.group_memberships (person_id, group_id, status)
    values (p_person_id, p_group_id, 'active')
    on conflict (person_id, group_id)
    do update set status = 'active';

    insert into tp_next.group_role_grants (person_id, group_id, role)
    values (p_person_id, p_group_id, 'group_admin')
    on conflict (person_id, group_id, role) do nothing;
  else
    delete from tp_next.group_role_grants
    where person_id = p_person_id and group_id = p_group_id and role = 'group_admin';
  end if;

  get diagnostics v_changed = row_count;
  if v_changed > 0 then
    insert into tp_next.access_audit_log (
      actor_person_id, action, target_type, target_id, person_id, organization_id, group_id, details
    ) values (
      v_actor,
      case when p_allow then 'group_admin_granted' else 'group_admin_revoked' end,
      'group_role_grant', p_person_id, p_person_id, v_org_id, p_group_id,
      jsonb_build_object('role', 'group_admin')
    );
  end if;
end;
$function$;
