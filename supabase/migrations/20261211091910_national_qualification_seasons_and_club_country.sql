alter table tp_next.clubs
  add column organization_id uuid references tp_next.organizations(id),
  add column country_code text check (country_code ~ '^[A-Z]{2}$');

create unique index clubs_active_name_within_organization
  on tp_next.clubs(organization_id,lower(name)) where active and organization_id is not null;

create table tp_next.national_qualification_authorities (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  organization_id uuid not null unique references tp_next.organizations(id)
);
alter table tp_next.national_qualification_authorities enable row level security;
revoke all on tp_next.national_qualification_authorities from public, anon, authenticated;
insert into tp_next.national_qualification_authorities(country_code,organization_id)
values('DK','30000000-0000-4000-8000-000000000001');

alter table tp_next.qualification_targets
  add column country_code text references tp_next.national_qualification_authorities(country_code),
  drop constraint qualification_targets_check;
update tp_next.qualification_targets
set country_code='DK',season=2026 where group_id is null;
alter table tp_next.qualification_targets add constraint qualification_targets_scope_check check (
   (group_id is null and country_code is not null and season is not null
     and reference_competition is not null and reference_rank is not null and shooter_class <> 'all')
   or (group_id is not null and country_code is null and season is not null
     and reference_competition is null and reference_rank is null)
);
drop index tp_next.qualification_target_reference_rank;
create unique index qualification_target_reference_rank
on tp_next.qualification_targets(country_code,season,discipline_code,shooter_class,reference_competition,reference_rank)
where group_id is null;

create function tp_next.club_management_organizations()
returns table(organization_id uuid, organization_name text)
language sql stable security definer set search_path=''
as $$
  select o.id,o.name::text from tp_next.organizations o
  where o.active and tp_next.current_person_id() is not null
    and (tp_next.is_current_system_admin() or tp_next.has_active_organization_role(o.id,'organization_admin'))
  order by o.name,o.id;
$$;

create function tp_next.admin_clubs_for_organization(p_organization_id uuid)
returns table(id uuid,name text,country_code text)
language sql stable security definer set search_path=''
as $$
  select c.id,c.name,c.country_code from tp_next.clubs c
  where c.organization_id=p_organization_id and c.active and exists
    (select 1 from tp_next.club_management_organizations() o where o.organization_id=p_organization_id)
  order by c.name,c.id;
$$;

create function tp_next.admin_save_club_country(p_organization_id uuid,p_name text,p_country text,p_club_id uuid default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  club_id uuid;
  country text := upper(btrim(p_country));
begin
  if not exists(select 1 from tp_next.club_management_organizations() o where o.organization_id=p_organization_id) then
    raise exception 'Du kan kun administrere klubber for din egen organisation.' using errcode='42501';
  end if;
  if country is null or country !~ '^[A-Z]{2}$' or p_name is null or length(btrim(p_name)) not between 2 and 120 then
    raise exception 'Angiv klubbens navn og en landekode på to bogstaver, fx DK.';
  end if;
  if p_club_id is null then
    perform 1 from tp_next.organizations where id=p_organization_id for update;
    if exists(select from tp_next.clubs c where c.active and c.organization_id=p_organization_id and lower(c.name)=lower(btrim(p_name))) then
      raise exception 'Der findes allerede en aktiv klub med det navn.';
    end if;
    insert into tp_next.clubs(name,organization_id,country_code)
    values(btrim(p_name),p_organization_id,country) returning id into club_id;
  else
    update tp_next.clubs c set name=btrim(p_name),country_code=country
    where c.id=p_club_id and c.organization_id=p_organization_id and c.active
    returning c.id into club_id;
    if not found then raise exception 'Klubben tilhører ikke den valgte organisation.' using errcode='42501'; end if;
  end if;
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,organization_id,details)
  values(tp_next.current_person_id(),'club_country_saved','club',club_id,p_organization_id,jsonb_build_object('country',country));
  return club_id;
end;
$$;

