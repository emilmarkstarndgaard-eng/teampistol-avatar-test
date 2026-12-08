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
  if(existing.length){for(const item of existing){
    const title=isCompetition?(item.discipline_name||item.discipline_code):`${item.distance_m} m samling`;
    const entry=elem('div',null,'entry');entry.append(elem('strong',`${title} · ${item.starts_at?clock(item.starts_at)+'–'+clock(item.ends_at):'Tid ikke fastlagt'} · ${item.registered||0} tilmeldte`));
    const edit=elem('button','Rediger');edit.type='button';const remove=elem('button','Slet');remove.type='button';
    const form=elem('form');form.hidden=true;const newDate=elem('input');newDate.type='date';newDate.value=item.session_date;
    const discipline=elem('select');if(isCompetition){for(const d of disciplines)discipline.append(option(d.code,d.name));discipline.value=item.discipline_code;}else{for(const m of [10,25,50])discipline.append(option(String(m),m+' m samling'));discipline.value=String(item.distance_m);}
    const start=elem('input');start.type='time';start.value=item.starts_at?String(item.starts_at).slice(0,5):'';
    const end=elem('input');end.type='time';end.value=item.ends_at?String(item.ends_at).slice(0,5):'';
    const cap=elem('input');cap.type='number';cap.min='1';cap.value=item.capacity??'';cap.placeholder='Ubegrænset';
    const note=elem('input');note.maxLength=200;note.value=item.label||'';
    form.append(field('Dato',newDate),field(isCompetition?'Disciplin':'Samling',discipline),field('Start',start),field('Slut',end),field('Kapacitet (tom = uændret)',cap),field('Bemærkning',note));
    const save=elem('button','Gem skydetid eller samling');save.type='submit';form.append(save);
    edit.addEventListener('click',()=>{form.hidden=!form.hidden;});
    form.addEventListener('submit',async ev=>{ev.preventDefault();save.disabled=true;try{
      if(isCompetition&&(!start.value||!end.value))throw Error('Angiv start- og sluttid.');
      if(Boolean(start.value)!==Boolean(end.value)||start.value&&end.value<=start.value)throw Error('Ugyldigt tidsinterval.');
      const changed=[newDate.value!==item.session_date,discipline.value!==(isCompetition?item.discipline_code:String(item.distance_m)),start.value!==(item.starts_at?String(item.starts_at).slice(0,5):''),end.value!==(item.ends_at?String(item.ends_at).slice(0,5):'')].some(Boolean);
      if(!changed&&cap.value===String(item.capacity??'')&&note.value===(item.label||''))throw Error('Ingen ændringer valgt.');
      if(!confirm(`Gem ændringer til ${title}? ${item.registered||0} tilmeldte kan blive berørt.`))return;
      await rpc('manage_activity_session',{p_session_id:item.session_id,p_action:'updated',p_date:newDate.value,p_discipline:isCompetition?discipline.value:null,p_distance:isCompetition?null:Number(discipline.value),p_start:start.value||null,p_end:end.value||null,p_capacity:cap.value?Number(cap.value):null,p_label:note.value||null});
      await reload();say('Ændringen er gemt, og berørte deltagere er registreret til besked.');
    }catch(e){say('Kunne ikke ændre: '+e.message);}finally{save.disabled=false;}});
    remove.addEventListener('click',async()=>{if(!confirm(`Slet ${title}? ${item.registered||0} tilmeldte mister reservationen. Handlingen kan ikke fortrydes.`))return;remove.disabled=true;try{await rpc('manage_activity_session',{p_session_id:item.session_id,p_action:'cancelled'});await reload();say('Skydetiden eller samlingen er slettet og registreret i historikken.');}catch(e){say('Kunne ikke slette: '+e.message);remove.disabled=false;}});
    entry.append(edit,remove,form);card.append(entry);
  }}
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
function proposedDates(){const start=$('basicStart').value,end=$('basicEnd').value;if(!start||!end||end<=start)throw Error('Slutdato skal være efter startdato.');return [new Date(start).toISOString(),new Date(end).toISOString()];}
$('basics').addEventListener('submit',async ev=>{ev.preventDefault();const button=ev.submitter;button.disabled=true;try{
 const [startISO,endISO]=proposedDates();if(startISO!==new Date(activity.starts_at).toISOString()||endISO!==new Date(activity.ends_at).toISOString())throw Error('Gem datoændringer separat med knappen Gennemgå og gem datoændringer.');
 const deadline=$('basicDeadline').value?new Date($('basicDeadline').value).toISOString():null;
 if(deadline&&deadline>startISO)throw Error('Tilmeldingsfristen skal være før aktivitetens start.');
 await rpc('update_event_basics',{p_event_id:activity.id,p_title:$('basicTitle').value.trim(),p_description:$('basicDescription').value.trim()||null,p_starts_at:startISO,p_ends_at:endISO,p_deadline:deadline});
 activity=await eventDetail();say('Grundlæggende oplysninger er gemt.');
 }catch(e){say('Kunne ikke gemme: '+e.message);}finally{button.disabled=false;}});
