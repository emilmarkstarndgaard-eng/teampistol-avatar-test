create table tp_next.event_preregistrations (
 event_id uuid not null references tp_next.events(id) on delete cascade,
 person_id uuid not null references tp_next.people(id),
 invited_by uuid not null references tp_next.people(id),
 reply_by timestamptz not null,
 response text check (response in ('confirmed','declined')),
 responded_at timestamptz,
 primary key (event_id, person_id)
);
alter table tp_next.event_preregistrations enable row level security;
revoke all on tp_next.event_preregistrations from public, anon, authenticated;

alter table tp_next.user_notifications drop constraint user_notifications_kind_check,
 add constraint user_notifications_kind_check check (kind in ('ride_cancelled','session_promoted','event_preregistered'));

create function tp_next.pending_event_seats(p_event_id uuid)
returns bigint language sql stable set search_path = ''
as $$
 select count(*) from tp_next.event_preregistrations i
 join tp_next.people p on p.id=i.person_id and p.status='active'
 join tp_next.events e on e.id=i.event_id
 join tp_next.group_memberships m on m.group_id=e.group_id and m.person_id=i.person_id and m.status='active'
 where i.event_id=p_event_id and i.response is null and i.reply_by>now()
   and exists (select 1 from tp_next.group_role_grants r where r.group_id=e.group_id and r.person_id=i.person_id and r.role='athlete')
$$;
revoke all on function tp_next.pending_event_seats(uuid) from public, anon, authenticated;

create function tp_next.coach_preregister_athlete(p_event_id uuid,p_person_id uuid,p_reply_by timestamptz)
returns void language plpgsql security definer set search_path = ''
as $$
declare
 e tp_next.events%rowtype;
begin
 select * into e from tp_next.events where id=p_event_id for update;
 if not found or not tp_next.is_event_group_coach(e.group_id) then
  raise exception 'Kun gruppetrænere kan forhåndstilmelde.' using errcode='42501';
 end if;
 if e.visibility<>'open' or p_reply_by is null or p_reply_by<=now() or p_reply_by>e.starts_at then
  raise exception 'Offentliggør aktiviteten, og vælg en svarfrist før den starter.';
 end if;
 if not exists (
  select 1 from tp_next.people p
  join tp_next.group_memberships m on m.person_id=p.id and m.group_id=e.group_id and m.status='active'
  join tp_next.group_role_grants r on r.person_id=p.id and r.group_id=e.group_id and r.role='athlete'
  where p.id=p_person_id and p.status='active'
 ) then raise exception 'Vælg en aktiv skytte fra gruppen.'; end if;
 if exists (select 1 from tp_next.event_participants ep where ep.event_id=e.id and ep.person_id=p_person_id and ep.status in ('registered','selected'))
    or exists (select 1 from tp_next.event_preregistrations i where i.event_id=e.id and i.person_id=p_person_id and i.response is null and i.reply_by>now()) then
  raise exception 'Skytten har allerede en plads.';
 end if;
 if e.event_type<>'competition' and e.capacity is not null and
   (select count(*) from tp_next.event_participants ep where ep.event_id=e.id and ep.participates_as_shooter and ep.status in ('registered','selected'))
   + tp_next.pending_event_seats(e.id) >= e.capacity then
  raise exception 'Der er ingen ledige pladser.';
 end if;
 insert into tp_next.event_preregistrations(event_id,person_id,invited_by,reply_by)
 values(e.id,p_person_id,tp_next.current_person_id(),p_reply_by)
 on conflict(event_id,person_id) do update set invited_by=excluded.invited_by,reply_by=excluded.reply_by,response=null,responded_at=null;
 insert into tp_next.user_notifications(recipient_person_id,kind,title,body,related_event_id)
 values(p_person_id,'event_preregistered','Du er forhåndstilmeldt',
        'Bekræft eller afvis din plads til '||e.title||' inden svarfristen på tilmeldingssiden.',e.id);
end;
$$;

