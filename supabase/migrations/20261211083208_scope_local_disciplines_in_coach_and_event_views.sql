alter policy athlete_disciplines_read on tp_next.athlete_disciplines using (
  tp_next.can_read_results(person_id) and tp_next.can_view_discipline(discipline_code)
);

CREATE OR REPLACE FUNCTION tp_next.coach_athlete_detail(p_athlete_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    result jsonb;
BEGIN

    -- Kontrollér, at brugeren er en tilknyttet træner

    IF (SELECT auth.uid()) IS NULL
       OR NOT tp_next.is_active_group_coach(p_athlete_id)
    THEN
        RAISE EXCEPTION
            'Not authorized to view athlete details'
            USING ERRCODE = '42501';
    END IF;

    -- Hent atletens oplysninger

    SELECT jsonb_build_object(

        'id', p.id,
        'full_name', p.full_name,
        'date_of_birth', p.date_of_birth,
        'status', p.status,
        'joined_on', p.joined_on,

        'first_senior_year',
            tp_next.first_senior_year(p.date_of_birth),

        'is_junior',
            tp_next.is_junior_on(
                p.date_of_birth,
                CURRENT_DATE
            ),

        'email', c.email,
        'phone', c.phone,

        'address_line1', c.address_line1,
        'address_line2', c.address_line2,
        'postal_code', c.postal_code,
        'city', c.city,
        'country_code', c.country_code,

        'avatar_auth_user_id', p.auth_user_id,

        'clubs',
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'name', cl.name,
                            'primary', pc.is_primary
                        )
                        ORDER BY
                            pc.is_primary DESC,
                            cl.name
                    )

                    FROM tp_next.person_clubs pc

                    JOIN tp_next.clubs cl
                        ON cl.id = pc.club_id

                    WHERE pc.person_id = p.id
                ),
                '[]'::jsonb
            ),

        'disciplines',
            COALESCE(
                (
                    SELECT jsonb_agg(
                        d.name ORDER BY d.name
                    )

                    FROM tp_next.athlete_disciplines ad

                    JOIN tp_next.disciplines d
                        ON d.code = ad.discipline_code

                    WHERE ad.person_id = p.id
                      AND tp_next.can_view_discipline(d.code)
                ),
                '[]'::jsonb
            )

    )
    INTO result

    FROM tp_next.people p

    LEFT JOIN tp_next.person_contacts c
        ON c.person_id = p.id

    WHERE p.id = p_athlete_id
      AND p.status = 'active';

    IF result IS NULL THEN
        RAISE EXCEPTION 'Active athlete not found';
    END IF;

    RETURN result;

END;
$function$;

create function tp_next.check_local_event_discipline()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from tp_next.disciplines d
    join tp_next.events e on e.id = new.event_id
    where d.code = new.discipline_code and d.group_id is not null
      and d.group_id is distinct from e.group_id
  ) then
    raise exception 'Disciplinen tilhører en anden gruppe.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function tp_next.check_local_event_discipline() from public, anon, authenticated;

create trigger local_event_discipline_scope
  before insert or update of event_id, discipline_code on tp_next.event_disciplines
  for each row execute function tp_next.check_local_event_discipline();

create trigger local_session_discipline_scope
  before insert or update of event_id, discipline_code on tp_next.activity_sessions
  for each row execute function tp_next.check_local_event_discipline();
