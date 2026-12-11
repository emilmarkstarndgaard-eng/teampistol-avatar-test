alter table tp_next.disciplines
  add column group_id uuid references tp_next.groups(id),
  add column format_family uuid,
  add column format_version integer,
  add constraint local_discipline_format check (
    (group_id is null and format_family is null and format_version is null) or
    (group_id is not null and format_family is not null and format_version is not null and format_version > 0)
  ),
  add unique (format_family, format_version);

create unique index disciplines_current_local_format
  on tp_next.disciplines(format_family) where group_id is not null and active;

alter table tp_next.discipline_segments
  add column max_series_score numeric(7,1),
  add column score_step numeric(2,1),
  add constraint local_series_scoring check (
    (max_series_score is null and score_step is null) or
    (max_series_score is not null and max_series_score > 0 and score_step is not null
      and score_step in (0.1, 1) and mod(max_series_score, score_step) = 0)
  );

create function tp_next.active_discipline_group_member(p_group_id uuid, p_person_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from tp_next.group_memberships m
    join tp_next.people p on p.id = m.person_id and p.status = 'active'
    join tp_next.groups g on g.id = m.group_id and g.active
    join tp_next.organizations o on o.id = g.organization_id and o.active
    where m.group_id = p_group_id and m.person_id = p_person_id and m.status = 'active'
  );
$$;

create function tp_next.can_view_discipline(p_code text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from tp_next.disciplines d where d.code = p_code
      and (d.group_id is null or tp_next.is_current_system_admin()
        or tp_next.active_discipline_group_member(d.group_id, tp_next.current_person_id())
        or exists (select 1 from tp_next.results r
          where r.discipline_code = d.code and r.athlete_person_id = tp_next.current_person_id()
            and r.status = 'final'))
  );
$$;

create function tp_next.can_use_discipline(p_code text, p_athlete uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from tp_next.disciplines d where d.code = p_code
      and (d.group_id is null or (d.active
        and tp_next.can_edit_result(p_athlete)
        and tp_next.active_discipline_group_member(d.group_id, p_athlete)
        and (tp_next.is_current_system_admin()
          or tp_next.active_discipline_group_member(d.group_id, tp_next.current_person_id()))))
  );
$$;

create function tp_next.discipline_catalog()
returns table(code text, name text, active boolean, group_id uuid, group_name text, format_version integer, selectable boolean)
language sql stable security definer set search_path = ''
as $$
  select d.code, d.name, d.active, d.group_id, g.name::text, d.format_version,
    d.active and tp_next.can_use_discipline(d.code, tp_next.current_person_id())
  from tp_next.disciplines d left join tp_next.groups g on g.id = d.group_id
  where tp_next.can_view_discipline(d.code)
  order by d.name, d.format_version desc nulls last;
$$;

alter policy disciplines_read on tp_next.disciplines using (tp_next.can_view_discipline(code));
alter policy segments_read on tp_next.discipline_segments using (tp_next.can_view_discipline(discipline_code));
alter policy results_read on tp_next.results using (
  tp_next.can_read_results(athlete_person_id) and tp_next.can_view_discipline(discipline_code)
);
alter policy results_insert_authorized on tp_next.results with check (
  tp_next.can_edit_result(athlete_person_id) and tp_next.can_use_discipline(discipline_code, athlete_person_id)
);
alter policy results_update_authorized on tp_next.results using (
  tp_next.can_edit_result(athlete_person_id) and tp_next.can_view_discipline(discipline_code)
) with check (tp_next.can_edit_result(athlete_person_id) and tp_next.can_use_discipline(discipline_code, athlete_person_id));

