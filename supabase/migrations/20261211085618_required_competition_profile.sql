create table tp_next.competition_profiles (
  person_id uuid primary key references tp_next.people(id) on delete cascade,
  category text not null check (category in ('dame','herre')),
  confirmed_at timestamptz not null default now()
);

alter table tp_next.competition_profiles enable row level security;
revoke all on tp_next.competition_profiles from public, anon, authenticated;

create function tp_next.my_profile_setup()
returns table(required boolean, category text, confirmed boolean)
language sql stable security definer set search_path = ''
as $$
  select c.person_id is null and exists (
    select 1 from tp_next.group_role_grants r
    join tp_next.group_memberships m using (person_id, group_id)
    join tp_next.groups g on g.id = m.group_id and g.active
    join tp_next.organizations o on o.id = g.organization_id and o.active
    where r.person_id = p.id and r.role = 'athlete' and m.status = 'active'
  ),
  coalesce(c.category, case s.shooter_class
    when 'dame' then 'dame' when 'dame_junior' then 'dame'
    when 'herre' then 'herre' when 'herre_junior' then 'herre'
  end), c.person_id is not null
  from tp_next.people p
  left join tp_next.competition_profiles c on c.person_id = p.id
  left join tp_next.person_shooter_classes s on s.person_id = p.id
  where p.id = tp_next.current_person_id();
$$;

create function tp_next.save_competition_profile(
  p_full_name text, p_birth_date date, p_category text, p_confirm_name boolean
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := tp_next.current_person_id();
  previous_category text;
begin
  if me is null then raise exception 'Log ind for at gemme profilen.' using errcode = '42501'; end if;
  if p_birth_date is null or p_birth_date > current_date or p_birth_date < date '1900-01-01' then
    raise exception 'Angiv en gyldig fødselsdato.';
  end if;
  if p_category is null or p_category not in ('dame','herre') then
    raise exception 'Vælg en konkurrencekategori.';
  end if;
  perform 1 from tp_next.people where id = me for update;
  select category into previous_category from tp_next.competition_profiles where person_id = me;
  if previous_category is null and p_confirm_name is distinct from true then
    raise exception 'Bekræft, at dit fulde navn er korrekt.';
  end if;
  perform tp_next.update_my_identity(p_full_name, p_birth_date);
  insert into tp_next.competition_profiles (person_id, category)
  values (me, p_category)
  on conflict (person_id) do update set category = excluded.category;
  if previous_category is distinct from p_category then
    insert into tp_next.profile_change_audit (person_id, changed_by, change_kind, old_data, new_data)
    values (me, me, 'identity',
      jsonb_build_object('category', previous_category), jsonb_build_object('category', p_category));
  end if;
end;
$$;

create function tp_next.statistics_shooter_class(p_person_id uuid, p_date date default current_date)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when c.category is not null then c.category ||
      case when tp_next.is_junior_on(p.date_of_birth, p_date) then '_junior' else '' end
    else s.shooter_class
  end
  from tp_next.people p
  left join tp_next.competition_profiles c on c.person_id = p.id
  left join tp_next.person_shooter_classes s on s.person_id = p.id
  where p.id = p_person_id and tp_next.can_read_results(p.id)
    and tp_next.current_person_id() is not null and p_date is not null;
$$;

revoke all on function tp_next.my_profile_setup(),
  tp_next.save_competition_profile(text, date, text, boolean),
  tp_next.statistics_shooter_class(uuid, date) from public, anon;
grant execute on function tp_next.my_profile_setup(),
  tp_next.save_competition_profile(text, date, text, boolean),
  tp_next.statistics_shooter_class(uuid, date) to authenticated;
CREATE OR REPLACE FUNCTION tp_next.update_my_identity(p_full_name text, p_birth_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    me uuid;
    old_record jsonb;
BEGIN

    me := tp_next.current_person_id();

    IF me IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
        USING ERRCODE = '42501';
    END IF;

    IF p_full_name IS NULL
       OR length(trim(p_full_name)) NOT BETWEEN 2 AND 160
    THEN
        RAISE EXCEPTION 'Name must be 2 to 160 characters';
    END IF;

    IF p_birth_date IS NOT NULL
       AND (
           p_birth_date > CURRENT_DATE
           OR p_birth_date < DATE '1900-01-01'
       )
    THEN
        RAISE EXCEPTION 'Invalid date of birth';
    END IF;

    SELECT jsonb_build_object(
        'full_name', full_name,
        'date_of_birth', date_of_birth
    )
    INTO old_record
    FROM tp_next.people
    WHERE id = me
    FOR UPDATE;

    IF p_birth_date IS NULL AND EXISTS (
        SELECT 1 FROM tp_next.competition_profiles WHERE person_id = me
    ) THEN
        RAISE EXCEPTION 'Angiv en gyldig fødselsdato.';
    END IF;

    UPDATE tp_next.people
    SET
        full_name = trim(p_full_name),
        date_of_birth = p_birth_date,
        updated_at = now()
    WHERE id = me;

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
        'identity',
        old_record,
        jsonb_build_object(
            'full_name', trim(p_full_name),
            'date_of_birth', p_birth_date
        )
    );

END;
$function$;
