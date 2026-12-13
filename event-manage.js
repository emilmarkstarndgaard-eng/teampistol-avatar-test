import {formatDate} from './display-dates.js';
import {activityDates,fillActivityDateSelect,use24HourInput} from './activity-dates.js';
import {$,db,q,rpc,init,eventDetail,coachGroups,elem,say} from './shared.js';
init('Administrér aktivitet','events.html');
let activity,disciplines=[];
const dayFmt=new Intl.DateTimeFormat('da-DK',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Copenhagen'});
const clock=t=>t?String(t).slice(0,5).replace(':','.'):'Tid ikke fastlagt';
function option(value,text){const o=elem('option',text);o.value=value;return o;}
function field(label,control){const wrap=elem('label');wrap.append(document.createTextNode(label),control);return wrap;}
function timeSelect(){const select=elem('select');select.append(option('','Vælg tid'));for(let hour=0;hour<24;hour++)for(let minute=0;minute<60;minute+=15){const t=`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;select.append(option(t,t));}return select;}
function renderDays(sessions){const root=$('days');root.replaceChildren();const isCompetition=activity.event_type==='competition';const isTraining=['camp','training'].includes(activity.event_type);
 if(!isCompetition&&!isTraining){root.append(elem('p','Denne aktivitetstype bruger ikke skydetider eller samlinger.'));return;}
 for(const date of activityDates(activity)){
  const card=elem('section',null,'day-card');card.append(elem('h3',dayFmt.format(new Date(date+'T12:00:00Z'))));
  const existing=sessions.filter(s=>s.session_date===date);
  if(existing.length){for(const item of existing){
    const title=isCompetition?(item.discipline_name||item.discipline_code):`${item.distance_m} m samling`;
    const entry=elem('div',null,'entry');entry.append(elem('strong',`${title} · ${item.starts_at?clock(item.starts_at)+'–'+clock(item.ends_at):'Tid ikke fastlagt'} · ${item.registered||0} tilmeldte`));
    const edit=elem('button','Rediger');edit.type='button';const remove=elem('button','Slet');remove.type='button';
    const form=elem('form');form.hidden=true;const newDate=elem('select');newDate.required=true;fillActivityDateSelect(newDate,activity,item.session_date);
    const discipline=elem('select');if(isCompetition){for(const d of disciplines)discipline.append(option(d.code,d.name));discipline.value=item.discipline_code;}else{for(const m of [10,25,50])discipline.append(option(String(m),m+' m samling'));discipline.value=String(item.distance_m);}
    const start=use24HourInput(elem('input'));start.value=item.starts_at?String(item.starts_at).slice(0,5):'';
    const end=use24HourInput(elem('input'));end.value=item.ends_at?String(item.ends_at).slice(0,5):'';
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
    const actions=elem('div',null,'session-actions');actions.append(edit,remove);entry.append(actions,form);card.append(entry);
  }}
  else card.append(elem('p','Ingen skydetider eller samlinger oprettet endnu.','muted'));
  const toggle=elem('button',isCompetition?'+ Tilføj skydetid':'+ Tilføj samling');toggle.type='button';toggle.setAttribute('aria-expanded','false');
  const form=elem('form');form.hidden=true;const fields=elem('div',null,'row-fields');
  const kind=elem('select');if(isCompetition){kind.append(option('','Vælg disciplin'));for(const d of disciplines)kind.append(option(d.code,d.name));fields.append(field('Disciplin',kind));}else{for(const m of [10,25,50])kind.append(option(String(m),m+' m samling'));fields.append(field('Afstand',kind));}
  const start=timeSelect(),end=timeSelect();fields.append(field('Starttid',start),field('Sluttid',end));
  const capacity=elem('input');capacity.type='number';capacity.min='1';capacity.max='10000';capacity.placeholder='Valgfrit';fields.append(field('Maks. deltagere',capacity));
  const note=elem('input');note.maxLength=200;note.placeholder='Valgfri bemærkning';form.append(fields,field('Bemærkning',note));
  const save=elem('button','Gem '+(isCompetition?'skydetid':'samling'));save.type='submit';form.append(save);
  toggle.addEventListener('click',()=>{form.hidden=!form.hidden;toggle.setAttribute('aria-expanded',String(!form.hidden));});
  form.addEventListener('submit',async ev=>{ev.preventDefault();save.disabled=true;try{
   const a=start.value||null,b=end.value||null;if(Boolean(a)!==Boolean(b))throw Error('Angiv både start og slut, eller lad begge stå tomme.');if(isCompetition&&!kind.value)throw Error('Vælg en disciplin.');if(isCompetition&&!a)throw Error('Skydetider skal have et start- og sluttidspunkt.');if(a&&b<=a)throw Error('Sluttidspunktet skal være efter starttidspunktet.');
   await rpc('add_activity_session',{p_event_id:activity.id,p_date:date,p_start:a,p_end:b,p_discipline:isCompetition?kind.value:null,p_distance:isCompetition?null:Number(kind.value),p_label:note.value.trim()||null,p_capacity:capacity.value?Number(capacity.value):null});
   await reload();say(isCompetition?'Skydetiden er oprettet.':'Samlingen er oprettet.');
  }catch(err){say('Kunne ikke oprette: '+err.message);}finally{save.disabled=false;}});
  card.append(toggle,form);root.append(card);
 }
}
async function reload(){const sessions=await rpc('list_activity_sessions',{p_event_id:activity.id});renderDays(sessions||[]);}

function localDatetime(value){if(!value)return '';const d=new Date(value);const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Copenhagen',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,hourCycle:'h23'}).format(d);const [day,time]=parts.split(' ');const [y,m,dd]=day.split('-');return `${dd}-${m}-${y} ${time}`;}
function parseDanishDateTime(text){if(!text)return null;const match=/^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(text.trim());if(!match)throw Error('Brug DD-MM-ÅÅÅÅ TT:MM (24-timersformat).');const [,dd,mm,yyyy,hh,min]=match;const y=+yyyy,m=+mm,d=+dd,h=+hh,mi=+min;const check=new Date(Date.UTC(y,m-1,d));if(check.getUTCFullYear()!==y||check.getUTCMonth()!==m-1||check.getUTCDate()!==d||h>23||mi>59)throw Error('Ugyldig dato eller tid.');
 // Resolve Denmark local time to UTC and reject nonexistent/ambiguous DST times.
 const local=`${yyyy}-${mm}-${dd} ${hh}:${min}`;const matches=[];
 for(let offset=-60;offset<=180;offset+=60){const candidate=new Date(Date.UTC(y,m-1,d,h,mi)-offset*60000);const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Copenhagen',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',hour12:false}).format(candidate);if(parts===local)matches.push(candidate.toISOString());}
 if(matches.length!==1)throw Error('Tidspunktet er ugyldigt eller tvetydigt ved sommertidsskift. Vælg et andet klokkeslæt.');return matches[0];}
function proposedDates(){const start=parseDanishDateTime($('basicStart').value),end=parseDanishDateTime($('basicEnd').value);if(!start||!end||end<=start)throw Error('Slutdato skal være efter startdato.');return [start,end];}
function chooseMovedDates(rows,proposedActivity) {
 if (!rows.length) return Promise.resolve({});
 const dialog=elem('dialog');
 dialog.style.width='min(36rem, calc(100% - 2rem))';
 const form=elem('form');
 form.method='dialog';
 form.append(elem('h2','Vælg nye datoer'));
 const controls=rows.map(row=>{
  const select=elem('select');
  select.required=true;
  fillActivityDateSelect(select,proposedActivity);
  const name=row.discipline_name||row.distance_m+' m samling';
  form.append(field(`${name} · ${formatDate(row.session_day)} · ${row.signed_up} tilmeldte`,select));
  return [row.session_id,select];
 });
 const save=elem('button','Fortsæt');
 save.value='save';
 const cancel=elem('button','Annuller');
 cancel.type='button';
 cancel.addEventListener('click',()=>dialog.close());
 form.append(save,cancel);
 dialog.append(form);
 document.body.append(dialog);
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>{
   resolve(dialog.returnValue==='save' ? Object.fromEntries(controls.map(([id,select])=>[id,select.value])) : null);
   dialog.remove();
  },{once:true});
  dialog.showModal();
 });
}

$('basics').addEventListener('submit',async ev=>{ev.preventDefault();const button=ev.submitter||$('basics').querySelector('button[type="submit"]');button.disabled=true;try{
 const [startISO,endISO]=proposedDates(),deadline=parseDanishDateTime($('basicDeadline').value);
 if(deadline&&deadline>startISO)throw Error('Tilmeldingsfristen skal være før aktivitetens start.');
 const changed=startISO!==new Date(activity.starts_at).toISOString()||endISO!==new Date(activity.ends_at).toISOString();
 let mapping={};if(changed){const affected=await rpc('preview_event_date_change',{p_event_id:activity.id,p_starts_at:startISO,p_ends_at:endISO});const proposedActivity={starts_at:startISO,ends_at:endISO};
 mapping=await chooseMovedDates((affected||[]).filter(row=>row.outside_new_period),proposedActivity);
 if(mapping===null)return;
 if(!confirm(`Gem alle oplysninger og flyt ${Object.keys(mapping).length} skydetider eller samlinger?`))return;
 // Date update and basics update are separate existing RPC calls, not atomic.
 await rpc('update_event_dates_with_sessions',{p_event_id:activity.id,p_starts_at:startISO,p_ends_at:endISO,p_session_dates:mapping});}
 await rpc('update_event_basics',{p_event_id:activity.id,p_title:$('basicTitle').value.trim(),p_description:$('basicDescription').value.trim()||null,p_starts_at:startISO,p_ends_at:endISO,p_deadline:deadline});
 await rpc('save_event_location',{p_event_id:activity.id,p_location:$('basicLocation').value.trim()||null});activity=await eventDetail();await reload();$('basicSaveStatus').textContent='Alle grundlæggende oplysninger er gemt.';say('Alle grundlæggende oplysninger er gemt.');
 }catch(e){$('basicSaveStatus').textContent='Kunne ikke gemme: '+e.message;say('Kunne ikke gemme alle oplysninger: '+e.message);}finally{button.disabled=false;}});

function updateRegistrationState() {
 const draft = activity.visibility==='draft';
 const published = activity.visibility==='open';
 const open = published && activity.registration_status==='open';
 $('publicationState').textContent = draft ? 'Aktiviteten er en kladde.'
  : published ? 'Aktiviteten er offentliggjort.' : '';
 $('publishActivity').hidden = !draft;
 $('registrationState').textContent = open ? 'Åben for tilmelding' : 'Lukket for tilmelding';
 $('openRegistration').disabled = !published || open;
 $('closeRegistration').disabled = !open;
}

$('publishActivity').addEventListener('click',async()=>{
 if (!activity || activity.visibility!=='draft') return;
 if (!confirm('Offentliggør aktiviteten for gruppen? Tilmeldingen åbnes separat.')) return;
 const publish = $('publishActivity');
 publish.disabled = true;
 try {
  await rpc('publish_group_event',{p_event_id:activity.id});
  activity = await eventDetail();
  updateRegistrationState();
  await loadSelectionAthletes();
  say('Aktiviteten er offentliggjort. Du kan nu åbne tilmeldingen.');
 } catch (error) {
  say('Kunne ikke offentliggøre aktiviteten: '+error.message);
 } finally {
  updateSelectionActions();
 }
});

async function setRegistration(status) {
 if (!activity || activity.visibility!=='open') return;
 if (!confirm(status==='closed'?'Luk tilmeldingen? Eksisterende tilmeldinger bevares.':'Åbn tilmeldingen for nye tilmeldinger?')) return;
 const button=$(status==='closed'?'closeRegistration':'openRegistration');
 button.disabled=true;
 try {
  await rpc('set_event_registration_status',{p_event_id:activity.id,p_status:status});
  activity=await eventDetail();
  say(status==='closed'?'Tilmeldingen er lukket.':'Tilmeldingen er åbnet.');
 } catch(error) {
  say('Kunne ikke ændre tilmelding: '+error.message);
 } finally {
  updateRegistrationState();
 }
}
$('openRegistration').addEventListener('click',()=>setRegistration('open'));
$('closeRegistration').addEventListener('click',()=>setRegistration('closed'));
let selections = [];
let selectionRoster = [];
let selectionBusy = false;
let selectionsLoaded = false;

function selectionAllowed() {
 return ['draft','selected'].includes(activity?.visibility);
}

function updateSelectionActions() {
 const picker = $('athlete');
 const enabled = selectionAllowed() && selectionsLoaded && !selectionBusy;
 const hasPending = selections.some(row=>!row.published);
 picker.disabled = !enabled || picker.options.length<2;
 $('select').disabled = picker.disabled || !picker.value;
 $('publish').disabled = !enabled || !hasPending;
 $('publishActivity').disabled = selectionBusy || (selectionAllowed() && (!selectionsLoaded || hasPending));
 $('publicationHint').textContent = activity.visibility==='draft' && hasPending
  ? 'Gå til Udtagelser for at offentliggøre aktiviteten for de udtagne skytter.' : '';
 for (const button of $('selectedAthletes').querySelectorAll('button')) button.disabled = !enabled;
}

function renderSelections() {
 const picker = $('athlete');
 const rosterIds = new Set(selections.map(row=>row.person_id));
 const available = selectionRoster.filter(row=>!rosterIds.has(row.athlete_id));
 picker.replaceChildren(new Option('Vælg skytte',''),...available.map(row=>new Option(row.full_name,row.athlete_id)));

 const root = $('selectedAthletes');
 root.replaceChildren();
 const pending = selections.filter(row=>!row.published);
 const published = selections.filter(row=>row.published);
 for (const [heading,rows,canRemove] of [['Gemt som kladde',pending,true],['Offentliggjort',published,false]]) {
  if (!rows.length) continue;
  const list = elem('ul');
  for (const row of rows) {
   const item = elem('li');
   item.append(elem('span',row.full_name));
   if (canRemove) {
    const remove = elem('button','Fjern','secondary');
    remove.type = 'button';
    remove.setAttribute('aria-label','Fjern '+row.full_name+' fra udtagelsen');
    remove.addEventListener('click',()=>changeSelection(
     'coach_remove_pending_selection',{p_athlete_id:row.person_id},row.full_name+' er fjernet fra kladden.'
    ));
    item.append(' ',remove);
   }
   list.append(item);
  }
  root.append(elem('h3',heading+' ('+rows.length+')'),list);
 }
 if (!selections.length) root.append(elem('p','Der er endnu ingen udtagne skytter.'));
 if (!available.length) root.append(elem('p',selectionRoster.length
  ? 'Alle aktive skytter i gruppen er allerede udtaget.'
  : 'Der er ingen aktive skytter i gruppen.'));
 updateSelectionActions();
}

async function loadSelectionAthletes() {
 selectionsLoaded = false;
 updateSelectionActions();
 if (!selectionAllowed()) {
  $('selectionStatus').textContent = 'Udtagelse er tilgængelig for kladder og aktiviteter med udtagelse.';
  return;
 }
 try {
  const [roster,saved] = await Promise.all([
   q(db.rpc('my_coach_roster').select('athlete_id,full_name').eq('group_id',activity.group_id).order('full_name')),
   rpc('coach_event_selections',{p_event_id:activity.id})
  ]);
  selectionRoster = roster||[];
  selections = saved||[];
  selectionsLoaded = true;
  renderSelections();
 } catch (error) {
  $('selectionStatus').textContent = 'Kunne ikke hente udtagelserne: '+error.message;
 } finally {
  updateSelectionActions();
 }
}

async function changeSelection(action,args,success) {
 if (selectionBusy || !selectionAllowed() || !selectionsLoaded) return;
 selectionBusy = true;
 updateSelectionActions();
 try {
  await rpc(action,{p_event_id:activity.id,...args});
  if (action==='publish_event_selection') {
   activity = await eventDetail();
   updateRegistrationState();
  }
  $('selectionStatus').textContent = success;
  await loadSelectionAthletes();
 } catch(error) {
  $('selectionStatus').textContent = 'Kunne ikke ændre udtagelsen: '+error.message;
 } finally {
  selectionBusy = false;
  updateSelectionActions();
 }
}

$('athlete').addEventListener('change',updateSelectionActions);
$('select').addEventListener('click',()=>{
 const picker = $('athlete');
 if (!picker.value) return;
 changeSelection('coach_select_athlete',{p_athlete_id:picker.value},picker.selectedOptions[0].text+' er gemt i kladden.');
});
$('publish').addEventListener('click',()=>{
 if (!confirm('Offentliggør kladden og gør aktiviteten synlig for de udtagne skytter?')) return;
 changeSelection('publish_event_selection',{},'Udtagelserne er offentliggjort.');
});
(async()=>{try{activity=await eventDetail();if(!(await coachGroups()).has(activity.group_id))throw Error('Kun gruppetrænere kan administrere aktiviteten.');$('back').href='event.html?id='+encodeURIComponent(activity.id);if($('title'))$('title').textContent=activity.title;updateRegistrationState();$('basicTitle').value=activity.title||'';$('basicDescription').value=activity.description||'';try{$('basicLocation').value=(await rpc('get_event_location',{p_event_id:activity.id}))||'';}catch(error){console.warn('Sted kunne ikke hentes',error);$('basicLocation').value='';}$('basicStart').value=localDatetime(activity.starts_at);$('basicEnd').value=localDatetime(activity.ends_at);$('basicDeadline').value=localDatetime(activity.registration_deadline);const days=activityDates(activity);if($('dates'))$('dates').textContent=days.length===1?dayFmt.format(new Date(days[0]+'T12:00:00Z')):`${dayFmt.format(new Date(days[0]+'T12:00:00Z'))} til ${dayFmt.format(new Date(days.at(-1)+'T12:00:00Z'))}`;try{disciplines=await q(db.from('disciplines').select('code,name').eq('active',true).order('name'));}catch(error){console.warn('Discipliner kunne ikke hentes',error);disciplines=[];}await Promise.all([reload(),loadSelectionAthletes()]);}catch(e){if($('days'))$('days').replaceChildren();say('Kunne ikke åbne administrationen: '+e.message);}})();
