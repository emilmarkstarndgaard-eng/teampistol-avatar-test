create table tp_next.retention_digests (
  id uuid primary key default gen_random_uuid(),
  digest_date date not null unique,
  case_count integer not null check (case_count > 0),
  sent_at timestamptz
);

alter table tp_next.retention_digests enable row level security;
revoke all on tp_next.retention_digests from public, anon, authenticated;

alter table tp_next.group_retention_cases
  add column included_in_digest boolean not null default false;

create function tp_next.prepare_retention_digest()
returns table(id uuid, case_count integer)
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Copenhagen')::date;
  included integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(604318492);
  perform tp_next.scan_group_retention_cases();

  -- Reuse the same payload and provider idempotency key on retry.
  return query
    select d.id, d.case_count from tp_next.retention_digests d
    where d.sent_at is null order by d.digest_date limit 1;
  if found then return; end if;
  if exists (select 1 from tp_next.retention_digests d where d.digest_date = today) then return; end if;

  update tp_next.group_retention_cases c set included_in_digest = true
  where not c.included_in_digest;
  get diagnostics included = row_count;
  if included > 0 then
    return query
      insert into tp_next.retention_digests as d (digest_date, case_count)
      values (today, included) returning d.id, d.case_count;
  end if;
end;
$$;

create function tp_next.confirm_retention_digest(p_digest_id uuid)
returns void language sql security definer set search_path = ''
as $$
  update tp_next.retention_digests d set sent_at = now()
  where d.id = p_digest_id and d.sent_at is null;
$$;

revoke all on function tp_next.prepare_retention_digest(), tp_next.confirm_retention_digest(uuid)
from public, anon, authenticated;
grant execute on function tp_next.prepare_retention_digest(), tp_next.confirm_retention_digest(uuid)
to service_role;
