-- No backfill. Application users only access checked RPCs.
create schema performio_mail;
revoke all on schema performio_mail from public,anon,authenticated;
create table performio_mail.settings(
 person uuid references tp_next.people on delete cascade,category text not null,enabled boolean not null,primary key(person,category));
create table performio_mail.config(key text primary key,value text not null);
create table performio_mail.test_recipients(person uuid primary key references tp_next.people on delete cascade,address text not null);
create table performio_mail.jobs(
 id uuid primary key default gen_random_uuid(),
 notice uuid unique references tp_next.user_notifications on delete cascade,
 person uuid references tp_next.people on delete cascade,
 event uuid references tp_next.events on delete cascade,
 agreement uuid references tp_next.athlete_agreements on delete cascade,
 actor uuid,kind text not null,category text not null,subject text not null,body text not null,
 source text unique not null,created timestamptz not null default now(),due timestamptz default now()+interval '60 seconds',
 deadline timestamptz,important boolean default false,attempts int default 0,
 state text not null default 'internal' check(state in ('internal','blocked','pending','sending','accepted','delivered','failed','bounced')),
 provider text unique,issue text,lease uuid,first_try timestamptz);
create index mail_due on performio_mail.jobs(due) where state in ('pending','sending');
create index mail_deadlines on performio_mail.jobs(deadline) where kind='event_preregistered';
create index mail_history on performio_mail.jobs(created desc);
create index mail_related on performio_mail.jobs(event,category,created);
create table performio_mail.cancelled(event uuid primary key references tp_next.events on delete cascade);
alter table performio_mail.settings enable row level security;
alter table performio_mail.config enable row level security;
alter table performio_mail.test_recipients enable row level security;
alter table performio_mail.jobs enable row level security;
alter table performio_mail.cancelled enable row level security;
revoke all on all tables in schema performio_mail from public,anon,authenticated;
alter table tp_next.user_notifications drop constraint user_notifications_kind_check,
 add constraint user_notifications_kind_check check(kind in ('event_preregistered','ride_cancelled','session_promoted','communication'));

