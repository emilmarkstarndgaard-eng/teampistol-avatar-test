create table tp_next.athlete_link_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references tp_next.organizations(id) on delete cascade,
  group_id uuid not null references tp_next.groups(id) on delete cascade,
  person_id uuid not null references tp_next.people(id) on delete cascade,
  requested_by uuid not null references tp_next.people(id) on delete cascade,
  requested_at timestamptz not null default now(),
  unique (group_id, person_id)
);

alter table tp_next.athlete_link_requests enable row level security;
revoke all on tp_next.athlete_link_requests from public, anon, authenticated;

create function tp_next.admin_athlete_link_targets()
returns table(target_type text, target_id uuid, target_name text)
language sql stable security definer set search_path = ''
as $$
  select 'organization', o.id, o.name::text
  from tp_next.organizations o
  where o.active and tp_next.current_person_id() is not null
    and (tp_next.is_current_system_admin()
      or tp_next.has_active_organization_role(o.id, 'organization_admin'))
  union all
  select 'group', g.id, g.name::text
  from tp_next.groups g
  join tp_next.organizations o on o.id = g.organization_id
  where g.active and o.active and tp_next.current_person_id() is not null
    and (tp_next.is_current_system_admin() or exists (
      select 1 from tp_next.group_memberships m
      join tp_next.group_role_grants r using (person_id, group_id)
      where m.person_id = tp_next.current_person_id() and m.group_id = g.id
        and m.status = 'active' and r.role = 'group_admin'
    ))
  order by 1, 3, 2;
$$;

create function tp_next.athlete_link_organization_member(p_organization_id uuid, p_person_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from tp_next.organization_memberships m
    where m.person_id = p_person_id and m.organization_id = p_organization_id
      and m.status = 'active' and m.revoked_at is null
      and (m.valid_from is null or m.valid_from <= current_date)
      and (m.valid_until is null or m.valid_until >= current_date)
  );
$$;