create function tp_next.admin_publish_group_discipline(
  p_group_id uuid, p_name text, p_segments jsonb, p_previous_code text default null
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  previous tp_next.disciplines%rowtype;
  family uuid := gen_random_uuid();
  new_code text := 'local_' || replace(gen_random_uuid()::text, '-', '');
  version integer := 1;
  total_shots integer;
begin
  if not exists (
    select 1 from tp_next.admin_athlete_link_targets() t
    where t.target_type = 'group' and t.target_id = p_group_id
  ) then raise exception 'Du kan kun redigere discipliner i din egen gruppe.' using errcode = '42501'; end if;

  if p_name is null or length(btrim(p_name)) not between 2 and 100
     or jsonb_typeof(p_segments) is distinct from 'array' then
    raise exception 'Angiv disciplinens navn og mindst ét afsnit.';
  end if;
  if jsonb_array_length(p_segments) not between 1 and 12 then
    raise exception 'Angiv mellem 1 og 12 afsnit.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_segments) as s(
      name text, series_count integer, shots_per_series integer, max_series_score numeric, score_step numeric
    )
    where s.name is null or length(btrim(s.name)) not between 1 and 100
      or s.series_count is null or s.series_count not between 1 and 50
      or s.shots_per_series is null or s.shots_per_series not between 1 and 100
      or s.max_series_score is null or s.max_series_score not between 0.1 and 9999
      or s.score_step is null or s.score_step not in (0.1, 1)
      or mod(s.max_series_score, nullif(s.score_step, 0)) <> 0
  ) then raise exception 'Kontrollér serieantal, antal skud og pointregler i hvert afsnit.'; end if;
  select sum(s.series_count * s.shots_per_series) into total_shots
  from jsonb_to_recordset(p_segments) as s(series_count integer, shots_per_series integer);
  if p_previous_code is not null then
    select * into previous from tp_next.disciplines
    where code = p_previous_code and group_id = p_group_id and active for update;
    if not found then raise exception 'Vælg den nyeste version i din egen gruppe.'; end if;
    family := previous.format_family;
    version := previous.format_version + 1;
    update tp_next.disciplines set active = false where code = previous.code;
  end if;
  insert into tp_next.disciplines(code, name, shots, active, group_id, format_family, format_version)
  values(new_code, btrim(p_name), total_shots, true, p_group_id, family, version);
  insert into tp_next.discipline_segments (
    discipline_code, segment_order, name, series_count, shots_per_series, max_series_score, score_step
  )
  select new_code, n, btrim(s.name), s.series_count, s.shots_per_series, s.max_series_score, s.score_step
  from jsonb_array_elements(p_segments) with ordinality as item(value, n)
  cross join lateral jsonb_to_record(item.value) as s(
    name text, series_count integer, shots_per_series integer, max_series_score numeric, score_step numeric
  );
  insert into tp_next.access_audit_log(actor_person_id, action, target_type, target_id, group_id, details)
  values (tp_next.current_person_id(), 'group_discipline_published', 'discipline', family, p_group_id,
    jsonb_build_object('code', new_code, 'version', version));
  return new_code;
end;
$$;

revoke all on function tp_next.active_discipline_group_member(uuid, uuid) from public, anon, authenticated;
revoke all on function tp_next.can_view_discipline(text), tp_next.can_use_discipline(text, uuid),
  tp_next.discipline_catalog(), tp_next.admin_publish_group_discipline(uuid, text, jsonb, text) from public, anon;
grant execute on function tp_next.can_view_discipline(text), tp_next.can_use_discipline(text, uuid),
  tp_next.discipline_catalog(), tp_next.admin_publish_group_discipline(uuid, text, jsonb, text) to authenticated;