$('saveDates').addEventListener('click',async()=>{const button=$('saveDates');button.disabled=true;try{
 const [startISO,endISO]=proposedDates();if(startISO===new Date(activity.starts_at).toISOString()&&endISO===new Date(activity.ends_at).toISOString())throw Error('Datoerne er uændrede.');
 if(activity.registration_deadline&&new Date(activity.registration_deadline)>new Date(startISO))throw Error('Den eksisterende tilmeldingsfrist ligger efter den nye startdato. Ret fristen først.');
 const affected=await rpc('preview_event_date_change',{p_event_id:activity.id,p_starts_at:startISO,p_ends_at:endISO});
 const mapping={},first=dayKey(new Date(startISO)),last=dayKey(new Date(endISO));
 for(const row of affected||[]){if(!row.outside_new_period)continue;
  const proposed=prompt(`Ny dato for ${row.discipline_name||row.distance_m+' m samling'} (nuværende ${row.session_day}; ${row.signed_up} tilmeldte, ${row.waitlisted} på venteliste). Format ÅÅÅÅ-MM-DD.`,first);
  if(proposed===null)throw Error('Datoændringen blev annulleret.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(proposed)||proposed<first||proposed>last)throw Error('Datoen skal ligge i den nye aktivitetsperiode.');
  mapping[row.session_id]=proposed;
 }
 if(!confirm(`Gem nye datoer og flyt ${Object.keys(mapping).length} skydetider eller samlinger? Berørte deltagere registreres til besked.`))return;
 await rpc('update_event_dates_with_sessions',{p_event_id:activity.id,p_starts_at:startISO,p_ends_at:endISO,p_session_dates:mapping});
 activity=await eventDetail();await reload();say('Aktivitetsdatoerne er gemt.');
 }catch(e){say('Kunne ikke ændre datoer: '+e.message);}finally{button.disabled=false;}});

function updateRegistrationState(){const open=activity.registration_status==='open';$('registrationState').textContent=open?'Status: Åben for tilmelding':'Status: Lukket for tilmelding';$('openRegistration').disabled=open;$('closeRegistration').disabled=!open;}
async function setRegistration(status){if(!activity)return;if(!confirm(status==='closed'?'Luk tilmeldingen? Eksisterende tilmeldinger bevares.':'Åbn tilmeldingen for nye tilmeldinger?'))return;const btn=$(status==='closed'?'closeRegistration':'openRegistration');btn.disabled=true;try{await rpc('set_event_registration_status',{p_event_id:activity.id,p_status:status});activity=await eventDetail();updateRegistrationState();say(status==='closed'?'Tilmeldingen er lukket.':'Tilmeldingen er åbnet.');}catch(err){say('Kunne ikke ændre tilmelding: '+err.message);}finally{updateRegistrationState();}}
$('openRegistration').addEventListener('click',()=>setRegistration('open'));
$('closeRegistration').addEventListener('click',()=>setRegistration('closed'));
$('select').addEventListener('click',async()=>{try{const id=$('athlete').value.trim();if(!id)throw Error('Angiv person-ID.');await rpc('coach_select_athlete',{p_event_id:activity.id,p_athlete_id:id});say('Atleten er udtaget. Udtagelsen er endnu ikke offentliggjort.');}catch(e){say(e.message);}});
$('publish').addEventListener('click',async()=>{if(!confirm('Vil du offentliggøre udtagelserne?'))return;try{await rpc('publish_event_selection',{p_event_id:activity.id});say('Udtagelserne er offentliggjort.');}catch(e){say(e.message);}});
(async()=>{try{activity=await eventDetail();if(!(await coachGroups()).has(activity.group_id))throw Error('Kun gruppetrænere kan administrere aktiviteten.');$('back').href='event.html?id='+encodeURIComponent(activity.id);$('title').textContent=activity.title;updateRegistrationState();$('basicTitle').value=activity.title||'';$('basicDescription').value=activity.description||'';$('basicStart').value=localDatetime(activity.starts_at);$('basicEnd').value=localDatetime(activity.ends_at);$('basicDeadline').value=localDatetime(activity.registration_deadline);const days=daysBetween(activity.starts_at,activity.ends_at);$('dates').textContent=days.length===1?dayFmt.format(new Date(days[0]+'T12:00:00Z')):`${dayFmt.format(new Date(days[0]+'T12:00:00Z'))} til ${dayFmt.format(new Date(days.at(-1)+'T12:00:00Z'))}`;if(activity.event_type==='competition')disciplines=await q(db.from('disciplines').select('code,name').eq('active',true).order('name'));await reload();}catch(e){$('days').replaceChildren();say('Kunne ikke åbne administrationen: '+e.message);}})();
