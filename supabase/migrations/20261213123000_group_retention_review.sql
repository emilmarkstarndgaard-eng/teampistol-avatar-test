alter table tp_next.group_memberships add column paused_since date;

-- A recorded transition is stronger evidence than the membership's join date.
-- For legacy pauses without a recorded transition, start counting at installation.
update tp_next.group_memberships m
set paused_since = coalesce((
  select (max(a.created_at) at time zone 'Europe/Copenhagen')::date
  from tp_next.access_audit_log a
  where a.action = 'group_membership_status_changed'
    and a.person_id = m.person_id and a.group_id = m.group_id
    and a.details->>'new_status' = 'paused'
    and a.details->>'old_status' is distinct from 'paused'
), (now() at time zone 'Europe/Copenhagen')::date)
where m.status = 'paused';

create function tp_next.track_group_pause()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.status <> 'paused' then
    new.paused_since := null;
  elsif tg_op = 'UPDATE' and old.status = 'paused' and old.paused_since is not null then
    new.paused_since := old.paused_since;
  else
    new.paused_since := (now() at time zone 'Europe/Copenhagen')::date;
  end if;
  return new;
end;
$$;
revoke all on function tp_next.track_group_pause() from public, anon, authenticated;
create trigger track_group_pause before insert or update on tp_next.group_memberships
for each row execute function tp_next.track_group_pause();

create table tp_next.retention_reviewer (
  singleton boolean primary key default true check (singleton),
  person_id uuid not null references tp_next.people(id) on delete cascade
);
create table tp_next.group_retention_cases (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references tp_next.groups(id) on delete cascade,
  person_id uuid not null references tp_next.people(id) on delete cascade,
  paused_since date not null,
  created_at timestamptz not null default now(),
  unique (group_id, person_id, paused_since)
);
alter table tp_next.retention_reviewer enable row level security;
alter table tp_next.group_retention_cases enable row level security;
revoke all on tp_next.retention_reviewer, tp_next.group_retention_cases from public, anon, authenticated;

create function tp_next.can_review_group_retention()
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and tp_next.is_current_system_admin()
    and exists (select 1 from tp_next.retention_reviewer r where r.person_id = tp_next.current_person_id());
$$;

create function tp_next.scan_group_retention_cases()
returns integer language plpgsql security definer set search_path = ''
as $$
declare added integer;
begin
  delete from tp_next.group_retention_cases c where not exists (
    select 1 from tp_next.group_memberships m
    where m.group_id = c.group_id and m.person_id = c.person_id
      and m.status = 'paused' and m.paused_since = c.paused_since
  );
  insert into tp_next.group_retention_cases (group_id, person_id, paused_since)
  select m.group_id, m.person_id, m.paused_since
  from tp_next.group_memberships m
  where m.status = 'paused' and m.paused_since + interval '12 months' <= (now() at time zone 'Europe/Copenhagen')::date
  on conflict (group_id, person_id, paused_since) do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

create function tp_next.list_group_retention_cases()
returns table(id uuid, group_name text, full_name text, paused_since date)
language sql stable security definer set search_path = ''
as $$
  select c.id,g.name::text,p.full_name::text,c.paused_since
  from tp_next.group_retention_cases c
  join tp_next.people p on p.id = c.person_id
  join tp_next.groups g on g.id = c.group_id
  join tp_next.group_memberships m on m.person_id = c.person_id and m.group_id = c.group_id
  where tp_next.can_review_group_retention() and m.status = 'paused' and m.paused_since = c.paused_since
  order by c.paused_since, c.id;
$$;

create function tp_next.approve_group_retention_case(p_case_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare c tp_next.group_retention_cases%rowtype;
begin
  if tp_next.can_review_group_retention() is distinct from true then
    raise exception 'Du kan ikke godkende sletningssager.' using errcode = '42501';
  end if;

  select * into c from tp_next.group_retention_cases where id = p_case_id;
  if not found then return false; end if;

  update tp_next.group_memberships m
  set status = 'left', left_on = (now() at time zone 'Europe/Copenhagen')::date
  where m.group_id = c.group_id and m.person_id = c.person_id
    and m.status = 'paused' and m.paused_since = c.paused_since
    and m.paused_since + interval '12 months' <= (now() at time zone 'Europe/Copenhagen')::date;
  if not found then
    delete from tp_next.group_retention_cases where id = p_case_id;
    return false;
  end if;

  delete from tp_next.coach_interactions i where i.group_id = c.group_id and i.athlete_id = c.person_id;
  delete from tp_next.guest_agreement_grants g using tp_next.athlete_agreements a
    where g.agreement_id = a.id and a.group_id = c.group_id and a.athlete_person_id = c.person_id;
  delete from tp_next.agreement_approvals p using tp_next.agreement_versions v, tp_next.athlete_agreements a
    where p.version_id = v.id and v.agreement_id = a.id and a.group_id = c.group_id and a.athlete_person_id = c.person_id;
  delete from tp_next.agreement_versions v using tp_next.athlete_agreements a
    where v.agreement_id = a.id and a.group_id = c.group_id and a.athlete_person_id = c.person_id;
  delete from tp_next.athlete_agreements a where a.group_id = c.group_id and a.athlete_person_id = c.person_id;
  delete from tp_next.group_role_grants r where r.group_id = c.group_id and r.person_id = c.person_id;
  delete from tp_next.group_retention_cases where id = p_case_id;
  return true;
end;
$$;

revoke all on function tp_next.can_review_group_retention(), tp_next.scan_group_retention_cases(),
  tp_next.list_group_retention_cases(), tp_next.approve_group_retention_case(uuid) from public, anon, authenticated;
grant execute on function tp_next.scan_group_retention_cases() to service_role;
grant execute on function tp_next.can_review_group_retention(), tp_next.list_group_retention_cases(),
  tp_next.approve_group_retention_case(uuid) to authenticated;