create function tp_next.reply_to_event_preregistration(p_event_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
 e tp_next.events%rowtype;
 me uuid := tp_next.current_person_id();
begin
 select * into e from tp_next.events where id=p_event_id for update;
 if not found or me is null or p_accept is null or e.visibility<>'open' or not tp_next.can_read_event(e.id) then
  raise exception 'Forhåndstilmeldingen er ikke tilgængelig.' using errcode='42501';
 end if;
 if p_accept and not exists (select 1 from tp_next.group_role_grants r where r.group_id=e.group_id and r.person_id=me and r.role='athlete') then
  raise exception 'Du kan kun bekræfte som skytte i gruppen.';
 end if;
 update tp_next.event_preregistrations
 set response=case when p_accept then 'confirmed' else 'declined' end,responded_at=now()
 where event_id=e.id and person_id=me and response is null and reply_by>now();
 if not found then raise exception 'Svarfristen er udløbet, eller der er allerede registreret et svar.'; end if;
 if p_accept then
  insert into tp_next.event_participants(event_id,person_id,status,participates_as_shooter)
  values(e.id,me,'registered',true)
  on conflict(event_id,person_id) do update set status='registered',participates_as_shooter=true,registered_at=now();
 end if;
end;
$$;

create function tp_next.event_preregistration_status(p_event_id uuid)
returns table(person_id uuid,full_name text,reply_by timestamptz,status text)
language sql stable security definer set search_path = ''
as $$
 select i.person_id,p.full_name::text,i.reply_by,
  case when i.response='declined' or (i.response='confirmed' and ep.status='cancelled') then 'declined'
       when i.response='confirmed' then 'confirmed'
       when i.reply_by<=now() then 'expired'
       else 'pending' end
 from tp_next.event_preregistrations i
 join tp_next.events e on e.id=i.event_id
 join tp_next.people p on p.id=i.person_id and p.status='active'
 left join tp_next.event_participants ep on ep.event_id=i.event_id and ep.person_id=i.person_id
 where i.event_id=p_event_id
   and (tp_next.is_event_group_coach(e.group_id) or (i.person_id=tp_next.current_person_id() and tp_next.can_read_event(e.id)))
 order by p.full_name,p.id
$$;

create function tp_next.my_preregistration_notification_links()
returns table(id uuid,event_id uuid)
language sql stable security definer set search_path = ''
as $$
 select n.id,n.related_event_id from tp_next.user_notifications n
 where n.recipient_person_id=tp_next.current_person_id() and n.kind='event_preregistered'
 order by n.created_at desc limit 100
$$;

create table tp_next.coach_interactions (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references tp_next.groups(id) on delete cascade,
 athlete_id uuid not null references tp_next.people(id),
 author_id uuid not null references tp_next.people(id),
 kind text not null check (kind in ('instruction','coaching','conversation')),
 interaction_date date not null,
 description text not null check (length(btrim(description)) between 1 and 5000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index coach_interactions_group_athlete_date on tp_next.coach_interactions(group_id,athlete_id,interaction_date desc);
alter table tp_next.coach_interactions enable row level security;
revoke all on tp_next.coach_interactions from public, anon, authenticated;

create function tp_next.coach_interaction_access(p_group uuid,p_athlete uuid)
returns boolean language sql stable set search_path = ''
as $$
 select tp_next.is_event_group_coach(p_group)
   and exists(select 1 from tp_next.my_coach_roster() r where r.group_id=p_group and r.athlete_id=p_athlete)
$$;
revoke all on function tp_next.coach_interaction_access(uuid,uuid) from public, anon, authenticated;

create function tp_next.list_coach_interactions(p_group uuid,p_athlete uuid)
returns table(id uuid,kind text,interaction_date date,description text,author_name text,can_edit boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
 if not tp_next.coach_interaction_access(p_group,p_athlete) then
  raise exception 'Du har ikke adgang til trænerinteraktioner for denne skytte i gruppen.' using errcode='42501';
 end if;
 return query select i.id,i.kind,i.interaction_date,i.description,p.full_name::text,i.author_id=tp_next.current_person_id()
 from tp_next.coach_interactions i join tp_next.people p on p.id=i.author_id
 where i.group_id=p_group and i.athlete_id=p_athlete
 order by i.interaction_date desc,i.created_at desc,i.id;
end;
$$;

create function tp_next.save_coach_interaction(p_group uuid,p_athlete uuid,p_kind text,p_date date,p_description text,p_id uuid default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
 if not tp_next.coach_interaction_access(p_group,p_athlete) then
  raise exception 'Du har ikke adgang til trænerinteraktioner for denne skytte i gruppen.' using errcode='42501';
 end if;
 if p_id is null then
  insert into tp_next.coach_interactions(group_id,athlete_id,author_id,kind,interaction_date,description)
  values(p_group,p_athlete,tp_next.current_person_id(),p_kind,p_date,btrim(p_description));
 else
  update tp_next.coach_interactions set kind=p_kind,interaction_date=p_date,description=btrim(p_description),updated_at=now()
  where id=p_id and group_id=p_group and athlete_id=p_athlete and author_id=tp_next.current_person_id();
  if not found then raise exception 'Du kan kun rette dine egne interaktioner.' using errcode='42501'; end if;
 end if;
end;
$$;

revoke all on function tp_next.coach_preregister_athlete(uuid,uuid,timestamptz), tp_next.reply_to_event_preregistration(uuid,boolean),
 tp_next.event_preregistration_status(uuid), tp_next.my_preregistration_notification_links(),
 tp_next.list_coach_interactions(uuid,uuid), tp_next.save_coach_interaction(uuid,uuid,text,date,text,uuid)
 from public,anon,authenticated;
grant execute on function tp_next.coach_preregister_athlete(uuid,uuid,timestamptz), tp_next.reply_to_event_preregistration(uuid,boolean),
 tp_next.event_preregistration_status(uuid), tp_next.my_preregistration_notification_links(),
 tp_next.list_coach_interactions(uuid,uuid), tp_next.save_coach_interaction(uuid,uuid,text,date,text,uuid) to authenticated;

CREATE OR REPLACE FUNCTION tp_next.register_for_group_event(p_event_id uuid, p_disciplines text[], p_days date[])
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE
    v_event tp_next.events%ROWTYPE;
    v_person uuid;
    v_taken integer;
    v_status text;
    v_is_athlete boolean;
    v_is_coach boolean;

BEGIN

    v_person := tp_next.current_person_id();

    IF v_person IS NULL THEN
        RAISE EXCEPTION 'Login required'
        USING ERRCODE = '42501';
    END IF;

    -- Find og lås aktiviteten

    SELECT *
    INTO v_event
    FROM tp_next.events
    WHERE id = p_event_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_event.visibility <> 'open'
       OR v_event.registration_status <> 'open'
       OR (
           v_event.registration_deadline IS NOT NULL
           AND now() > v_event.registration_deadline
       )
    THEN
        RAISE EXCEPTION 'Registration closed';
    END IF;

    -- Kontrollér atletrolle

    SELECT EXISTS (
        SELECT 1
        FROM tp_next.group_memberships gm
        JOIN tp_next.group_role_grants gr
          ON gr.person_id = gm.person_id
         AND gr.group_id = gm.group_id
        WHERE gm.person_id = v_person
          AND gm.group_id = v_event.group_id
          AND gm.status = 'active'
          AND gr.role = 'athlete'
    )
    INTO v_is_athlete;

    -- Kontrollér trænerrolle

    v_is_coach := COALESCE(
        tp_next.is_event_group_coach(v_event.group_id),
        false
    );

    -- Begge roller må tilmelde sig

    IF NOT (v_is_athlete OR v_is_coach) THEN
        RAISE EXCEPTION
            'Active athlete or coach membership required'
        USING ERRCODE = '42501';
    END IF;

    -- Kontrollér valgte discipliner og dage

    IF p_disciplines IS NULL
       OR p_days IS NULL
       OR cardinality(p_disciplines) NOT BETWEEN 1 AND 20
       OR cardinality(p_days) NOT BETWEEN 1 AND 30
       OR array_position(p_disciplines, NULL) IS NOT NULL
       OR array_position(p_days, NULL) IS NOT NULL
    THEN
        RAISE EXCEPTION
            'Select at least one discipline and day';
    END IF;

    -- Disciplinerne skal tilbydes

    IF EXISTS (
        SELECT 1
        FROM unnest(p_disciplines) AS x(code)
        WHERE NOT EXISTS (
            SELECT 1
            FROM tp_next.event_disciplines ed
            WHERE ed.event_id = p_event_id
              AND ed.discipline_code = x.code
        )
    )
    THEN
        RAISE EXCEPTION 'Discipline not offered';
    END IF;

    -- Dagene skal tilbydes

    IF EXISTS (
        SELECT 1
        FROM unnest(p_days) AS x(day)
        WHERE NOT EXISTS (
            SELECT 1
            FROM tp_next.event_days d
            WHERE d.event_id = p_event_id
              AND d.event_day = x.day
        )
    )
    THEN
        RAISE EXCEPTION 'Day not offered';
    END IF;

    -- Undgå dobbeltregistrering

    IF EXISTS (
        SELECT 1
        FROM tp_next.event_participants ep
        WHERE ep.event_id = p_event_id
          AND ep.person_id = v_person
    )
    THEN
        RAISE EXCEPTION
            'Already registered; use change registration';
    END IF;

    -- Bevar eksisterende kapacitetsberegning


        SELECT COUNT(DISTINCT ep.person_id) + tp_next.pending_event_seats(p_event_id)
        INTO v_taken
        FROM tp_next.event_participants ep
        WHERE ep.event_id = p_event_id
          AND ep.participates_as_shooter = true
          AND ep.status IN ('registered', 'selected');



        IF v_event.event_type = 'competition'
           OR v_event.capacity IS NULL
           OR v_taken < v_event.capacity
        THEN

        v_status := 'registered';

    ELSIF v_event.allow_waitlist THEN
        v_status := 'waitlisted';

    ELSE
        RAISE EXCEPTION 'Event is full';
    END IF;

    -- Opret skytte-deltagelse

    INSERT INTO tp_next.event_participants (
        event_id,
        person_id,
        status,
        participates_as_shooter,
        participates_as_coach
    )
    VALUES (
        p_event_id,
        v_person,
        v_status,
        true,
        false
    );

    -- Gem discipliner

    INSERT INTO tp_next.event_participant_disciplines (
        event_id,
        person_id,
        discipline_code
    )
    SELECT
        p_event_id,
        v_person,
        x.code
    FROM (
        SELECT DISTINCT unnest(p_disciplines) AS code
    ) x;

    -- Gem deltagelsesdage

    INSERT INTO tp_next.event_participant_days (
        event_id,
        person_id,
        event_day
    )
    SELECT
        p_event_id,
        v_person,
        x.day
    FROM (
        SELECT DISTINCT unnest(p_days) AS day
    ) x;

    RETURN v_status;

END;

$function$;

CREATE OR REPLACE FUNCTION tp_next.cancel_my_event_registration(p_event_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    e tp_next.events%ROWTYPE;
    me uuid;
    old_status text;
    next_person uuid;
    occupied bigint;
BEGIN

    me := tp_next.current_person_id();

    IF me IS NULL THEN
        RAISE EXCEPTION 'Login required'
        USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO e
    FROM tp_next.events
    WHERE id = p_event_id
    FOR UPDATE;

    IF NOT FOUND
       OR e.visibility <> 'open'
       OR (
           e.registration_deadline IS NOT NULL
           AND now() > e.registration_deadline
       )
    THEN
        RAISE EXCEPTION 'Cancellation is closed'
        USING ERRCODE = '42501';
    END IF;

    SELECT ep.status
    INTO old_status
    FROM tp_next.event_participants ep
    WHERE ep.event_id = e.id
      AND ep.person_id = me
    FOR UPDATE;

    IF old_status IS NULL
       OR old_status = 'cancelled'
    THEN
        RAISE EXCEPTION 'No active registration'
        USING ERRCODE = '42501';
    END IF;

    -- Fjern atletens aktivitetspas

    DELETE FROM tp_next.activity_session_signups x
    USING tp_next.activity_sessions s
    WHERE x.session_id = s.id
      AND s.event_id = e.id
      AND x.person_id = me;

    -- Afmeld hele aktiviteten

    UPDATE tp_next.event_participants
    SET status = 'cancelled'
    WHERE event_id = e.id
      AND person_id = me;

    -- Bevar eksisterende ventelisteoprykning

    IF old_status = 'registered'
       AND e.capacity IS NOT NULL
    THEN

        SELECT COUNT(*) + tp_next.pending_event_seats(e.id)
        INTO occupied
        FROM tp_next.event_participants ep
        WHERE ep.event_id = e.id
          AND ep.status IN ('registered', 'selected');

        IF occupied < e.capacity THEN

            SELECT ep.person_id
            INTO next_person
            FROM tp_next.event_participants ep
            WHERE ep.event_id = e.id
              AND ep.status = 'waitlisted'
            ORDER BY ep.registered_at, ep.person_id
            LIMIT 1
            FOR UPDATE;

            IF next_person IS NOT NULL THEN

                UPDATE tp_next.event_participants
                SET status = 'registered'
                WHERE event_id = e.id
                  AND person_id = next_person;

            END IF;

        END IF;

    END IF;

END;
$function$;

CREATE OR REPLACE FUNCTION tp_next.register_event_with_sessions(p_event_id uuid, p_session_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE
    v_person uuid;
    v_event tp_next.events%ROWTYPE;
    v_session tp_next.activity_sessions%ROWTYPE;
    v_status text;
    v_taken bigint;
    v_ids uuid[];
    v_id uuid;
    v_is_athlete boolean;
    v_is_coach boolean;

BEGIN

    -- 1. Identificer brugeren

    v_person := tp_next.current_person_id();

    IF v_person IS NULL THEN
        RAISE EXCEPTION 'Login required'
        USING ERRCODE = '42501';
    END IF;


    -- 2. Find og laas aktiviteten

    SELECT e.*
    INTO v_event
    FROM tp_next.events AS e
    WHERE e.id = p_event_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_event.visibility <> 'open'
       OR v_event.registration_status <> 'open'
       OR (
           v_event.registration_deadline IS NOT NULL
           AND now() > v_event.registration_deadline
       )
    THEN
        RAISE EXCEPTION 'Registration closed'
        USING ERRCODE = '42501';
    END IF;


    -- 3. Kontroller aktiv atletrolle

    SELECT EXISTS (
        SELECT 1
        FROM tp_next.people AS p
        JOIN tp_next.group_memberships AS gm
          ON gm.person_id = p.id
         AND gm.group_id = v_event.group_id
         AND gm.status = 'active'
        JOIN tp_next.group_role_grants AS gr
          ON gr.person_id = p.id
         AND gr.group_id = v_event.group_id
         AND gr.role = 'athlete'
        WHERE p.id = v_person
          AND p.status = 'active'
    )
    INTO v_is_athlete;


    -- 4. Kontroller traenerrettigheder

    v_is_coach := COALESCE(
        tp_next.is_event_group_coach(
            v_event.group_id
        ),
        false
    );


    -- 5. Begge brugergrupper kan deltage som skytter

    IF NOT (v_is_athlete OR v_is_coach) THEN
        RAISE EXCEPTION
            'Active athlete or coach membership required'
        USING ERRCODE = '42501';
    END IF;


    -- 6. Kontroller valgte skydetider

    IF p_session_ids IS NULL
       OR cardinality(p_session_ids) NOT BETWEEN 1 AND 30
       OR array_position(p_session_ids, NULL) IS NOT NULL
    THEN
        RAISE EXCEPTION
            'Choose between 1 and 30 sessions';
    END IF;


    -- 7. Fjern dubletter til kontrol

    SELECT array_agg(
        DISTINCT requested.id
        ORDER BY requested.id
    )
    INTO v_ids
    FROM unnest(p_session_ids) AS requested(id);

    IF cardinality(v_ids) <> cardinality(p_session_ids) THEN
        RAISE EXCEPTION
            'Duplicate sessions are not allowed';
    END IF;


    -- 8. Kontroller hver skydetid

    FOREACH v_id IN ARRAY v_ids
    LOOP

        SELECT s.*
        INTO v_session
        FROM tp_next.activity_sessions AS s
        WHERE s.id = v_id
        FOR UPDATE;

        IF NOT FOUND
           OR v_session.event_id <> p_event_id
        THEN
            RAISE EXCEPTION
                'Session does not belong to this activity';
        END IF;


        -- 9. Kontroller kapacitet

        IF v_session.capacity IS NOT NULL THEN

            SELECT COUNT(*)
            INTO v_taken
            FROM tp_next.activity_session_signups AS x
            WHERE x.session_id = v_id;

            IF v_taken >= v_session.capacity
               AND NOT EXISTS (
                   SELECT 1
                   FROM tp_next.activity_session_signups AS x
                   WHERE x.session_id = v_id
                     AND x.person_id = v_person
               )
            THEN
                RAISE EXCEPTION
                    'One of the selected sessions is full';
            END IF;

        END IF;

    END LOOP;


    -- 10. Kontroller overlappende skydetider

    IF EXISTS (
        SELECT 1
        FROM tp_next.activity_sessions AS a
        JOIN tp_next.activity_sessions AS b
          ON a.id < b.id
        WHERE a.id = ANY(v_ids)
          AND b.id = ANY(v_ids)
          AND (
              (
                  v_event.event_type = 'competition'
                  AND a.discipline_code IS NOT NULL
                  AND a.discipline_code = b.discipline_code
              )
              OR (
                  a.session_date = b.session_date
                  AND a.starts_at IS NOT NULL
                  AND b.starts_at IS NOT NULL
                  AND a.starts_at < b.ends_at
                  AND b.starts_at < a.ends_at
              )
          )
    )
    THEN
        RAISE EXCEPTION
            'Selected sessions overlap or repeat a discipline';
    END IF;


    -- 11. Beskyt eksisterende skydetidsvalg

    IF EXISTS (
        SELECT 1
        FROM tp_next.activity_session_signups AS x
        JOIN tp_next.activity_sessions AS s
          ON s.id = x.session_id
        WHERE x.person_id = v_person
          AND s.event_id = p_event_id
    )
    AND (
        (
            SELECT COUNT(*)
            FROM tp_next.activity_session_signups AS x
            JOIN tp_next.activity_sessions AS s
              ON s.id = x.session_id
            WHERE x.person_id = v_person
              AND s.event_id = p_event_id
        ) <> cardinality(v_ids)

        OR EXISTS (
            SELECT 1
            FROM unnest(v_ids) AS requested(id)
            WHERE NOT EXISTS (
                SELECT 1
                FROM tp_next.activity_session_signups AS x
                WHERE x.session_id = requested.id
                  AND x.person_id = v_person
            )
        )
    )
    THEN
        RAISE EXCEPTION
            'Existing selections differ; use the change flow';
    END IF;


    -- 12. Kontroller eksisterende aktivitetstilmelding

    SELECT ep.status
    INTO v_status
    FROM tp_next.event_participants AS ep
    WHERE ep.event_id = p_event_id
      AND ep.person_id = v_person;

    IF v_status IS NOT NULL
       AND v_status <> 'registered'
    THEN
        RAISE EXCEPTION
            'Existing registration status requires coach review';
    END IF;


    -- 13. Opret aktivitetstilmelding ved behov

    IF v_status IS NULL THEN


        IF v_event.event_type <> 'competition'
           AND v_event.capacity IS NOT NULL
        THEN

            SELECT COUNT(DISTINCT ep.person_id) + tp_next.pending_event_seats(p_event_id)
            INTO v_taken
            FROM tp_next.event_participants ep
            WHERE ep.event_id = p_event_id
              AND ep.participates_as_shooter = true
              AND ep.status IN (
                  'registered',
                  'selected'
              );


            IF v_taken >= v_event.capacity THEN
                RAISE EXCEPTION
                    'Activity is full; waitlist handled separately';
            END IF;

        END IF;


        INSERT INTO tp_next.event_participants (
            event_id,
            person_id,
            status,
            participates_as_shooter,
            participates_as_coach
        )
        VALUES (
            p_event_id,
            v_person,
            'registered',
            true,
            false
        );

    ELSE

        -- Eksisterende deltager registreres ogsaa
        -- som skytte uden at aendre traenerdeltagelsen.

        UPDATE tp_next.event_participants
        SET participates_as_shooter = true
        WHERE event_id = p_event_id
          AND person_id = v_person;

    END IF;


    -- 14. Registrer skydetider

    INSERT INTO tp_next.activity_session_signups (
        session_id,
        person_id
    )
    SELECT
        requested.id,
        v_person
    FROM unnest(v_ids) AS requested(id)

    ON CONFLICT (session_id, person_id)
    DO NOTHING;

END;

$function$;

CREATE OR REPLACE FUNCTION tp_next.enforce_registration_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_event tp_next.events%ROWTYPE;
    v_event_id uuid;
    v_new_status text;
BEGIN
    IF TG_TABLE_NAME = 'event_participants' THEN

        v_event_id := NEW.event_id;
        v_new_status := NEW.status;

        IF TG_OP = 'UPDATE' THEN
            IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
                RETURN NEW;
            END IF;
        END IF;

        IF v_new_status NOT IN ('registered', 'waitlisted') THEN
            RETURN NEW;
        END IF;

    ELSIF TG_TABLE_NAME = 'activity_session_signups' THEN

        SELECT s.event_id
        INTO v_event_id
        FROM tp_next.activity_sessions AS s
        WHERE s.id = NEW.session_id;

    ELSIF TG_TABLE_NAME = 'activity_session_waitlist' THEN

        SELECT s.event_id
        INTO v_event_id
        FROM tp_next.activity_sessions AS s
        WHERE s.id = NEW.session_id;

    ELSE
        RAISE EXCEPTION 'Unexpected registration table';
    END IF;

    SELECT e.*
    INTO v_event
    FROM tp_next.events AS e
    WHERE e.id = v_event_id;

    if tg_table_name = 'event_participants' and found then
        if exists (
            select 1 from tp_next.event_preregistrations i where i.event_id = v_event_id
              and i.person_id = new.person_id and i.response is null and i.reply_by > now()
        ) then
            raise exception 'Svar på din forhåndstilmelding før du tilmelder dig.';
        end if;
        if v_new_status = 'registered' and v_event.visibility = 'open' and exists (
            select 1 from tp_next.event_preregistrations i where i.event_id = v_event_id
              and i.person_id = new.person_id and i.person_id = tp_next.current_person_id()
              and i.response = 'confirmed' and i.responded_at = now()
        ) then
            return new;
        end if;
    end if;

    IF NOT FOUND
       OR v_event.visibility <> 'open'
       OR v_event.registration_status <> 'open'
       OR (
           v_event.registration_deadline IS NOT NULL
           AND now() > v_event.registration_deadline
       )
    THEN
        RAISE EXCEPTION 'Tilmeldingen er lukket'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION tp_next.can_register_shooter_for_event(p_event_id uuid, p_person_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE
    v_event tp_next.events%ROWTYPE;
    v_occupied bigint;
    v_already_registered boolean;

BEGIN

    -- Find aktiviteten

    SELECT e.*
    INTO v_event
    FROM tp_next.events e
    WHERE e.id = p_event_id;

    IF NOT FOUND THEN
        RETURN false;
    END IF;


    -- Kontrollér person

    IF p_person_id IS NULL THEN
        RETURN false;
    END IF;


    -- Kontrollér aktiv person

    IF NOT EXISTS (
        SELECT 1
        FROM tp_next.people p
        WHERE p.id = p_person_id
          AND p.status = 'active'
    ) THEN
        RETURN false;
    END IF;


    -- Kontrollér eksisterende skyttetilmelding

    SELECT EXISTS (
        SELECT 1
        FROM tp_next.event_participants ep
        WHERE ep.event_id = p_event_id
          AND ep.person_id = p_person_id
          AND ep.participates_as_shooter = true
          AND ep.status IN (
              'registered',
              'selected'
          )
    )
    INTO v_already_registered;


    -- Eksisterende plads bevares

    IF v_already_registered THEN
        RETURN true;
    END IF;


    -- Stævner:
    -- Ingen samlet kapacitetsbegrænsning

    IF v_event.event_type = 'competition' THEN
        RETURN true;
    END IF;


    -- Samlinger uden samlet kapacitet

    IF v_event.event_type = 'camp'
       AND v_event.capacity IS NULL
    THEN
        RETURN true;
    END IF;


    -- Samlinger med samlet kapacitet

    IF v_event.event_type = 'camp' THEN

        SELECT COUNT(DISTINCT ep.person_id) + tp_next.pending_event_seats(p_event_id)
        INTO v_occupied

        FROM tp_next.event_participants ep

        WHERE ep.event_id = p_event_id

          AND ep.participates_as_shooter = true

          AND ep.status IN (
              'registered',
              'selected'
          );


        RETURN v_occupied < v_event.capacity;

    END IF;


    -- Andre aktivitetstyper:
    -- Bevar den eksisterende kapacitetsregel

    IF v_event.capacity IS NULL THEN
        RETURN true;
    END IF;


    SELECT COUNT(DISTINCT ep.person_id) + tp_next.pending_event_seats(p_event_id)
    INTO v_occupied

    FROM tp_next.event_participants ep

    WHERE ep.event_id = p_event_id

      AND ep.participates_as_shooter = true

      AND ep.status IN (
          'registered',
          'selected'
      );


    RETURN v_occupied < v_event.capacity;

END;

$function$;

CREATE OR REPLACE FUNCTION tp_next.registration_capacity_status(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE
    v_person uuid;
    v_event tp_next.events%ROWTYPE;

    v_occupied bigint;
    v_my_status text;
    v_my_shooter boolean;

    v_effective_capacity integer;
    v_event_full boolean;
    v_sessions jsonb;

BEGIN

    v_person := tp_next.current_person_id();

    IF v_person IS NULL THEN
        RAISE EXCEPTION 'Login required'
        USING ERRCODE = '42501';
    END IF;

    SELECT e.*
    INTO v_event
    FROM tp_next.events e
    WHERE e.id = p_event_id;

    IF NOT FOUND
       OR NOT COALESCE(
           tp_next.can_read_event(p_event_id),
           false
       )
    THEN
        RAISE EXCEPTION 'Event not accessible'
        USING ERRCODE = '42501';
    END IF;

    -- Hent brugerens skyttetilmelding

    SELECT
        ep.status,
        ep.participates_as_shooter
    INTO
        v_my_status,
        v_my_shooter
    FROM tp_next.event_participants ep
    WHERE ep.event_id = p_event_id
      AND ep.person_id = v_person;

    -- Tæl kun aktive skytter

    SELECT COUNT(DISTINCT ep.person_id) + tp_next.pending_event_seats(p_event_id)
    INTO v_occupied
    FROM tp_next.event_participants ep
    WHERE ep.event_id = p_event_id
      AND ep.participates_as_shooter = true
      AND ep.status IN (
          'registered',
          'selected'
      );

    -- Stævner har ingen samlet kapacitetsbegrænsning.
    -- Andre aktivitetstyper beholder deres begrænsning.

    IF v_event.event_type = 'competition' THEN
        v_effective_capacity := NULL;
    ELSE
        v_effective_capacity := v_event.capacity;
    END IF;

    v_event_full :=
        v_effective_capacity IS NOT NULL
        AND v_occupied >= v_effective_capacity;

    -- Beregn kapacitet for hver session

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(

                'session_id', x.session_id,

                'capacity', x.capacity,

                'occupied', x.occupied,

                'available',
                    CASE
                        WHEN x.capacity IS NULL
                            THEN NULL
                        ELSE GREATEST(
                            x.capacity - x.occupied,
                            0
                        )
                    END,

                'is_full',
                    x.capacity IS NOT NULL
                    AND x.occupied >= x.capacity,

                'my_signup', x.my_signup,

                'my_waitlist', x.my_waitlist,

                'can_register_directly',
                    (
                        (
                            NOT v_event_full
                            OR COALESCE(
                                v_my_shooter
                                AND v_my_status IN (
                                    'registered',
                                    'selected'
                                ),
                                false
                            )
                        )
                        AND (
                            x.capacity IS NULL
                            OR x.occupied < x.capacity
                            OR x.my_signup
                        )
                    )

            )
            ORDER BY
                x.session_date,
                x.starts_at,
                x.session_id
        ),
        '[]'::jsonb
    )
    INTO v_sessions

    FROM (
        SELECT
            s.id AS session_id,
            s.session_date,
            s.starts_at,
            s.capacity,

            (
                SELECT COUNT(DISTINCT a.person_id)
                FROM tp_next.activity_session_signups a
                WHERE a.session_id = s.id
            ) AS occupied,

            EXISTS (
                SELECT 1
                FROM tp_next.activity_session_signups a
                WHERE a.session_id = s.id
                  AND a.person_id = v_person
            ) AS my_signup,

            EXISTS (
                SELECT 1
                FROM tp_next.activity_session_waitlist w
                WHERE w.session_id = s.id
                  AND w.person_id = v_person
            ) AS my_waitlist

        FROM tp_next.activity_sessions s
        WHERE s.event_id = p_event_id

    ) AS x;

    RETURN jsonb_build_object(

        'event_id', p_event_id,

        'event_type', v_event.event_type,

        'registration_open',
            COALESCE(
                tp_next.is_event_registration_open(p_event_id),
                false
            ),

        -- Faktisk konfigureret kapacitet
        'configured_event_capacity', v_event.capacity,

        -- Kapacitet anvendt ved tilmelding
        'event_capacity', v_effective_capacity,

        'event_occupied', v_occupied,

        'event_available',
            CASE
                WHEN v_effective_capacity IS NULL
                    THEN NULL
                ELSE GREATEST(
                    v_effective_capacity - v_occupied,
                    0
                )
            END,

        'event_full', v_event_full,

        'allow_waitlist', v_event.allow_waitlist,

        'my_registration_status', v_my_status,

        'my_shooter_registration',
            COALESCE(v_my_shooter, false),

        'sessions', v_sessions

    );

END;

$function$;
