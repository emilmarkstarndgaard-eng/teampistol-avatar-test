import {$,db,q,rpc,init,eventDetail,coachGroups,elem,say,setupAccount} from './shared.js';
init('Administrér aktivitet','events.html');setupAccount();
let activity,disciplines=[];
const dayFmt=new Intl.DateTimeFormat('da-DK',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Copenhagen'});
const keyFmt=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Copenhagen'});
const dayKey=d=>keyFmt.format(d);
const clock=t=>t?String(t).slice(0,5).replace(':','.'):'Tid ikke fastlagt';
function daysBetween(start,end){const first=dayKey(new Date(start)),last=dayKey(new Date(end));const result=[];let d=new Date(first+'T12:00:00Z');for(let n=0;n<366;n++){const key=d.toISOString().slice(0,10);if(key>last)break;result.push(key);d.setUTCDate(d.getUTCDate()+1);}if(!result.length||result.at(-1)!==last)throw Error('Aktivitetens datointerval er ugyldigt eller for langt.');return result;}
function option(value,text){const o=elem('option',text);o.value=value;return o;}
function field(label,control){const wrap=elem('label');wrap.append(document.createTextNode(label),control);return wrap;}
function timeSelect(){const select=elem('select');select.append(option('','Vælg tid'));for(let hour=0;hour<24;hour++)for(let minute=0;minute<60;minute+=15){const t=`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;select.append(option(t,t));}return select;}
function renderDays(sessions){const root=$('days');root.replaceChildren();const isCompetition=activity.event_type==='competition';const isTraining=['camp','training'].includes(activity.event_type);
 if(!isCompetition&&!isTraining){root.append(elem('p','Denne aktivitetstype bruger ikke skydetider eller samlinger.'));return;}
 for(const date of daysBetween(activity.starts_at,activity.ends_at)){
  const card=elem('section',null,'day-card');card.append(elem('h3',dayFmt.format(new Date(date+'T12:00:00Z'))));
  const existing=sessions.filter(s=>s.session_date===date);
  if(existing.length){for(const s of existing){const title=isCompetition?(s.discipline_name||s.discipline_code):`${s.distance_m} m samling`;card.append(elem('div',`${title} · ${s.starts_at?clock(s.starts_at)+'–'+clock(s.ends_at):'Tid ikke fastlagt'}${s.capacity?' · '+s.registered+'/'+s.capacity+' tilmeldt':''}`,'entry'));}}
  else card.append(elem('p','Ingen skydetider eller samlinger oprettet endnu.','muted'));
  const toggle=elem('button',isCompetition?'+ Tilføj skydetid':'+ Tilføj samling');toggle.type='button';toggle.setAttribute('aria-expanded','false');
  const form=elem('form');form.hidden=true;const fields=elem('div',null,'row-fields');
  const kind=elem('select');if(isCompetition){for(const d of disciplines)kind.append(option(d.code,d.name));fields.append(field('Disciplin',kind));}else{for(const m of [10,25,50])kind.append(option(String(m),m+' m samling'));fields.append(field('Afstand',kind));}
  const start=timeSelect(),end=timeSelect();fields.append(field('Starttid',start),field('Sluttid',end));
  const capacity=elem('input');capacity.type='number';capacity.min='1';capacity.max='10000';capacity.placeholder='Valgfrit';fields.append(field('Maks. deltagere',capacity));
  const note=elem('input');note.maxLength=200;note.placeholder='Valgfri bemærkning';form.append(fields,field('Bemærkning',note));
  const save=elem('button','Gem '+(isCompetition?'skydetid':'samling'));save.type='submit';form.append(save);
  toggle.addEventListener('click',()=>{form.hidden=!form.hidden;toggle.setAttribute('aria-expanded',String(!form.hidden));});
  form.addEventListener('submit',async ev=>{ev.preventDefault();save.disabled=true;try{
   const a=start.value||null,b=end.value||null;if(Boolean(a)!==Boolean(b))throw Error('Angiv både start og slut, eller lad begge stå tomme.');if(isCompetition&&!a)throw Error('Skydetider skal have et start- og sluttidspunkt.');if(a&&b<=a)throw Error('Sluttidspunktet skal være efter starttidspunktet.');
   await rpc('add_activity_session',{p_event_id:activity.id,p_date:date,p_start:a,p_end:b,p_discipline:isCompetition?kind.value:null,p_distance:isCompetition?null:Number(kind.value),p_label:note.value.trim()||null,p_capacity:capacity.value?Number(capacity.value):null});
   await reload();say(isCompetition?'Skydetiden er oprettet.':'Samlingen er oprettet.');
  }catch(err){say('Kunne ikke oprette: '+err.message);}finally{save.disabled=false;}});
  card.append(toggle,form);root.append(card);
 }
}
async function reload(){const sessions=await rpc('list_activity_sessions',{p_event_id:activity.id});renderDays(sessions||[]);}

function localDatetime(value){if(!value)return '';const d=new Date(value);const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Copenhagen',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d);return parts.replace(' ','T');}
$('basics').addEventListener('submit',async ev=>{ev.preventDefault();const button=ev.submitter;button.disabled=true;try{const start=$('basicStart').value,end=$('basicEnd').value;if(!start||!end||end<=start)throw Error('Slutdato skal være efter startdato.');await rpc('update_event_basics',{p_event_id:activity.id,p_title:$('basicTitle').value.trim(),p_description:$('basicDescription').value.trim()||null,p_starts_at:new Date(start).toISOString(),p_ends_at:new Date(end).toISOString(),p_deadline:$('basicDeadline').value?new Date($('basicDeadline').value).toISOString():null});activity=await eventDetail();await reload();say('Aktivitetsoplysninger gemt.');}catch(err){say('Kunne ikke gemme: '+err.message);}finally{button.disabled=false;}});
$('select').addEventListener('click',async()=>{try{const id=$('athlete').value.trim();if(!id)throw Error('Angiv person-ID.');await rpc('coach_select_athlete',{p_event_id:activity.id,p_athlete_id:id});say('Atleten er udtaget. Udtagelsen er endnu ikke offentliggjort.');}catch(e){say(e.message);}});
$('publish').addEventListener('click',async()=>{if(!confirm('Vil du offentliggøre udtagelserne?'))return;try{await rpc('publish_event_selection',{p_event_id:activity.id});say('Udtagelserne er offentliggjort.');}catch(e){say(e.message);}});
(async()=>{try{activity=await eventDetail();if(!(await coachGroups()).has(activity.group_id))throw Error('Kun gruppetrænere kan administrere aktiviteten.');$('back').href='event.html?id='+encodeURIComponent(activity.id);$('title').textContent=activity.title;$('basicTitle').value=activity.title||'';$('basicDescription').value=activity.description||'';$('basicStart').value=localDatetime(activity.starts_at);$('basicEnd').value=localDatetime(activity.ends_at);$('basicDeadline').value=localDatetime(activity.registration_deadline);const days=daysBetween(activity.starts_at,activity.ends_at);$('dates').textContent=days.length===1?dayFmt.format(new Date(days[0]+'T12:00:00Z')):`${dayFmt.format(new Date(days[0]+'T12:00:00Z'))} til ${dayFmt.format(new Date(days.at(-1)+'T12:00:00Z'))}`;if(activity.event_type==='competition')disciplines=await q(db.from('disciplines').select('code,name').eq('active',true).order('name'));await reload();}catch(e){$('days').replaceChildren();say('Kunne ikke åbne administrationen: '+e.message);}})();
