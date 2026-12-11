create table tp_next.qualification_targets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references tp_next.groups(id) on delete cascade,
  discipline_code text not null references tp_next.disciplines(code),
  season integer check (season between 2000 and 2100),
  shooter_class text not null check (shooter_class in ('dame','herre','dame_junior','herre_junior','all')),
  name text not null check (length(btrim(name)) between 1 and 100),
  points numeric(8,1) not null check (points between 0 and 9999999),
  reference_competition text check (reference_competition in ('EM','VM')),
  reference_rank integer check (reference_rank in (8,15,30)),
  updated_at timestamptz not null default clock_timestamp(),
  check (
    (group_id is null and season is null and reference_competition is not null and reference_rank is not null and shooter_class <> 'all')
    or (group_id is not null and season is not null and reference_competition is null and reference_rank is null)
  )
);

create unique index qualification_target_group_name
on tp_next.qualification_targets (group_id, discipline_code, season, shooter_class, lower(name))
where group_id is not null;

create unique index qualification_target_reference_rank
on tp_next.qualification_targets (discipline_code, shooter_class, reference_competition, reference_rank)
where group_id is null;

alter table tp_next.qualification_targets enable row level security;
revoke all on tp_next.qualification_targets from public, anon, authenticated;

-- These are the reference values previously maintained in statistics.js.
insert into tp_next.qualification_targets (
  discipline_code, shooter_class, name, points, reference_competition, reference_rank
)
select 'AIR10', r.shooter_class, r.competition || ' · Top ' || v.rank, v.points, r.competition, v.rank
from (values
  ('dame','EM',573,570,565), ('dame','VM',578,576,572),
  ('herre','EM',580,578,573), ('herre','VM',581,579,577),
  ('dame_junior','EM',564,560,556), ('dame_junior','VM',573,568,563),
  ('herre_junior','EM',569,565,561), ('herre_junior','VM',575,572,566)
) r(shooter_class,competition,top8,top15,top30)
cross join lateral (values (8,r.top8),(15,r.top15),(30,r.top30)) v(rank,points);

create function tp_next.qualification_coach_groups()
returns table(group_id uuid, group_name text)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name::text
  from tp_next.groups g
  where tp_next.active_discipline_group_member(g.id, tp_next.current_person_id())
    and exists (select 1 from tp_next.group_role_grants r
      where r.group_id=g.id and r.person_id=tp_next.current_person_id()
        and r.role in ('coach','group_admin'))
  order by g.name, g.id;
$$;

create function tp_next.qualification_scope_max_points(
  p_group_id uuid, p_code text, p_class text, p_season integer
)
returns numeric language plpgsql stable security definer set search_path = ''
as $$
declare maximum numeric;
begin
  if not exists (select 1 from tp_next.qualification_coach_groups() g where g.group_id = p_group_id) then
    raise exception 'Du kan kun administrere krav for dine egne grupper.' using errcode = '42501';
  end if;
  if p_class is null or p_class not in ('dame','herre','dame_junior','herre_junior','all')
     or p_season is null or p_season not between 2000 and 2100 then
    raise exception 'Vælg en gyldig klasse og sæson.';
  end if;
  select sum(s.series_count * coalesce(s.max_series_score, s.shots_per_series * 10))
    * case when d.code in ('FREE15','CENTER15','STD15') then 2 else 1 end
  into maximum
  from tp_next.disciplines d
  join tp_next.discipline_segments s on s.discipline_code = d.code
  where d.code = p_code and (d.group_id is null or d.group_id = p_group_id)
  group by d.code;
  if maximum is null then raise exception 'Disciplinen kan ikke bruges i denne gruppe.'; end if;
  return maximum;
end;
$$;