create function tp_next.communication_settings(p_category text default null,p_enabled boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=tp_next.current_person_id(); defaults jsonb:='{"invites":true,"registrations":true,"changes":true,"reminders":true,"agreements":true,"program":false,"transport":false,"overnight":false}';
begin
 if me is null then raise insufficient_privilege;end if;
 if p_category is not null then
  if not defaults ? p_category or p_enabled is null then raise invalid_parameter_value;end if;
  insert into performio_mail.settings values(me,p_category,p_enabled)
  on conflict(person,category) do update set enabled=excluded.enabled;
 end if;
 return jsonb_build_object('explicit',(select coalesce(jsonb_object_agg(category,enabled),'{}') from performio_mail.settings where person=me))||defaults||coalesce((select jsonb_object_agg(category,enabled) from performio_mail.settings where person=me),'{}');
end $$;

create function performio_mail.access(p uuid,e uuid,a uuid,k text,deadline timestamptz)
returns boolean language sql stable set search_path='' as $$
 select exists(
 select from tp_next.people u join tp_next.group_memberships m on m.person_id=u.id and m.status='active'
 join tp_next.groups g on g.id=m.group_id and g.active
 join tp_next.organizations o on o.id=g.organization_id and o.active
 where u.id=p and u.status='active' and (
 (a is not null and exists(select from tp_next.athlete_agreements ag
 join tp_next.group_memberships am on am.person_id=ag.athlete_person_id and am.group_id=g.id and am.status='active'
 join tp_next.people ap on ap.id=am.person_id and ap.status='active'
 where ag.id=a and ag.group_id=g.id and ag.status<>'archived' and
 (ag.athlete_person_id=p or exists(select from tp_next.group_role_grants r where r.group_id=g.id and r.person_id=p and r.role in ('coach','group_admin')))))
 or exists(select from tp_next.events ev
 left join tp_next.event_participants ep on ep.event_id=ev.id and ep.person_id=p
 left join tp_next.event_coach_attendance c on c.event_id=ev.id and c.person_id=p
 left join tp_next.event_preregistrations i on i.event_id=ev.id and i.person_id=p and i.response is null and i.reply_by>now()
 where ev.id=e and ev.group_id=g.id and ev.visibility<>'draft'
 and (k='cancelled' or (ev.visibility in ('open','selected') and not exists(select from performio_mail.cancelled where event=e)))
 and (ev.visibility='open' or ep.selection_published and ep.status in ('selected','registered') or k='cancelled'
 or exists(select from tp_next.group_role_grants r where r.group_id=g.id and r.person_id=p and r.role in ('coach','group_admin')))
 and case
 when k in ('event_preregistered','reminder') then ev.visibility='open' and ev.starts_at>now() and i.reply_by=deadline and exists(select from tp_next.group_role_grants ar where ar.person_id=p and ar.group_id=g.id and ar.role='athlete') and coalesce(ep.status,'') not in ('registered','selected')
 when k='selected' then ep.selection_published and ep.status='selected'
 when k='registered' then ep.status='registered'
 when k='withdrawn' then ep.status='cancelled'
 when k='coach_registered' then c.person_id is not null
 when k='coach_withdrawn' then c.person_id is null
 when k in ('dates','place','cancelled') and i.person_id is not null then true
 else ep.status='registered' or (ep.status='selected' and ep.selection_published) or c.person_id is not null or (k='session_cancelled' and ep.status='waitlisted')
 end))) $$;

create function performio_mail.preference(p uuid,cat text,important boolean)
returns boolean language sql stable set search_path='' as $$
 select coalesce((select enabled from performio_mail.settings where person=p and category=cat),
 important or cat not in ('program','transport','overnight')) $$;

-- Both the recipient and the exact verified account address must be explicitly permitted.
create function performio_mail.address(p uuid,e uuid) returns text language sql stable set search_path='' as $$
 select u.email from performio_mail.test_recipients t join tp_next.people pp on pp.id=t.person
 join auth.users u on u.id=pp.auth_user_id and u.email_confirmed_at is not null and u.deleted_at is null
 where t.person=p and lower(t.address)=lower(u.email) and pp.full_name not like '[M27]%'
 and (e is null or exists(select from tp_next.events ev where ev.id=e and ev.created_at>(select value::timestamptz from performio_mail.config where key='installed')
 and ev.title !~* '(demo|test)' )) $$;
insert into performio_mail.config values('installed',now()::text);

create function performio_mail.enqueue(p uuid,e uuid,a uuid,k text,cat text,heading text,msg text,
 token text default null,existing uuid default null,deadline timestamptz default null)
returns void language plpgsql set search_path='' as $$
declare jid uuid; nid uuid; src text:=concat_ws('/',k,p,e,a,coalesce(token,txid_current()::text));
begin
 if not performio_mail.access(p,e,a,k,deadline) then return;end if;
 insert into performio_mail.jobs(person,event,agreement,actor,kind,category,subject,body,source,deadline,state)
 values(p,e,a,tp_next.current_person_id(),k,cat,heading,msg,src,deadline,case
 when not performio_mail.preference(p,cat,false) then 'internal'
 when performio_mail.address(p,e) is null then 'blocked' else 'pending' end)
 on conflict(source) do nothing returning id into jid;
 if jid is null then return;end if;
 if existing is null then
 if e is not null then
 msg:=coalesce((select title||' · ' from tp_next.events where id=e),'')||msg;
 end if;
 insert into tp_next.user_notifications(recipient_person_id,kind,title,body,related_event_id)
 values(p,'communication',heading,msg,e) returning id into nid;
 end if;
 update performio_mail.jobs set notice=coalesce(existing,nid) where id=jid;
end $$;

create function performio_mail.audience(e uuid) returns setof uuid language sql stable set search_path='' as $$
 select person_id from tp_next.event_participants where event_id=e and (status='registered' or status='selected' and selection_published)
 union select person_id from tp_next.event_coach_attendance where event_id=e
 union select person_id from tp_next.event_preregistrations where event_id=e and response is null and reply_by>now() $$;

create function performio_mail.capture() returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 e uuid:=(r->>'event_id')::uuid;p uuid:=(r->>'person_id')::uuid;a uuid; ver int;author uuid;
 cat text; k text;heading text;msg text;target uuid;due_at timestamptz; car uuid;
begin
 if tg_op='DELETE' and tp_next.current_person_id() is null then return null;end if;
 if tg_op='UPDATE' and (to_jsonb(old)-'updated_at')=(r-'updated_at') then return null;end if;
 case tg_table_name
 when 'user_notifications' then
 if new.kind='event_preregistered' then
 select reply_by into due_at from tp_next.event_preregistrations where event_id=new.related_event_id and person_id=new.recipient_person_id;
 perform performio_mail.enqueue(new.recipient_person_id,new.related_event_id,null,new.kind,'invites',new.title,'Bekræft eller afvis din plads inden svarfristen.',new.id::text,new.id,due_at);
 elsif new.kind='ride_cancelled' then
 perform performio_mail.enqueue(new.recipient_person_id,new.related_event_id,null,new.kind,'transport',new.title,'Din samkørsel er aflyst. Se de øvrige kørselsmuligheder.',new.id::text,new.id);
 end if;
 return null;
 when 'activity_notification_outbox' then
 k:=case when new.notification_type='event_dates_updated' then 'dates' else new.notification_type end;
 perform performio_mail.enqueue(new.recipient_person_id,e,null,k,case when k='session_updated' then 'program' else 'changes' end,new.title,new.body);
 return null;
 when 'agreement_versions','agreement_approvals' then
 if tg_table_name='agreement_versions' then a:=new.agreement_id;ver:=new.version_number;author:=new.changed_by;
 k:=case when ver=1 then 'agreement_new' else 'agreement_changed' end;
 heading:=case when ver=1 then 'Ny atletaftale til godkendelse' else 'Atletaftalen er ændret' end;
 msg:='Log ind for at læse og godkende den nye version.';
 else select agreement_id into a from tp_next.agreement_versions where id=new.version_id;
 author:=new.approver_person_id;k:='agreement_approved';heading:='Ny godkendelse af atletaftalen';msg:='En part har godkendt aftalen. Log ind for at se status.';end if;
 for target in select athlete_person_id from tp_next.athlete_agreements where id=a union
 select g.person_id from tp_next.group_role_grants g join tp_next.athlete_agreements ag on ag.group_id=g.group_id where ag.id=a and g.role in ('coach','group_admin')
 loop if target<>author then perform performio_mail.enqueue(target,null,a,k,'agreements',heading,msg);end if;end loop;
 return null;
 when 'event_participants' then
 if new.status='registered' and (tg_op='INSERT' or old.status<>'registered') then
 perform performio_mail.enqueue(p,e,null,'registered','registrations','Du er tilmeldt','Din tilmelding er registreret.');
 elsif tg_op='UPDATE' and new.status='cancelled' and old.status in ('registered','selected') then
 perform performio_mail.enqueue(p,e,null,'withdrawn','registrations','Du er afmeldt','Din afmelding er registreret.');
 elsif new.status='selected' and new.selection_published and (tg_op='INSERT' or not old.selection_published or old.status<>'selected') then
 perform performio_mail.enqueue(p,e,null,'selected','invites','Du er udtaget','Du er udtaget til aktiviteten. Se planen i Performio.');
 end if;return null;
 when 'event_coach_attendance' then
 if tg_op='INSERT' then perform performio_mail.enqueue(p,e,null,'coach_registered','registrations','Du er tilmeldt som træner','Din trænerdeltagelse er registreret.');
 elsif tp_next.current_person_id()=p then perform performio_mail.enqueue(p,e,null,'coach_withdrawn','registrations','Du er afmeldt som træner','Din trænerdeltagelse er afmeldt.');end if;return null;
 when 'events' then
 e:=new.id;
 if new.visibility='selected' and old.visibility='draft' then
 for target in select person_id from tp_next.event_participants where event_id=e and status='selected' and selection_published loop
 perform performio_mail.enqueue(target,e,null,'selected','invites','Du er udtaget','Du er udtaget til aktiviteten. Se planen i Performio.');end loop;end if;
 if old.visibility<>'draft' and (new.starts_at,new.ends_at) is distinct from (old.starts_at,old.ends_at) then
 -- Same key as the existing date outbox. Include coaches and unresolved invitees too.
 for target in select * from performio_mail.audience(e) loop
 perform performio_mail.enqueue(target,e,null,'dates','changes','Aktivitetens datoer er ændret','Se den nye dato og tid i Performio.');
 end loop;end if;
 if new.location is not distinct from old.location or old.visibility='draft' then return null;end if;
 cat:='changes';k:='place';heading:='Aktivitetens sted er ændret';msg:='Tjek det nye mødested inden afgang.';
 when 'event_rooms' then
 for target in select distinct person_id from tp_next.event_room_night_assignments where room_id=new.id and event_id=e loop
 perform performio_mail.enqueue(target,e,null,'overnight','overnight','Dit værelse er ændret','Log ind for at se værelset.');
 end loop;return null;
 when 'carpool_passengers','carpool_offers' then
 car:=coalesce((r->>'offer_id')::uuid,(r->>'id')::uuid);
 select event_id,driver_id into e,target from tp_next.carpool_offers where id=car;
 if e is null then return null;end if;
 for target in select driver_id from tp_next.carpool_offers where id=car union select person_id from tp_next.carpool_passengers where offer_id=car and p is null union select p where p is not null loop
 if target is distinct from tp_next.current_person_id() then perform performio_mail.enqueue(target,e,null,'ride','transport','Din kørsel er ændret','Se bil, passagerer og afgangstid i Performio.');end if;end loop;return null;
 else
 if r->>'visibility' is not null and r->>'visibility' not in ('participants','group') then return null;end if;
 cat:=case when tg_table_name='event_travel_legs' then 'transport'
 when tg_table_name in ('event_program_items','event_program_session_links') then 'program' else 'overnight' end;
 k:=cat;
 heading:=case cat when 'transport' then 'Rejseplanen er ændret' when 'program' then 'Programmet er ændret' else 'Overnatningen er ændret' end;
 msg:=case cat when 'transport' then 'Se de opdaterede rejsetider.' when 'program' then 'Tjek dagens tider og steder.' else 'Se oplysninger om ophold og værelser.' end;
 end case;
 for target in select * from performio_mail.audience(e) loop
 if (p is null or target=p) and (tg_table_name<>'event_accommodations' or exists(select from tp_next.event_room_night_assignments ra join tp_next.event_rooms rm on rm.id=ra.room_id where ra.person_id=target and rm.accommodation_id=(r->>'id')::uuid)) and (cat='changes' or target is distinct from tp_next.current_person_id()) then
 perform performio_mail.enqueue(target,e,null,k,cat,heading,msg);end if;end loop;
 return null;
end $$;

do $$
declare t text;
begin
 foreach t in array array['user_notifications','activity_notification_outbox','agreement_versions','agreement_approvals','event_participants','event_coach_attendance','events','event_program_items','event_program_session_links','event_travel_legs','carpool_passengers','carpool_offers','event_overnight_settings','event_overnight_nights','event_overnight_overrides','event_room_night_assignments','event_rooms','event_accommodations'] loop
 execute format('create trigger performio_notice after %s on tp_next.%I for each row execute function performio_mail.capture()',
 case when t in ('user_notifications','agreement_versions','agreement_approvals','activity_notification_outbox') then 'insert'
 when t='events' then 'update of visibility,location,starts_at,ends_at' when t='event_participants' then 'insert or update'
 when t='event_coach_attendance' then 'insert or delete' when t in ('carpool_offers','event_rooms') then 'update' else 'insert or update or delete' end,t);
 end loop;
end $$;

create function performio_mail.remind() returns void language plpgsql security definer set search_path='' as $$
declare i record;
begin
 for i in select j.* from performio_mail.jobs j where j.kind='event_preregistered' and j.deadline>now() and j.deadline<=now()+interval '24 hours' and j.created<now()-interval '1 hour' and not exists(select from performio_mail.jobs r where r.kind='reminder' and r.event=j.event and r.person=j.person and r.deadline=j.deadline) loop
 perform performio_mail.enqueue(i.person,i.event,null,'reminder','reminders','Husk at svare på din forhåndstilmelding','Bekræft eller afvis din plads, inden fristen udløber.',extract(epoch from i.deadline)::text,null,i.deadline);
 end loop;
end $$;
select cron.schedule('performio-reply-reminders','*/15 * * * *','select performio_mail.remind()');

create function tp_next.communication_cancel(p_event_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare ev tp_next.events; p uuid;
begin
 select * into strict ev from tp_next.events where id=p_event_id for update;
 if ev.visibility not in ('open','selected') or tp_next.is_event_group_coach(ev.group_id) is not true then raise insufficient_privilege;end if;
 insert into performio_mail.cancelled values(ev.id);
 for p in select * from performio_mail.audience(ev.id) loop
 perform performio_mail.enqueue(p,ev.id,null,'cancelled','changes','Aktiviteten er aflyst','Aktiviteten gennemføres ikke som planlagt.',ev.id::text);
 end loop;
 update tp_next.events set visibility='closed',registration_status='closed' where id=ev.id;
end $$;

-- Escalate only actual recent changes by this coach, at most once per recipient.
create function tp_next.communication_important(p_event_id uuid,p_category text) returns integer
language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if p_category not in ('program','transport','overnight') or not exists(select from tp_next.events e where e.id=p_event_id and e.visibility in ('open','selected') and tp_next.is_event_group_coach(e.group_id)) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_event_id::text,0));
 with recent as (select distinct on (person) id from performio_mail.jobs j where event=p_event_id and category=p_category and actor=tp_next.current_person_id() and created>now()-interval '30 minutes' and state='internal' and not important and performio_mail.preference(person,category,true) and performio_mail.access(person,event,null,kind,deadline)
 and not exists(select from performio_mail.jobs x where x.person=j.person and x.event=j.event and x.category=j.category and x.important and x.created>=j.created)
 order by person,created desc,id desc)
 update performio_mail.jobs j set important=true,state=case when performio_mail.address(person,event) is null then 'blocked' else 'pending' end
 from recent where j.id=recent.id;
 get diagnostics n=row_count;
 return n;