CREATE OR REPLACE FUNCTION tp_next.validate_result_series()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r_disc text; s_disc text; n_series integer; n_shots integer; cap numeric; increment numeric;
BEGIN
 SELECT discipline_code INTO r_disc FROM tp_next.results WHERE id=NEW.result_id;
 SELECT discipline_code,series_count,shots_per_series,max_series_score,score_step INTO s_disc,n_series,n_shots,cap,increment
 FROM tp_next.discipline_segments WHERE id=NEW.segment_id;
 IF r_disc IS NULL OR s_disc IS NULL OR r_disc<>s_disc THEN
  RAISE EXCEPTION 'Segment does not belong to result discipline';
 END IF;
 IF NEW.series_number > n_series OR NEW.score > coalesce(cap,n_shots*10) OR (increment IS NOT NULL AND mod(NEW.score,increment) <> 0) THEN
  RAISE EXCEPTION 'Invalid series number or score';
 END IF;
 RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION tp_next.correct_final_result(p_result_id uuid, p_shot_date date, p_shot_time time without time zone, p_kind text, p_at_home boolean, p_duration_minutes integer, p_note text, p_series jsonb, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  old_r tp_next.results%ROWTYPE;
  new_id uuid;
  expected_series integer;
  actual_series integer;
  expected_segments integer;
  actual_segments integer;
BEGIN
  IF auth.uid() IS NULL OR tp_next.current_person_id() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'Correction reason must contain 5 to 1000 characters';
  END IF;

  IF p_shot_date IS NULL OR p_kind NOT IN ('training','competition') THEN
    RAISE EXCEPTION 'Invalid date or result type';
  END IF;

  IF p_duration_minutes IS NOT NULL AND p_duration_minutes < 1 THEN
    RAISE EXCEPTION 'Duration must be a positive number of minutes';
  END IF;

  IF jsonb_typeof(p_series) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Series must be supplied as an array';
  END IF;

  SELECT * INTO old_r
  FROM tp_next.results
  WHERE id=p_result_id
  FOR UPDATE;

  IF NOT FOUND OR old_r.status <> 'final' THEN
    RAISE EXCEPTION 'Only finalized results can be corrected';
  END IF;

  IF NOT tp_next.can_edit_result(old_r.athlete_person_id)
     OR NOT tp_next.can_view_discipline(old_r.discipline_code) THEN
    RAISE EXCEPTION 'Not allowed to correct this result' USING ERRCODE='42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM tp_next.result_revisions
    WHERE original_result_id=p_result_id
  ) THEN
    RAISE EXCEPTION 'This revision has already been replaced; use the latest result';
  END IF;

  SELECT count(*), coalesce(sum(series_count),0)
  INTO expected_segments, expected_series
  FROM tp_next.discipline_segments
  WHERE discipline_code=old_r.discipline_code;

  SELECT count(*), count(DISTINCT segment_id)
  INTO actual_series, actual_segments
  FROM jsonb_to_recordset(p_series) AS x(
    segment_id bigint,
    series_number integer,
    score numeric
  );

  IF actual_series <> expected_series OR actual_segments <> expected_segments THEN
    RAISE EXCEPTION 'Incomplete series program: % of % series, % of % segments',
      actual_series, expected_series, actual_segments, expected_segments;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_series) AS x(
      segment_id bigint,
      series_number integer,
      score numeric
    )
    LEFT JOIN tp_next.discipline_segments ds
      ON ds.id=x.segment_id
     AND ds.discipline_code=old_r.discipline_code
    WHERE ds.id IS NULL
       OR x.series_number < 1
       OR x.series_number > ds.series_count
       OR x.score IS NULL
       OR x.score < 0
       OR x.score > coalesce(ds.max_series_score, ds.shots_per_series*10)
       OR (ds.score_step IS NOT NULL AND mod(x.score, ds.score_step) <> 0)
  ) THEN
    RAISE EXCEPTION 'Invalid series, segment or score';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_series) AS x(
      segment_id bigint,
      series_number integer,
      score numeric
    )
    GROUP BY x.segment_id,x.series_number
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate series supplied';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM tp_next.discipline_segments ds
    CROSS JOIN LATERAL generate_series(1,ds.series_count) n
    WHERE ds.discipline_code=old_r.discipline_code
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_series) AS x(
          segment_id bigint,
          series_number integer,
          score numeric
        )
        WHERE x.segment_id=ds.id AND x.series_number=n
      )
  ) THEN
    RAISE EXCEPTION 'One or more required series are missing';
  END IF;

  INSERT INTO tp_next.results(
    athlete_person_id,discipline_code,shot_date,shot_time,kind,
    at_home,duration_minutes,note,status
  )
  VALUES(
    old_r.athlete_person_id,old_r.discipline_code,p_shot_date,p_shot_time,p_kind,
    coalesce(p_at_home,false),p_duration_minutes,p_note,'draft'
  )
  RETURNING id INTO new_id;

  INSERT INTO tp_next.result_series(result_id,segment_id,series_number,score)
  SELECT new_id,x.segment_id,x.series_number,x.score
  FROM jsonb_to_recordset(p_series) AS x(
    segment_id bigint,
    series_number integer,
    score numeric
  );

  UPDATE tp_next.results SET status='final' WHERE id=new_id;

  INSERT INTO tp_next.result_revisions(
    original_result_id,replacement_result_id,corrected_by,reason
  )
  VALUES(p_result_id,new_id,tp_next.current_person_id(),trim(p_reason));

  RETURN new_id;
