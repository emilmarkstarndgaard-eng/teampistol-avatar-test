import {$,rpc,init,eventId,elem,say,coachGroups,eventDetail,setupAccount} from './shared.js';
init('Deltagere','events.html');
setupAccount();
const statusNames={registered:'Tilmeldt',selected:'Udtaget',waitlisted:'Venteliste',cancelled:'Afmeldt',draft:'Kladde'};
const statusName=s=>statusNames[s]||s||'Ukendt';
const time=t=>t?String(t).slice(0,5).replace(':','.'):'Tid ikke fastlagt';
const day=d=>d?new Intl.DateTimeFormat('da-DK',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Copenhagen'}).format(new Date(d+'T12:00:00Z')):'';
function addRow(root,name,status,details){const article=elem('article',null,'item');article.append(elem('h3',name),elem('p','Status: '+statusName(status)));if(details.length){const list=elem('ul');for(const d of details)list.append(elem('li',d));article.append(list);}else article.append(elem('p','Ingen skydetider eller træninger registreret.'));root.append(article);}
async function load(){const e=await eventDetail();$('back').href='event.html?id='+encodeURIComponent(e.id);const root=$('list');root.replaceChildren();const coach=(await coachGroups()).has(e.group_id);
 if(!coach){const rows=await rpc('event_participant_list',{p_event_id:e.id});if(!rows?.length){root.append(elem('p','Ingen deltagere endnu.'));return;}for(const r of rows)addRow(root,r.display_name,r.registration_status,[]);return;}
 const [records,sessions]=await Promise.all([rpc('coach_registration_reconciliation',{p_event_id:e.id}),rpc('list_activity_sessions',{p_event_id:e.id})]);
 const byId=new Map(sessions.map(s=>[s.session_id,s]));
 const heading=elem('h2','Deltagere og tilmeldinger');root.append(heading);
 if(!records?.length){root.append(elem('p','Ingen deltagere endnu.'));return;}
 for(const r of records){const details=(r.session_details||[]).map(d=>{const s=byId.get(d.session_id);if(!s)return 'Registreret skydetid eller træning';const label=e.event_type==='competition'?(s.discipline_name||'Skydetid'):`${s.distance_m} m samling`;return `${label} · ${day(s.session_date)} · ${time(s.starts_at)}`;});addRow(root,r.athlete_name,r.legacy_status,details);}
 const actions=elem('div',null,'row');const csv=elem('button','Eksportér CSV');csv.type='button';csv.addEventListener('click',()=>{const escape=v=>'"'+String(v??'').replaceAll('"','""')+'"';const lines=[['Atlet','Status','Skydetider eller træninger'],...records.map(r=>[r.athlete_name,statusName(r.legacy_status),(r.session_details||[]).map(d=>{const s=byId.get(d.session_id);return s?`${s.discipline_name||s.distance_m+' m samling'} ${day(s.session_date)} ${time(s.starts_at)}`:'Ukendt';}).join('; ')])];const blob=new Blob(['\uFEFF'+lines.map(row=>row.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=elem('a');a.href=url;a.download='aktivitetsdeltagere.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);});actions.append(csv);root.prepend(actions);
}
load().catch(e=>say('Deltageroversigten kunne ikke indlæses: '+e.message));
