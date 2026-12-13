create table tp_next.profile_deletion_requests (
  person_id uuid primary key references tp_next.people(id) on delete cascade,
  verified_at timestamptz not null default now()
);

alter table tp_next.profile_deletion_requests enable row level security;
revoke all on tp_next.profile_deletion_requests from public, anon, authenticated;

create function tp_next.preview_profile_deletion_request(p_person_id uuid)
returns table(person_id uuid, full_name text, verified_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name::text, r.verified_at
  from tp_next.people p
  left join tp_next.profile_deletion_requests r on r.person_id = p.id
  where tp_next.can_review_group_retention() is true
    and p.id = p_person_id and p.id <> tp_next.current_person_id();
$$;

create function tp_next.record_verified_profile_deletion_request(p_person_id uuid)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare verification_time timestamptz;
begin
  if tp_next.can_review_group_retention() is distinct from true then
    raise exception 'Du kan ikke registrere anmodninger om profilsletning.' using errcode = '42501';
  end if;
  if not exists (select 1 from tp_next.preview_profile_deletion_request(p_person_id)) then
    raise exception 'Profilen kan ikke vælges.';
  end if;
  insert into tp_next.profile_deletion_requests(person_id) values (p_person_id)
    on conflict (person_id) do nothing;
  select r.verified_at into verification_time from tp_next.profile_deletion_requests r where r.person_id = p_person_id;
  return verification_time;
end;
$$;

create function tp_next.list_verified_profile_deletion_requests()
returns table(person_id uuid, full_name text, verified_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name::text, r.verified_at
  from tp_next.profile_deletion_requests r join tp_next.people p on p.id = r.person_id
  where tp_next.can_review_group_retention() is true
  order by r.verified_at, p.id;
$$;

create function tp_next.withdraw_profile_deletion_request(p_person_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if tp_next.can_review_group_retention() is distinct from true then
    raise exception 'Du kan ikke fjerne anmodningen.' using errcode = '42501';
  end if;
  delete from tp_next.profile_deletion_requests where person_id = p_person_id;
end;
$$;

revoke all on function tp_next.preview_profile_deletion_request(uuid),
  tp_next.record_verified_profile_deletion_request(uuid), tp_next.list_verified_profile_deletion_requests(),
  tp_next.withdraw_profile_deletion_request(uuid) from public, anon, authenticated;
grant execute on function tp_next.preview_profile_deletion_request(uuid),
  tp_next.record_verified_profile_deletion_request(uuid), tp_next.list_verified_profile_deletion_requests(),
  tp_next.withdraw_profile_deletion_request(uuid) to authenticated;
