import {$,rpc,eventDetail,coachGroups,elem,button} from './shared.js';
const eid=new URLSearchParams(location.search).get('id');
$('back').href='event.html?id='+encodeURIComponent(eid);const root=$('coachOvernightOverview'),body=$('coachOvernightNights'),status=$('coachOvernightStatus');
const date=d=>new Date(d+'T12:00:00Z').toLocaleDateString('da-DK',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
async function load(){const event=await eventDetail();if(!(await coachGroups()).has(event.group_id))return;root.hidden=false;
 const [totals,details]=await Promise.all([rpc('coach_overnight_booking_overview',{p_event_id:eid}),rpc('coach_overnight_booking_details',{p_event_id:eid})]);body.replaceChildren();status.textContent='';
 if(!totals?.length){status.textContent='Ingen fælles overnatningsnætter er oprettet.';return;}
 for(const n of totals){const fold=elem('details');fold.className='overnight-night';const heading=elem('summary',`${date(n.night_date)} · Fælles: ${n.staying_together} · Selv: ${n.staying_independently} · Mangler: ${n.unanswered}`);fold.append(heading);
 for(const a of details.filter(x=>x.night_date===n.night_date)){
 const line=elem('div');line.className='overnight-person';line.append(elem('span',`${a.athlete_name} · ${a.effective_response==='yes'?'Fælles':a.effective_response==='no'?'Selv':'Mangler svar'}`));
 const select=elem('select');select.setAttribute('aria-label','Trænerundtagelse for '+a.athlete_name);
 for(const [v,t] of [['','Ingen undtagelse'],['yes','Fælles'],['no','Selv']])select.add(new Option(t,v));
 select.value=a.response_source==='coach_override'?a.effective_response:'';
 const save=button('Gem',async()=>{await rpc('set_overnight_override',{p_event_id:eid,p_night_date:n.night_date,p_person_id:a.person_id,p_response:select.value||null,p_reason:null});await load();});
 line.append(select,save);fold.append(line);
 }body.append(fold);}
}
load().catch(e=>{root.hidden=false;status.textContent='Bestillingsoversigten kunne ikke indlæses: '+e.message;});