create function tp_next.admin_national_qualification_authorities()
returns table(country_code text,organization_id uuid,organization_name text)
language sql stable security definer set search_path=''
as $$
  select a.country_code,o.organization_id,o.organization_name from tp_next.national_qualification_authorities a
  join tp_next.club_management_organizations() o on o.organization_id=a.organization_id
  join tp_next.organizations org on org.id=o.organization_id and org.organization_type='federation'
  order by a.country_code;
$$;

create function tp_next.admin_register_national_qualification_authority(p_country text,p_organization_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare country text := upper(btrim(p_country));
begin
  if tp_next.current_person_id() is null or not tp_next.is_current_system_admin() then
    raise exception 'Kun en systemadministrator kan registrere en national udgiver.' using errcode='42501';
  end if;
  if country is null or country !~ '^[A-Z]{2}$' or not exists (
    select from tp_next.organizations o where o.id=p_organization_id and o.active and o.organization_type='federation'
  ) then raise exception 'Vælg et aktivt forbund og en landekode på to bogstaver.'; end if;
  insert into tp_next.national_qualification_authorities(country_code,organization_id) values(country,p_organization_id);
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,organization_id,details)
  values(tp_next.current_person_id(),'national_qualification_authority_added','organization',p_organization_id,
    p_organization_id,jsonb_build_object('country',country));
exception when unique_violation then
  raise exception 'Landet eller forbundet har allerede en national udgiver.';
end;
$$;

create function tp_next.admin_national_qualification_rows(
  p_country text,p_code text,p_class text,p_season integer,p_competition text
)
returns table(rank integer,points numeric,updated_at timestamptz)
language sql stable security definer set search_path=''
as $$
  select t.reference_rank,t.points,t.updated_at
  from tp_next.qualification_targets t
  where t.group_id is null and t.country_code=p_country and t.discipline_code=p_code
    and t.shooter_class=p_class and t.season=p_season and t.reference_competition=p_competition
    and exists(select from tp_next.admin_national_qualification_authorities() a where a.country_code=p_country)
  order by t.reference_rank;
$$;

create function tp_next.admin_save_national_qualification_rows(
  p_country text,p_code text,p_class text,p_season integer,p_competition text,
  p_top8 numeric,p_top15 numeric,p_top30 numeric,p_expected_at timestamptz default null
)
returns void language plpgsql security definer set search_path=''
as $$
declare
  authority uuid;
  maximum numeric;
  latest timestamptz;
  saved_at timestamptz := clock_timestamp();
begin
  select a.organization_id into authority
  from tp_next.national_qualification_authorities a
  where a.country_code=p_country and exists (
    select from tp_next.admin_national_qualification_authorities() allowed where allowed.country_code=a.country_code
  )
  for update;
  if not found then raise exception 'Du kan kun redigere krav for dit eget nationale forbund.' using errcode='42501'; end if;
  if p_season is null or p_season not between 2000 and 2100
    or p_class is null or p_class not in ('dame','herre','dame_junior','herre_junior')
    or p_competition is null or p_competition not in ('EM','VM') then
    raise exception 'Vælg en gyldig sæson, klasse og konkurrence.';
  end if;
  select sum(s.series_count*coalesce(s.max_series_score,s.shots_per_series*10))
    * case when d.code in ('FREE15','CENTER15','STD15') then 2 else 1 end
  into maximum from tp_next.disciplines d join tp_next.discipline_segments s on s.discipline_code=d.code
  where d.code=p_code and d.group_id is null and d.active group by d.code;
  if maximum is null or p_top8 is null or p_top15 is null or p_top30 is null
    or p_top8 > maximum or p_top8 < p_top15 or p_top15 < p_top30 or p_top30 < 0
    or p_top8<>round(p_top8,1) or p_top15<>round(p_top15,1) or p_top30<>round(p_top30,1) then
    raise exception 'Angiv gyldige, faldende pointgrænser med højst én decimal.';
  end if;
  select max(t.updated_at) into latest from tp_next.qualification_targets t
  where t.country_code=p_country and t.discipline_code=p_code and t.shooter_class=p_class
    and t.season=p_season and t.reference_competition=p_competition;
  if latest is distinct from p_expected_at then raise exception 'Kravene er ændret. Hent sæsonen igen før du gemmer.'; end if;
  insert into tp_next.qualification_targets(
    country_code,season,discipline_code,shooter_class,name,points,reference_competition,reference_rank,updated_at
  )
  select p_country,p_season,p_code,p_class,p_competition||' · Top '||v.rank,v.points,p_competition,v.rank,saved_at
  from (values (8,p_top8),(15,p_top15),(30,p_top30)) v(rank,points)
  on conflict (country_code,season,discipline_code,shooter_class,reference_competition,reference_rank)
    where group_id is null do update set points=excluded.points,updated_at=excluded.updated_at;
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,organization_id,details)
  values(tp_next.current_person_id(),'national_qualification_saved','organization',authority,authority,
    jsonb_build_object('country',p_country,'season',p_season,'discipline',p_code,'class',p_class,
      'competition',p_competition,'top8',p_top8,'top15',p_top15,'top30',p_top30));