END;
$function$;

CREATE OR REPLACE FUNCTION tp_next.set_my_disciplines(p_codes text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    me uuid;
    old_codes text[];
    normalized text[];
BEGIN

    me := tp_next.current_person_id();

    IF me IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
        USING ERRCODE = '42501';
    END IF;

    IF p_codes IS NULL
       OR array_position(p_codes, NULL) IS NOT NULL
    THEN
        RAISE EXCEPTION 'Provide an array of discipline codes';
    END IF;

    SELECT COALESCE(
        array_agg(DISTINCT x ORDER BY x),
        ARRAY[]::text[]
    )
    INTO normalized
    FROM unnest(p_codes) x;

    IF cardinality(normalized) > 20 THEN
        RAISE EXCEPTION 'Too many disciplines';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM unnest(normalized) c
        WHERE NOT EXISTS (
            SELECT 1
            FROM tp_next.disciplines d
            WHERE d.code = c
              AND d.active
              AND tp_next.can_use_discipline(d.code, me)
        )
    ) THEN
        RAISE EXCEPTION 'Unknown or inactive discipline';
    END IF;

    PERFORM 1
    FROM tp_next.people
    WHERE id = me
    FOR UPDATE;

    SELECT COALESCE(
        array_agg(discipline_code ORDER BY discipline_code),
        ARRAY[]::text[]
    )
    INTO old_codes
    FROM tp_next.athlete_disciplines
    WHERE person_id = me;

    DELETE FROM tp_next.athlete_disciplines
    WHERE person_id = me;

    INSERT INTO tp_next.athlete_disciplines (
        person_id,
        discipline_code
    )
    SELECT me, unnest(normalized);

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
        'disciplines',
        to_jsonb(old_codes),
        to_jsonb(normalized)
    );

END;
$function$;

create function tp_next.statistics_discipline_catalog(p_athlete uuid)
returns table(code text, name text, active boolean, group_id uuid, group_name text, format_version integer, can_record boolean)
language sql stable security invoker set search_path = ''
as $$
  select d.code, d.name, d.active, d.group_id, d.group_name, d.format_version,
    d.active and tp_next.can_use_discipline(d.code, p_athlete)
  from tp_next.discipline_catalog() d
  where (d.active and exists (select 1 from tp_next.athlete_disciplines a
    where a.person_id = p_athlete and a.discipline_code = d.code))
    or (d.group_id is not null and exists (select 1 from tp_next.results r
      where r.athlete_person_id = p_athlete and r.discipline_code = d.code and r.status = 'final'))
  order by d.name, d.format_version desc nulls last;
$$;

create function tp_next.record_discipline_result(p_result jsonb, p_series jsonb)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  result_id uuid;
begin
  insert into tp_next.results (
    athlete_person_id, discipline_code, shot_date, shot_time, kind,
    at_home, duration_minutes, note, status
  )
  select t.athlete_person_id, t.discipline_code, t.shot_date, t.shot_time, t.kind,
    coalesce(t.at_home, false), t.duration_minutes, t.note, 'draft'
  from jsonb_to_record(p_result) as t(
    athlete_person_id uuid, discipline_code text, shot_date date, shot_time time,
    kind text, at_home boolean, duration_minutes integer, note text
  )
  returning id into result_id;

  insert into tp_next.result_series (result_id, segment_id, series_number, score)
  select result_id, s.segment_id, s.series_number, s.score
  from jsonb_to_recordset(p_series) as s(segment_id bigint, series_number integer, score numeric);

  update tp_next.results set status = 'final' where id = result_id;
  if not found then raise exception 'Resultatet kunne ikke afsluttes.'; end if;
  return result_id;
end;
$$;

revoke all on function tp_next.statistics_discipline_catalog(uuid),
  tp_next.record_discipline_result(jsonb, jsonb) from public, anon;
grant execute on function tp_next.statistics_discipline_catalog(uuid),
  tp_next.record_discipline_result(jsonb, jsonb) to authenticated;
