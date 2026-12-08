import {$,rpc,init,elem,say,coachGroups,eventDetail,setupAccount} from './shared.js';
init('Deltagere','events.html');
setupAccount();
const statuses={registered:'Tilmeldt',selected:'Udtaget',waitlisted:'Venteliste',cancelled:'Afmeldt'};
const statusName=s=>statuses[s]||s||'Ukendt';
const day=d=>new Intl.DateTimeFormat('da-DK',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Copenhagen'}).format(new Date(d+'T12:00:00Z'));
const clock=t=>t?String(t).slice(0,5).replace(':','.'):'Tid ikke fastlagt';
function describe(s,type){const name=type==='competition'?(s.discipline_name||'Skydetid'):`${s.distance_m} m samling`;const when=s.starts_at?` · kl. ${clock(s.starts_at)}${s.ends_at?'–'+clock(s.ends_at):''}`:'';return `${name} · ${day(s.session_date)}${when}`;}
async function load(){
 const e=await eventDetail();$('back').href='event.html?id='+encodeURIComponent(e.id);
 const coach=(await coachGroups()).has(e.group_id);
 const records=await rpc('visible_participant_shooting_times',{p_event_id:e.id});
 const root=$('list');root.replaceChildren();
 if(!records?.length){root.append(elem('p','Ingen deltagere endnu.'));return;}
 for(const r of records){
  const article=elem('article',null,'item');article.append(elem('h3',r.display_name),elem('p','Status: '+statusName(r.registration_status)));
  const times=(r.shooting_times||[]).map(s=>describe(s,e.event_type));
  if(times.length){const ul=elem('ul');for(const line of times)ul.append(elem('li',line));article.append(ul);}
  else article.append(elem('p','Ingen skydetider eller træninger registreret.'));
  root.append(article);
 }
 if(coach){
 const waiting=await rpc('coach_shooting_waitlist',{p_event_id:e.id});
 if(waiting?.length){
  const section=elem('section',null,'card');
  section.append(elem('h2',e.event_type==='competition'?'Venteliste til skydetider':'Venteliste til samlinger'));
  for(const w of waiting){
   const title=e.event_type==='competition'?(w.discipline_name||'Skydetid'):`${w.distance_m} m samling`;
   section.append(elem('p',`${w.queue_position}. ${w.athlete_name} · ${title} · ${day(w.session_date)}${w.starts_at?' kl. '+clock(w.starts_at):''}`));
  }
  root.append(section);
 }
 const button=elem('button','Eksportér CSV');button.type='button';button.addEventListener('click',()=>{
  const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  const rows=[['Atlet','Status','Skydetider eller samlinger'],...records.map(r=>[r.display_name,statusName(r.registration_status),(r.shooting_times||[]).map(s=>describe(s,e.event_type)).join('; ')])];
  const csv='\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=elem('a');a.href=url;a.download='aktivitetsdeltagere.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 });root.prepend(button);}
}
load().catch(e=>say('Deltageroversigten kunne ikke indlæses: '+e.message));
