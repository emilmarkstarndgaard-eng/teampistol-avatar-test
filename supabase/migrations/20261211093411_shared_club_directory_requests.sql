create function tp_next.club_name_key(p_name text)
returns text language sql immutable set search_path=''
as $$ select lower(btrim(regexp_replace(p_name,'[[:space:]]+',' ','g'))) $$;

create unique index clubs_one_record_per_organization
  on tp_next.clubs(organization_id) where organization_id is not null;
create unique index clubs_active_country_name
  on tp_next.clubs(country_code,tp_next.club_name_key(name)) where active and country_code is not null;

insert into tp_next.clubs(name,organization_id,country_code)
select o.name,o.id,'DK'
from tp_next.organizations o
where o.id='30000000-0000-4000-8000-000000000002'
  and not exists(select from tp_next.clubs c where c.organization_id=o.id)
on conflict (country_code,tp_next.club_name_key(name)) where active and country_code is not null
do update set organization_id=excluded.organization_id
where tp_next.clubs.organization_id is null;

create table tp_next.club_directory_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references tp_next.people(id) on delete cascade,
  name text not null check(length(btrim(name)) between 2 and 120),
  country_code text not null check(country_code ~ '^[A-Z]{2}$'),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  club_id uuid references tp_next.clubs(id),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references tp_next.people(id),
  check ((status='approved')=(club_id is not null))
);
create unique index club_directory_pending_request
on tp_next.club_directory_requests(requested_by,country_code,tp_next.club_name_key(name))
where status='pending';
alter table tp_next.club_directory_requests enable row level security;
revoke all on tp_next.club_directory_requests from public,anon,authenticated;

create function tp_next.can_review_club_country(p_country text)
returns boolean language sql stable security definer set search_path=''
as $$
  select tp_next.current_person_id() is not null
    and (tp_next.is_current_system_admin() or exists (
      select from tp_next.national_qualification_authorities a
      join tp_next.organizations o on o.id=a.organization_id and o.active
      where a.country_code=p_country and tp_next.has_active_organization_role(o.id,'organization_admin')
    ));
$$;

create function tp_next.can_review_club_requests()
returns boolean language sql stable security definer set search_path=''
as $$
  select tp_next.current_person_id() is not null
    and (tp_next.is_current_system_admin() or exists (select from tp_next.admin_national_qualification_authorities()));
$$;

create function tp_next.search_club_directory(p_query text default '',p_country text default null)
returns table(id uuid,name text,country_code text,organization_id uuid)
language sql stable security invoker set search_path=''
as $$
  select c.id,c.name,c.country_code,c.organization_id from tp_next.clubs c
  where c.active and (p_country is null or c.country_code=p_country)
    and strpos(tp_next.club_name_key(c.name),tp_next.club_name_key(coalesce(p_query,'')))>0
  order by c.name,c.id limit 40;
$$;

