import {$,rpc,init,elem,say,coachGroups,eventDetail,date} from './shared.js';
init('Deltagere','events.html');
const statusName=s=>({registered:'Tilmeldt',selected:'Udtaget',waitlisted:'Venteliste',cancelled:'Afmeldt'}[s]||s||'Ukendt');
const day=d=>new Date(d+'T12:00:00Z').toLocaleDateString('da-DK',{weekday:'short',day:'numeric',month:'long',timeZone:'UTC'});
const clock=t=>t?String(t).slice(0,5):'Tid ikke fastlagt';
function describe(s,type){const name=type==='competition'?(s.discipline_name||'Skydetid'):`${s.distance_m} m samling`;return `${name} · ${day(s.session_date)}${s.starts_at?' · '+clock(s.starts_at):''}`;}
let items=[];
let separateConfirmed = new Set();
function renderSummary(isCoachView, anonymousCount) {
 const summary = $('participantSummary');
 const participants = items.filter(person => person.coach || person.status !== 'waitlisted');
 const total = participants.length + anonymousCount;
 summary.append(elem('strong', total === 1 ? '1 deltager i alt' : `${total} deltagere i alt`));
 if (anonymousCount) summary.append(elem('p', `${anonymousCount} anonymiserede i deltagerantallet.`));
 if (isCoachView && participants.length) {
  const shooters = participants.filter(person => person.shooter && !person.coach).length;
  const coaches = participants.filter(person => person.coach && !person.shooter).length;
  const both = participants.filter(person => person.coach && person.shooter).length;
  const roles = [
   shooters && (shooters === 1 ? '1 kun som skytte' : `${shooters} kun som skytter`),
   coaches && (coaches === 1 ? '1 kun som træner' : `${coaches} kun som trænere`),
   both && `${both} som både skytte og træner`
  ].filter(Boolean);
  if (roles.length) summary.append(elem('p', roles.join(' · ')));
 }
 summary.hidden = false;
}
function render(){const root=$('list');root.replaceChildren();if(!$('preregisteredParticipants').hidden)root.append(elem('h2','Øvrige deltagere'));const filter=$('participantFilter')?.value||'all';const visible=items.filter(x=>!separateConfirmed.has(x.personId)).filter(x=>filter==='all'||(filter==='coach'&&x.coach)||(filter==='shooter'&&x.shooter)||(filter==='waitlisted'&&x.status==='waitlisted'));
 const count = $('participantCount');
 count.hidden = filter === 'all';
 count.textContent = filter === 'all' ? '' : `Viser ${visible.length} af ${items.filter(row=>!separateConfirmed.has(row.personId)).length} øvrige deltagere`;
 if(!visible.length){root.append(elem('p',filter==='all'?'Ingen deltagere at vise.':'Ingen deltagere i dette filter.'));return;}
 for(const r of visible){const card=elem('article',null,'item');const roles=[r.coach?'Træner':null,r.shooter?'Skytte':null].filter(Boolean).join(' + ');
 card.append(elem('h3',r.name),elem('p','Deltager som: '+roles));if(r.status)card.append(elem('p','Skyttestatus: '+statusName(r.status)));
 const dates=[...new Set([...(r.shooterDays||[]),...(r.coachDays||[])])].sort();if(dates.length)card.append(elem('p','Dage: '+dates.map(day).join(', ')));
 if(r.times?.length){const list=elem('ul');for(const s of r.times)list.append(elem('li',describe(s,r.eventType)));card.append(list);}root.append(card);}
}
function csv(){const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';const rows=[['Navn','Træner','Skytte','Status','Dage','Skydetider'],...items.map(x=>[x.name,x.coach?'Ja':'Nej',x.shooter?'Ja':'Nej',statusName(x.status),[...new Set([...x.coachDays,...x.shooterDays])].sort().join('; '),x.times.map(t=>describe(t,x.eventType)).join('; ')])];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=elem('a');a.href=url;a.download='aktivitetsdeltagere.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function load(){const e=await eventDetail();$('back').href='event.html?id='+encodeURIComponent(e.id);const coach=(await coachGroups()).has(e.group_id);const records=await rpc('visible_participant_shooting_times',{p_event_id:e.id});const byId=new Map((records||[]).map(r=>[r.person_id,r]));
 if(coach){const all=await rpc('coach_event_all_participants',{p_event_id:e.id});items=(all||[]).map(r=>({name:r.display_name,coach:r.participates_as_coach,shooter:r.participates_as_shooter,status:r.shooter_registration_status,coachDays:r.coach_days||[],shooterDays:r.shooter_days||[],times:byId.get(r.person_id)?.shooting_times||[],eventType:e.event_type,personId:r.person_id}));
 const waiting=await rpc('coach_shooting_waitlist',{p_event_id:e.id});if(waiting?.length){const box=elem('details');box.className='card';box.append(elem('summary','Venteliste til skydetider og samlinger'));for(const w of waiting)box.append(elem('p',`${w.queue_position}. ${w.athlete_name} · ${w.discipline_name||w.distance_m+' m'} · ${day(w.session_date)}`));$('waitlist').append(box);}
 $('participantControls').hidden=false;
 const preregistrations = await rpc('event_preregistration_status',{p_event_id:e.id});
 const root = $('preregisteredParticipants');
 root.append(elem('h2','Forhåndstilmeldte skytter'));
 const labels = {pending:'Afventer svar',confirmed:'Bekræftet',declined:'Deltager ikke',expired:'Svarfrist udløbet'};
 const list = elem('ul');
 for (const row of preregistrations) {
  const item = elem('li',row.full_name+' · '+labels[row.status]);
  if (row.status==='pending') item.append(document.createTextNode(' · Svar senest '+date(row.reply_by)));
  list.append(item);
 }
 const confirmed = new Set(preregistrations.filter(row=>row.status==='confirmed').map(row=>row.person_id));
 root.append(list);
 root.hidden = !preregistrations.length;
 separateConfirmed = confirmed;
 }else{items=(records||[]).map(r=>({name:r.display_name,coach:false,shooter:true,status:r.registration_status,coachDays:[],shooterDays:[],times:r.shooting_times||[],eventType:e.event_type}));}
 const anonymousCount = await rpc('event_anonymous_participant_count', { p_event_id: e.id });
 renderSummary(coach, anonymousCount);
 render();}
$('participantFilter').addEventListener('change',render);$('participantExport').addEventListener('click',csv);
load().catch(e=>say('Deltageroversigten kunne ikke indlæses: '+e.message));