end;
$$;

create function tp_next.primary_club_country(p_person_id uuid)
returns text language sql stable security definer set search_path=''
as $$
  select case when count(*)=1 then min(c.country_code) end
  from tp_next.person_clubs pc join tp_next.clubs c on c.id=pc.club_id and c.active
  where pc.person_id=p_person_id and pc.is_primary;
$$;

create function tp_next.statistics_national_qualification_context(p_person_id uuid)
returns table(country_code text,season integer)
language sql stable security definer set search_path=''
as $$
  select c.country_code,(select max(t.season) from tp_next.qualification_targets t
    where t.country_code=c.country_code and t.season<=extract(year from current_date)::integer)
  from (select tp_next.primary_club_country(p_person_id) as country_code) c
  where tp_next.current_person_id() is not null and tp_next.can_read_results(p_person_id);
$$;

revoke all on function tp_next.primary_club_country(uuid) from public,anon,authenticated;
revoke all on function tp_next.club_management_organizations(),tp_next.admin_clubs_for_organization(uuid),
  tp_next.admin_save_club_country(uuid,text,text,uuid),tp_next.admin_national_qualification_authorities(),
  tp_next.admin_register_national_qualification_authority(text,uuid),
  tp_next.admin_national_qualification_rows(text,text,text,integer,text),
  tp_next.admin_save_national_qualification_rows(text,text,text,integer,text,numeric,numeric,numeric,timestamptz),
  tp_next.statistics_national_qualification_context(uuid) from public,anon;
grant execute on function tp_next.club_management_organizations(),tp_next.admin_clubs_for_organization(uuid),
  tp_next.admin_save_club_country(uuid,text,text,uuid),tp_next.admin_national_qualification_authorities(),
  tp_next.admin_register_national_qualification_authority(text,uuid),
  tp_next.admin_national_qualification_rows(text,text,text,integer,text),
  tp_next.admin_save_national_qualification_rows(text,text,text,integer,text,numeric,numeric,numeric,timestamptz),
  tp_next.statistics_national_qualification_context(uuid) to authenticated;