create function tp_next.request_catalog_club(p_name text,p_country text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  me uuid := tp_next.current_person_id();
  country text := upper(btrim(p_country));
  request_id uuid;
begin
  if me is null then raise exception 'Log ind for at anmode om en klub.' using errcode='42501'; end if;
  if p_name is null or length(btrim(p_name)) not between 2 and 120 or country is null or country !~ '^[A-Z]{2}$' then
    raise exception 'Angiv klubbens navn og en landekode på to bogstaver.';
  end if;
  if exists(select from tp_next.clubs c where c.active and c.country_code=country
    and tp_next.club_name_key(c.name)=tp_next.club_name_key(p_name)) then
    raise exception 'Klubben findes allerede. Søg efter den i kataloget.';
  end if;
  insert into tp_next.club_directory_requests(requested_by,name,country_code)
  values(me,btrim(p_name),country) returning id into request_id;
  return request_id;
exception when unique_violation then
  raise exception 'Du har allerede en ventende anmodning om denne klub.';
end;
$$;

create function tp_next.my_catalog_club_requests()
returns table(id uuid,name text,country_code text,status text,club_id uuid,club_name text)
language sql stable security definer set search_path=''
as $$
  select r.id,r.name,r.country_code,r.status,r.club_id,c.name
  from tp_next.club_directory_requests r left join tp_next.clubs c on c.id=r.club_id
  where r.requested_by=tp_next.current_person_id()
  order by r.requested_at desc,r.id limit 50;
$$;

create function tp_next.admin_catalog_club_requests()
returns table(id uuid,name text,country_code text,requested_at timestamptz)
language sql stable security definer set search_path=''
as $$
  select r.id,r.name,r.country_code,r.requested_at
  from tp_next.club_directory_requests r where r.status='pending'
    and tp_next.can_review_club_country(r.country_code)
  order by r.requested_at,r.id limit 100;
$$;

create function tp_next.admin_decide_catalog_club(
  p_request_id uuid,p_decision text,p_club_id uuid default null,p_name text default null
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  record_request tp_next.club_directory_requests%rowtype;
  entry_id uuid;
  final_name text;
begin
  select * into record_request from tp_next.club_directory_requests
  where id=p_request_id and status='pending' for update;
  if not found or not tp_next.can_review_club_country(record_request.country_code) then
    raise exception 'Anmodningen er ikke tilgængelig.' using errcode='42501';
  end if;
  if p_decision='existing' then
    select c.id into entry_id from tp_next.clubs c
    where c.id=p_club_id and c.active and c.country_code=record_request.country_code;
    if not found then raise exception 'Vælg en aktiv klub fra samme land.'; end if;
  elsif p_decision='create' then
    final_name := btrim(coalesce(p_name,record_request.name));
    if length(final_name) not between 2 and 120 then raise exception 'Angiv et gyldigt klubnavn.'; end if;
    insert into tp_next.clubs(name,country_code) values(final_name,record_request.country_code) returning id into entry_id;
  elsif p_decision is distinct from 'reject' then
    raise exception 'Vælg en gyldig afgørelse.';
  end if;
  update tp_next.club_directory_requests
  set status=case when entry_id is null then 'rejected' else 'approved' end,
    club_id=entry_id,decided_by=tp_next.current_person_id(),decided_at=now()
  where id=p_request_id;
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,details)
  values(tp_next.current_person_id(),'club_request_decided','club_request',p_request_id,
    jsonb_build_object('decision',p_decision,'club_id',entry_id,'country',record_request.country_code));
  return entry_id;
exception when unique_violation then
  raise exception 'Klubben findes allerede. Knyt anmodningen til den eksisterende klub.';
end;
$$;

create function tp_next.admin_link_club_organization(p_club_id uuid,p_organization_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if tp_next.current_person_id() is null or not tp_next.is_current_system_admin() then
    raise exception 'Kun en systemadministrator kan knytte en klub til en organisation.' using errcode='42501';
  end if;
  if not exists(select from tp_next.organizations o where o.id=p_organization_id and o.active
    and o.organization_type='shooting_association') then raise exception 'Vælg en aktiv kluborganisation.'; end if;
  update tp_next.clubs c set organization_id=p_organization_id
  where c.id=p_club_id and c.active and c.organization_id is null;
  if not found then raise exception 'Klubposten findes ikke eller er allerede knyttet til en organisation.'; end if;
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,organization_id)
  values(tp_next.current_person_id(),'club_organization_linked','club',p_club_id,p_organization_id);
exception when unique_violation then
  raise exception 'Organisationen har allerede en klubpost.';
end;
$$;

create or replace function tp_next.admin_clubs_for_organization(p_organization_id uuid)
returns table(id uuid,name text,country_code text)
language sql stable security definer set search_path=''
as $$
  select c.id,c.name,c.country_code from tp_next.clubs c
  where c.active and exists
    (select from tp_next.club_management_organizations() o where o.organization_id=p_organization_id)
    and (c.organization_id=p_organization_id or exists (
      select from tp_next.national_qualification_authorities a
      where a.organization_id=p_organization_id and a.country_code=c.country_code
    ))
  order by c.name,c.id;
$$;

create or replace function tp_next.admin_save_club_country(
  p_organization_id uuid,p_name text,p_country text,p_club_id uuid default null
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  club_id uuid;
  country text := upper(btrim(p_country));
  authority_country text;
begin
  if not exists(select from tp_next.club_management_organizations() o where o.organization_id=p_organization_id) then
    raise exception 'Du kan kun administrere klubber for din egen organisation.' using errcode='42501';
  end if;
  if country is null or country !~ '^[A-Z]{2}$' or p_name is null or length(btrim(p_name)) not between 2 and 120 then
    raise exception 'Angiv klubbens navn og en landekode på to bogstaver, fx DK.';
  end if;
  select a.country_code into authority_country
  from tp_next.national_qualification_authorities a where a.organization_id=p_organization_id;
  if p_club_id is null then
    if authority_country is distinct from country then
      raise exception 'Nye klubposter oprettes i landets fælles katalog af den nationale udgiver.' using errcode='42501';
    end if;
    insert into tp_next.clubs(name,country_code) values(btrim(p_name),country) returning id into club_id;
  else
    update tp_next.clubs c set name=btrim(p_name),country_code=country
    where c.id=p_club_id and c.active
      and (c.organization_id=p_organization_id or (c.country_code=authority_country and country=authority_country))
    returning c.id into club_id;
    if not found then raise exception 'Klubben ligger uden for din organisations katalog.' using errcode='42501'; end if;
  end if;
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,organization_id,details)
  values(tp_next.current_person_id(),'club_country_saved','club',club_id,p_organization_id,jsonb_build_object('country',country));
  return club_id;
exception when unique_violation then
  raise exception 'Der findes allerede en aktiv klub med det navn i landet.';
end;
$$;

revoke all on function tp_next.can_review_club_country(text) from public,anon,authenticated;
revoke all on function tp_next.club_name_key(text),tp_next.can_review_club_requests(),
  tp_next.search_club_directory(text,text),tp_next.request_catalog_club(text,text),
  tp_next.my_catalog_club_requests(),tp_next.admin_catalog_club_requests(),
  tp_next.admin_decide_catalog_club(uuid,text,uuid,text),tp_next.admin_link_club_organization(uuid,uuid) from public,anon;
grant execute on function tp_next.club_name_key(text),tp_next.can_review_club_requests(),
  tp_next.search_club_directory(text,text),tp_next.request_catalog_club(text,text),
  tp_next.my_catalog_club_requests(),tp_next.admin_catalog_club_requests(),
  tp_next.admin_decide_catalog_club(uuid,text,uuid,text),tp_next.admin_link_club_organization(uuid,uuid) to authenticated;

CREATE OR REPLACE FUNCTION tp_next.set_my_clubs(p_club_ids uuid[], p_primary uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    me uuid;
    normalized uuid[];
    old_clubs jsonb;
BEGIN

    me := tp_next.current_person_id();

    IF me IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
        USING ERRCODE = '42501';
    END IF;

    IF p_club_ids IS NULL
       OR array_position(p_club_ids, NULL) IS NOT NULL
    THEN
        RAISE EXCEPTION 'Provide an array of club IDs';
    END IF;

    SELECT COALESCE(
        array_agg(DISTINCT x ORDER BY x),
        ARRAY[]::uuid[]
    )
    INTO normalized
    FROM unnest(p_club_ids) x;

    IF cardinality(normalized) > 10 THEN
        RAISE EXCEPTION 'Too many clubs';
    END IF;

    IF p_primary IS NOT NULL
       AND NOT (p_primary = ANY(normalized))
    THEN
        RAISE EXCEPTION 'Primary club must be among selected clubs';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM unnest(normalized) c
        WHERE NOT EXISTS (
            SELECT 1
            FROM tp_next.clubs cl
            WHERE cl.id = c
              AND cl.active
        )
    ) THEN
        RAISE EXCEPTION 'Unknown or inactive club';
    END IF;

    PERFORM 1
    FROM tp_next.people
    WHERE id = me
    FOR UPDATE;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'club_id', club_id,
                'is_primary', is_primary
            )
        ),
        '[]'::jsonb
    )
    INTO old_clubs
    FROM tp_next.person_clubs
    WHERE person_id = me;

    DELETE FROM tp_next.person_clubs
    WHERE person_id = me;

    INSERT INTO tp_next.person_clubs (
        person_id,
        club_id,
        is_primary
    )
    SELECT
        me,
        c,
        coalesce(c = p_primary,false)
    FROM unnest(normalized) c;

    INSERT INTO tp_next.profile_change_audit (
        person_id,
        changed_by,
        change_kind,
        old_data,
        new_data
    )
    VALUES (
        me,
        me,
        'clubs',
        old_clubs,
        to_jsonb(normalized)
    );

END;
$function$;