create function tp_next.athlete_link_add_organization(p_organization_id uuid, p_person_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare added boolean;
begin
  insert into tp_next.organization_memberships (person_id, organization_id, status, valid_from)
  values (p_person_id, p_organization_id, 'active', current_date)
  on conflict (person_id, organization_id) do nothing;
  added := found;
  if not tp_next.athlete_link_organization_member(p_organization_id, p_person_id) then
    raise exception 'Organisationen har allerede et inaktivt eller udløbet medlemskab for personen.';
  end if;
  if added then
    insert into tp_next.access_audit_log
      (actor_person_id, action, target_type, target_id, person_id, organization_id)
    values (tp_next.current_person_id(), 'athlete_link_organization_added', 'person',
      p_person_id, p_person_id, p_organization_id);
  end if;
  return added;
end;
$$;

create function tp_next.athlete_link_add_group(p_group_id uuid, p_organization_id uuid, p_person_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  insert into tp_next.group_memberships (person_id, group_id, status)
  values (p_person_id, p_group_id, 'active')
  on conflict (person_id, group_id) do nothing;
  perform 1 from tp_next.group_memberships m
  where m.group_id = p_group_id and m.person_id = p_person_id and m.status = 'active'
  for update;
  if not found then
    raise exception 'Gruppen har allerede et inaktivt medlemskab for personen.';
  end if;
  insert into tp_next.group_role_grants (person_id, group_id, role)
  values (p_person_id, p_group_id, 'athlete')
  on conflict (person_id, group_id, role) do nothing;
  if not found then return false; end if;
  insert into tp_next.access_audit_log
    (actor_person_id, action, target_type, target_id, person_id, organization_id, group_id)
  values (tp_next.current_person_id(), 'athlete_link_group_added', 'person',
    p_person_id, p_person_id, p_organization_id, p_group_id);
  return true;
end;
$$;

create function tp_next.admin_link_athlete_by_id(
  p_target_type text, p_target_id uuid, p_person_id uuid, p_confirm boolean
)
returns table(full_name text, outcome text)
language plpgsql security definer set search_path = ''
as $$
declare
  org_id uuid;
  is_member boolean;
  can_admin_org boolean;
begin
  if p_confirm is null or not exists (
    select 1 from tp_next.admin_athlete_link_targets() t
    where t.target_type = p_target_type and t.target_id = p_target_id
  ) then
    raise exception 'Du har ikke adgang til den valgte organisation eller gruppe.' using errcode = '42501';
  end if;
  select p.full_name into full_name
  from tp_next.people p where p.id = p_person_id and p.status = 'active';
  if not found then raise exception 'Der blev ikke fundet en aktiv profil med dette person-id.'; end if;

  if p_target_type = 'group' then
    select g.organization_id into org_id from tp_next.groups g where g.id = p_target_id;
  else
    org_id := p_target_id;
  end if;
  is_member := tp_next.athlete_link_organization_member(org_id, p_person_id);
  can_admin_org := exists (
    select 1 from tp_next.admin_athlete_link_targets() t
    where t.target_type = 'organization' and t.target_id = org_id
  );

  if p_target_type = 'organization' and is_member then
    outcome := 'already_linked';
  elsif p_target_type = 'group' and not is_member and not can_admin_org then
    outcome := 'approval_required';
    if p_confirm then
      insert into tp_next.athlete_link_requests (organization_id, group_id, person_id, requested_by)
      values (org_id, p_target_id, p_person_id, tp_next.current_person_id())
      on conflict (group_id, person_id) do nothing;
      if found then
        insert into tp_next.access_audit_log
          (actor_person_id, action, target_type, target_id, person_id, organization_id, group_id)
        values (tp_next.current_person_id(), 'athlete_link_requested', 'person',
          p_person_id, p_person_id, org_id, p_target_id);
        outcome := 'requested';
      else
        outcome := 'already_requested';
      end if;
    end if;
  else
    outcome := 'ready';
    if p_confirm then
      if not is_member then
        perform tp_next.athlete_link_add_organization(org_id, p_person_id);
      end if;
      outcome := 'linked';
      if p_target_type = 'group' then
        if not tp_next.athlete_link_add_group(p_target_id, org_id, p_person_id) then
          outcome := 'already_linked';
        end if;
      end if;
    end if;
  end if;
  return next;
end;
$$;

create function tp_next.admin_athlete_link_requests(p_organization_id uuid)
returns table(request_id uuid, full_name text, group_name text)
language sql stable security definer set search_path = ''
as $$
  select r.id, p.full_name::text, g.name::text
  from tp_next.athlete_link_requests r
  join tp_next.people p on p.id = r.person_id
  join tp_next.groups g on g.id = r.group_id
  join tp_next.admin_athlete_link_targets() t
    on t.target_type = 'organization' and t.target_id = r.organization_id
  where r.organization_id = p_organization_id
  order by r.requested_at, r.id;
$$;

create function tp_next.admin_decide_athlete_link(p_request_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  req tp_next.athlete_link_requests%rowtype;
  org_id uuid;
begin
  select r.* into req
  from tp_next.athlete_link_requests r
  join tp_next.groups g on g.id = r.group_id
  join tp_next.admin_athlete_link_targets() t
    on t.target_type = 'organization' and t.target_id = r.organization_id
  where r.id = p_request_id
  for update of r;
  if not found or p_approve is null then
    raise exception 'Anmodningen er ikke tilgængelig.' using errcode = '42501';
  end if;
  org_id := req.organization_id;
  if p_approve then
    if not exists (select 1 from tp_next.groups where id = req.group_id and organization_id = org_id and active) or
       not exists (select 1 from tp_next.people where id = req.person_id and status = 'active') then
      raise exception 'Gruppen og personprofilen skal være aktive.';
    end if;
    perform tp_next.athlete_link_add_organization(org_id, req.person_id);
    perform tp_next.athlete_link_add_group(req.group_id, org_id, req.person_id);
  end if;
  insert into tp_next.access_audit_log
    (actor_person_id, action, target_type, target_id, person_id, organization_id, group_id)
  values (tp_next.current_person_id(),
    case when p_approve then 'athlete_link_approved' else 'athlete_link_rejected' end,
    'person', req.person_id, req.person_id, org_id, req.group_id);
  delete from tp_next.athlete_link_requests where id = req.id;
end;
$$;

revoke all on function tp_next.athlete_link_organization_member(uuid, uuid),
  tp_next.athlete_link_add_organization(uuid, uuid), tp_next.athlete_link_add_group(uuid, uuid, uuid)
  from public, anon, authenticated;

revoke all on function tp_next.admin_athlete_link_targets(),
  tp_next.admin_link_athlete_by_id(text, uuid, uuid, boolean),
  tp_next.admin_athlete_link_requests(uuid), tp_next.admin_decide_athlete_link(uuid, boolean)
  from public, anon;
grant execute on function tp_next.admin_athlete_link_targets(),
  tp_next.admin_link_athlete_by_id(text, uuid, uuid, boolean),
  tp_next.admin_athlete_link_requests(uuid), tp_next.admin_decide_athlete_link(uuid, boolean)
  to authenticated;