CREATE OR REPLACE FUNCTION tp_next.statistics_qualification_targets(p_person_id uuid, p_code text, p_season integer)
 RETURNS TABLE(id uuid, name text, points numeric, group_name text, reference_competition text, reference_rank integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare category text;
begin
  if p_season is null or p_season not between 2000 and 2100 or tp_next.current_person_id() is null
     or not tp_next.can_read_results(p_person_id) or not tp_next.can_view_discipline(p_code) then
    return;
  end if;
  category := tp_next.statistics_shooter_class(p_person_id, make_date(p_season,1,1));
  return query
    select t.id,case when t.group_id is null then org.name || ' · ' || t.name else t.name end,t.points,g.name::text,t.reference_competition,t.reference_rank
    from tp_next.qualification_targets t
    left join tp_next.groups g on g.id=t.group_id
    left join tp_next.national_qualification_authorities a on a.country_code=t.country_code
    left join tp_next.organizations org on org.id=a.organization_id and org.active
    where t.discipline_code=p_code and t.season=p_season
      and (t.shooter_class=category or t.shooter_class='all')
      and ((t.group_id is null and org.id is not null and t.country_code=tp_next.primary_club_country(p_person_id)) or (t.group_id is not null
        and tp_next.active_discipline_group_member(t.group_id,p_person_id)
        and tp_next.active_discipline_group_member(t.group_id,tp_next.current_person_id())))
    order by g.name nulls first,t.reference_competition,t.reference_rank,t.name,t.id;
end;
$function$;

CREATE FUNCTION tp_next.copy_national_qualification_targets(p_group_id uuid, p_code text, p_class text, p_season integer, p_competition text, p_country text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  maximum numeric;
  added integer;
begin
  maximum := tp_next.qualification_scope_max_points(p_group_id,p_code,p_class,p_season);
  if p_competition is null or p_competition not in ('EM','VM') or not exists (
    select 1 from tp_next.qualification_targets t
    where t.group_id is null and t.country_code=p_country and t.season=p_season and t.discipline_code=p_code
      and exists (select from tp_next.national_qualification_authorities a join tp_next.organizations o on o.id=a.organization_id and o.active where a.country_code=p_country) and t.shooter_class=p_class
      and t.reference_competition=p_competition and t.points <= maximum
  ) then raise exception 'Der findes ingen fælles krav til den valgte disciplin og klasse.'; end if;
  with copied as (
    insert into tp_next.qualification_targets(group_id,discipline_code,shooter_class,season,name,points)
    select p_group_id,t.discipline_code,t.shooter_class,p_season,
      case when p_country='DK' then t.name else p_country || ' · ' || t.name end,t.points
    from tp_next.qualification_targets t
    where t.group_id is null and t.country_code=p_country and t.season=p_season and t.discipline_code=p_code
      and exists (select from tp_next.national_qualification_authorities a join tp_next.organizations o on o.id=a.organization_id and o.active where a.country_code=p_country) and t.shooter_class=p_class
      and t.reference_competition=p_competition and t.points <= maximum
    on conflict do nothing
    returning id,name,points
  )
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,group_id,details)
  select tp_next.current_person_id(),'group_qualification_copied','qualification_target',id,p_group_id,
    jsonb_build_object('name',name,'points',points,'season',p_season) from copied;
  get diagnostics added = row_count;
  return added;
end;
$function$;

create or replace function tp_next.copy_reference_qualification_targets(
  p_group_id uuid,p_code text,p_class text,p_season integer,p_competition text
)
returns integer language sql security definer set search_path=''
as $$
  select tp_next.copy_national_qualification_targets(p_group_id,p_code,p_class,p_season,p_competition,'DK');
$$;

create function tp_next.qualification_copy_sources(p_code text,p_class text,p_season integer)
returns table(country_code text,organization_name text,competitions text[])
language sql stable security definer set search_path=''
as $$
  select a.country_code,o.name::text,array_agg(distinct t.reference_competition)
  from tp_next.national_qualification_authorities a
  join tp_next.organizations o on o.id=a.organization_id and o.active
  join tp_next.qualification_targets t on t.country_code=a.country_code
  where t.discipline_code=p_code and t.shooter_class=p_class and t.season=p_season
    and exists(select from tp_next.qualification_coach_groups())
  group by a.country_code,o.name order by a.country_code;
$$;

revoke all on function tp_next.copy_national_qualification_targets(uuid,text,text,integer,text,text),
  tp_next.qualification_copy_sources(text,text,integer) from public,anon;
grant execute on function tp_next.copy_national_qualification_targets(uuid,text,text,integer,text,text),
  tp_next.qualification_copy_sources(text,text,integer) to authenticated;