create function tp_next.coach_qualification_targets(
  p_group_id uuid, p_code text, p_class text, p_season integer
)
returns table(id uuid, name text, points numeric, updated_at timestamptz, max_points numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare maximum numeric;
begin
  maximum := tp_next.qualification_scope_max_points(p_group_id,p_code,p_class,p_season);
  return query
    select t.id,t.name,t.points,t.updated_at,maximum
    from tp_next.qualification_targets t
    where t.group_id=p_group_id and t.discipline_code=p_code
      and t.shooter_class=p_class and t.season=p_season
    order by t.name, t.id;
end;
$$;

create function tp_next.save_group_qualification_target(
  p_group_id uuid, p_code text, p_class text, p_season integer, p_name text,
  p_points numeric, p_id uuid default null, p_updated_at timestamptz default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  target_id uuid;
  maximum numeric;
begin
  maximum := tp_next.qualification_scope_max_points(p_group_id,p_code,p_class,p_season);
  if p_name is null or length(btrim(p_name)) not between 1 and 100
     or p_points is null or p_points not between 0 and maximum or p_points <> round(p_points,1) then
    raise exception 'Angiv et navn og et pointkrav på højst % point med højst én decimal.', maximum;
  end if;
  if p_id is null then
    insert into tp_next.qualification_targets(group_id,discipline_code,shooter_class,season,name,points)
    values(p_group_id,p_code,p_class,p_season,btrim(p_name),p_points)
    returning id into target_id;
  else
    update tp_next.qualification_targets t
    set name=btrim(p_name),points=p_points,updated_at=clock_timestamp()
    where t.id=p_id and t.group_id=p_group_id and t.discipline_code=p_code
      and t.shooter_class=p_class and t.season=p_season and t.updated_at=p_updated_at
    returning t.id into target_id;
    if not found then raise exception 'Kravet er ændret eller findes ikke længere i den valgte gruppe. Opdatér visningen.'; end if;
  end if;
  insert into tp_next.access_audit_log(actor_person_id,action,target_type,target_id,group_id,details)
  values(tp_next.current_person_id(),'group_qualification_saved','qualification_target',target_id,p_group_id,
    jsonb_build_object('name',btrim(p_name),'points',p_points,'season',p_season));
  return target_id;
exception when unique_violation then
  raise exception 'Der findes allerede et krav med dette navn for den valgte disciplin, klasse og sæson.';
end;
$$;

create function tp_next.copy_reference_qualification_targets(
  p_group_id uuid, p_code text, p_class text, p_season integer, p_competition text
)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  maximum numeric;
  added integer;
begin
  maximum := tp_next.qualification_scope_max_points(p_group_id,p_code,p_class,p_season);
  if p_competition is null or p_competition not in ('EM','VM') or not exists (
    select 1 from tp_next.qualification_targets t
    where t.group_id is null and t.discipline_code=p_code and t.shooter_class=p_class
      and t.reference_competition=p_competition and t.points <= maximum
  ) then raise exception 'Der findes ingen fælles krav til den valgte disciplin og klasse.'; end if;
  with copied as (
    insert into tp_next.qualification_targets(group_id,discipline_code,shooter_class,season,name,points)
    select p_group_id,t.discipline_code,t.shooter_class,p_season,t.name,t.points
    from tp_next.qualification_targets t
    where t.group_id is null and t.discipline_code=p_code and t.shooter_class=p_class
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
$$;

create function tp_next.statistics_qualification_targets(p_person_id uuid, p_code text, p_season integer)
returns table(id uuid, name text, points numeric, group_name text, reference_competition text, reference_rank integer)
language plpgsql stable security definer set search_path = ''
as $$
declare category text;
begin
  if p_season is null or p_season not between 2000 and 2100 or tp_next.current_person_id() is null
     or not tp_next.can_read_results(p_person_id) or not tp_next.can_view_discipline(p_code) then
    return;
  end if;
  category := tp_next.statistics_shooter_class(p_person_id, make_date(p_season,1,1));
  return query
    select t.id,t.name,t.points,g.name::text,t.reference_competition,t.reference_rank
    from tp_next.qualification_targets t
    left join tp_next.groups g on g.id=t.group_id
    where t.discipline_code=p_code
      and (t.shooter_class=category or t.shooter_class='all')
      and (t.group_id is null or (t.season=p_season
        and tp_next.active_discipline_group_member(t.group_id,p_person_id)
        and tp_next.active_discipline_group_member(t.group_id,tp_next.current_person_id())))
    order by g.name nulls first,t.reference_competition,t.reference_rank,t.name,t.id;
end;
$$;

revoke all on function tp_next.qualification_scope_max_points(uuid,text,text,integer)
from public, anon, authenticated;
revoke all on function tp_next.qualification_coach_groups(),
  tp_next.coach_qualification_targets(uuid,text,text,integer),
  tp_next.save_group_qualification_target(uuid,text,text,integer,text,numeric,uuid,timestamptz),
  tp_next.copy_reference_qualification_targets(uuid,text,text,integer,text),
  tp_next.statistics_qualification_targets(uuid,text,integer) from public, anon;
grant execute on function tp_next.qualification_coach_groups(),
  tp_next.coach_qualification_targets(uuid,text,text,integer),
  tp_next.save_group_qualification_target(uuid,text,text,integer,text,numeric,uuid,timestamptz),
  tp_next.copy_reference_qualification_targets(uuid,text,text,integer,text),
  tp_next.statistics_qualification_targets(uuid,text,integer) to authenticated;
