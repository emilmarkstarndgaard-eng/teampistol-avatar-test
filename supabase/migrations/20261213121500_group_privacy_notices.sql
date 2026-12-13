create table tp_next.group_privacy_notices (
  group_id uuid not null references tp_next.groups(id) on delete cascade,
  athlete_id uuid not null references tp_next.people(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (group_id, athlete_id)
);

alter table tp_next.group_privacy_notices enable row level security;
revoke all on tp_next.group_privacy_notices from public, anon, authenticated;
grant select, insert on tp_next.group_privacy_notices to service_role;

create function tp_next.coach_privacy_notice_context(p_group uuid, p_athlete uuid)
returns table(
  athlete_name text, recipient_email text, group_name text,
  reply_email text, sent_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.full_name::text, nullif(btrim(r.contact_email::text), ''), g.name::text,
    c.contact_email, n.sent_at
  from tp_next.my_coach_roster() r
  join tp_next.groups g on g.id = r.group_id and g.active
  join tp_next.organizations o on o.id = g.organization_id and o.active
  left join tp_next.group_privacy_contacts c on c.group_id = g.id
  left join tp_next.group_privacy_notices n on n.group_id = g.id and n.athlete_id = r.athlete_id
  where r.group_id = p_group and r.athlete_id = p_athlete
    and auth.uid() is not null and tp_next.is_event_group_coach(p_group)
  limit 1;
$$;

revoke all on function tp_next.coach_privacy_notice_context(uuid, uuid) from public, anon, authenticated;
grant execute on function tp_next.coach_privacy_notice_context(uuid, uuid) to authenticated;
