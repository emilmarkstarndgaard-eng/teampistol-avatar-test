import {$,rpc,eventDetail,coachGroups,elem} from './shared.js';
const id=new URLSearchParams(location.search).get('id');
const root=$('coachAttendance'), days=$('coachDays'), msg=$('coachAttendanceStatus');
let saved=[];
const labelDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('da-DK',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const dateKey=value=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Copenhagen',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
async function load(){const e=await eventDetail();if(!(await coachGroups()).has(e.group_id)){root.hidden=true;return;}
 root.hidden=false;
 const current=await rpc('my_coach_attendance',{p_event_id:id});const record=Array.isArray(current)?current[0]:current;
 saved=record?.attendance_days||[];
 days.replaceChildren();const start=dateKey(e.starts_at),end=dateKey(e.ends_at);let cursor=new Date(start+'T12:00:00Z');const stop=new Date(end+'T12:00:00Z');let count=0;
 while(cursor<=stop&&count++<31){const d=cursor.toISOString().slice(0,10),label=elem('label');label.className='coach-day';const box=elem('input');box.type='checkbox';box.value=d;box.checked=saved.includes(d);label.append(box,elem('span',labelDate(d)));days.append(label);cursor.setUTCDate(cursor.getUTCDate()+1);}
 $('coachCancel').hidden=!record?.is_registered;msg.textContent=record?.is_registered?'Du er registreret som træner på de valgte dage.':'Du er ikke tilmeldt som træner.';
}
$('coachSave').addEventListener('click',async()=>{const chosen=[...days.querySelectorAll('input:checked')].map(x=>x.value);if(!chosen.length){msg.textContent='Vælg mindst én dag.';return;}const b=$('coachSave');b.disabled=true;try{await rpc('set_my_coach_attendance',{p_event_id:id,p_days:chosen});await load();msg.textContent='Trænerdeltagelsen er gemt.';document.dispatchEvent(new Event('teampistol:registration-updated'));}catch(e){msg.textContent='Kunne ikke gemme: '+e.message;}finally{b.disabled=false;}});
$('coachCancel').addEventListener('click',async()=>{if(!confirm('Afmeld din trænerdeltagelse? Din skyttetilmelding bevares.'))return;try{await rpc('cancel_my_coach_attendance',{p_event_id:id});await load();msg.textContent='Trænerdeltagelsen er afmeldt.';document.dispatchEvent(new Event('teampistol:registration-updated'));}catch(e){msg.textContent='Kunne ikke afmelde: '+e.message;}});
load().catch(e=>{root.hidden=false;msg.textContent='Trænerdeltagelse kunne ikke indlæses: '+e.message;});