end $$;

create function tp_next.communication_links() returns table(id uuid,event_id uuid,agreement_id uuid,category text,kind text)
language sql stable security definer set search_path='' as $$
 select j.notice,j.event,j.agreement,j.category,j.kind from performio_mail.jobs j
 where j.person=tp_next.current_person_id() and (j.agreement is null or tp_next.can_read_agreement(j.agreement))
 order by j.created desc limit 100 $$;

create function tp_next.communication_log(p_query text default '',p_state text default '',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if tp_next.is_current_system_admin() is not true then raise insufficient_privilege;end if;
 return jsonb_build_object('counts',(select jsonb_object_agg(s,n) from (select case when state='sending' then 'pending' else state end s,count(*) n from performio_mail.jobs where state<>'internal' group by 1) c),
 'rows',coalesce((select jsonb_agg(x) from (select j.id,j.created,j.kind,j.subject,j.state,j.issue,j.attempts,coalesce(p.full_name,'Administration') recipient,
 coalesce(ev.title,case when agreement is not null then 'Atletaftale' else 'Sletningskontrol' end) related
 from performio_mail.jobs j left join tp_next.people p on p.id=j.person left join tp_next.events ev on ev.id=j.event
 where state<>'internal' and (p_state='' or state=p_state or (p_state='pending' and state='sending'))
 and concat_ws(' ',j.kind,j.subject,p.full_name,ev.title) ilike '%'||left(p_query,100)||'%'
 order by j.created desc,j.id limit 51 offset greatest(0,p_offset)) x),'[]'));
end $$;

-- One leased delivery per call. Provider key stays constant even if a worker dies.
create function tp_next.communication_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare j performio_mail.jobs; addr text; ev tp_next.events; who text;
begin
 for j in select * from performio_mail.jobs where state in ('pending','sending') and due<=now() order by due limit 25 for update skip locked loop
 addr:=performio_mail.address(j.person,j.event);
 if addr is null or (j.event is not null and j.kind<>'cancelled' and exists(select from tp_next.events ev1 where ev1.id=j.event and ev1.ends_at<=now())) or not performio_mail.access(j.person,j.event,j.agreement,j.kind,j.deadline)
 or not performio_mail.preference(j.person,j.category,j.important) then
 update performio_mail.jobs set state='blocked',issue='Adgang, frist eller mailvalg ændret' where id=j.id;continue;end if;
 if j.attempts>=5 or j.first_try<now()-interval '20 hours' then
 update performio_mail.jobs set state='failed',issue='Grænse for genforsøg nået' where id=j.id;continue;end if;
 if j.category in ('program','transport','overnight','changes') and j.attempts=0 and exists(select from performio_mail.jobs n where n.state='pending' and n.event=j.event and n.person=j.person and n.kind=j.kind and (n.created,n.id)>(j.created,j.id) and n.created<j.created+interval '60 seconds') then
 update performio_mail.jobs set state='internal' where id=j.id;continue;end if;
 select * into ev from tp_next.events where id=j.event;
 select split_part(full_name,' ',1) into who from tp_next.people where id=j.person;
 update performio_mail.jobs set state='sending',lease=gen_random_uuid(),due=now()+interval '3 minutes',attempts=attempts+1,first_try=coalesce(first_try,now()) where id=j.id returning * into j;
 return jsonb_build_object('id',j.id,'lease',j.lease,'address',addr,'first',who,'subject',j.subject,'body',j.body,'kind',j.kind,'category',j.category,'event',j.event,'agreement',j.agreement,'title',ev.title,'location',ev.location,'start',ev.starts_at,'end',ev.ends_at,'deadline',j.deadline);
 end loop;return null;
end $$;

create function tp_next.communication_finish(p_id uuid,p_lease uuid,p_provider text,p_code integer)
returns void language sql security definer set search_path='' as $$
 update performio_mail.jobs set provider=p_provider,lease=null,
 state=case when p_provider is not null then 'accepted' when attempts<5 and (p_code in (0,408,429) or p_code>=500) then 'pending' else 'failed' end,
 due=now()+interval '1 minute'*(1<<attempts),issue=case when p_provider is not null then null when p_code=0 then 'Netværksfejl' else 'Resend HTTP '||p_code end
 where id=p_id and state='sending' and lease=p_lease $$;

create function tp_next.communication_receipt(p_provider text,p_state text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_state not in ('delivered','bounced','failed') then raise invalid_parameter_value;end if;
 update performio_mail.jobs set state=case when state='bounced' or state='delivered' and p_state='failed' then state else p_state end
 where provider=p_provider;
 return found;
end $$;

create function tp_next.communication_digest(p_digest uuid default null,p_provider text default null)
returns text language plpgsql security definer set search_path='' as $$
begin
 if p_digest is not null then
 insert into performio_mail.jobs(kind,category,subject,body,source,state,provider,attempts,issue)
 values('retention','required','Nye sletningssager i Performio','','retention/'||p_digest,case when p_provider is null then 'failed' else 'accepted' end,p_provider,1,case when p_provider is null then 'Resend kunne ikke bekræfte modtagelsen' end)
 on conflict(source) do update set attempts=performio_mail.jobs.attempts+1,provider=excluded.provider,state=excluded.state,issue=excluded.issue where performio_mail.jobs.provider is null;
 end if;
 return (select value from performio_mail.config where key='admin');
end $$;
create function tp_next.privacy_contact() returns text language sql stable security definer set search_path='' as $$
 select value from performio_mail.config where key='admin' and tp_next.current_person_id() is not null $$;
revoke all on all functions in schema performio_mail from public,anon,authenticated;
do $$
declare fn record;
begin
 for fn in select oid::regprocedure sig,proname from pg_proc where pronamespace='tp_next'::regnamespace and proname in ('communication_settings','communication_cancel','communication_important','communication_links','communication_log','communication_claim','communication_finish','communication_receipt','communication_digest','privacy_contact') loop
 execute format('revoke all on function %s from public,anon,authenticated,service_role',fn.sig);
 execute format('grant execute on function %s to %I',fn.sig,case when fn.proname in ('communication_claim','communication_finish','communication_receipt','communication_digest') then 'service_role' else 'authenticated' end);
 end loop;
end $$;

-- No HTTP access unless explicitly provisioned by operations after approval.
-- Each invocation handles one eligible test job. The secret never appears in cron.job.
create function performio_mail.tick() returns void language plpgsql security definer set search_path='' as $$
declare token text;
begin
 if not exists(select from performio_mail.jobs where state in ('pending','sending') and due<=now()) then return;end if;
 select value into token from performio_mail.config where key='worker_secret';
 if length(coalesce(token,''))<32 or not exists(select from pg_extension where extname='pg_net') then return;end if;
 perform net.http_post(url:='https://jclhpdsfyfdojeeptbfr.supabase.co/functions/v1/tp-communication',
 headers:=jsonb_build_object('Content-Type','application/json','x-communication-secret',token),body:='{}'::jsonb,timeout_milliseconds:=20000);
end $$;
revoke all on function performio_mail.tick() from public,anon,authenticated;
select cron.schedule('performio-mail-test','* * * * *','select performio_mail.tick()');
