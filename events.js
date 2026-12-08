import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY),db=sb.schema('tp_next');
let user=null,person=null,events=[],current=null,coachGroups=new Set(),discCatalog=[];
const msg=s=>$('message').textContent=s;
const uuidRx=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function query(p){const {data,error}=await p;if(error)throw error;return data;}
async function rpc(fn,args){return query(db.rpc(fn,args));}
function optionList(el,rows){el.replaceChildren();for(const [value,label] of rows)el.add(new Option(label,value));}
function checkList(id,items,selected=[]){const root=$(id);root.replaceChildren();for(const [value,label] of items){const l=document.createElement('label');l.className='check';const b=document.createElement('input');b.type='checkbox';b.value=value;b.checked=selected.includes(value);l.append(b,document.createTextNode(label));root.append(l);}}
function checked(id){return [...$(id).querySelectorAll('input:checked')].map(x=>x.value);}
function selectedDays(){const values=$('eventDays').value.split(/\r?\n|,/).map(x=>x.trim()).filter(Boolean);if(!values.length||values.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(x)||Number.isNaN(Date.parse(x+'T00:00:00Z'))))throw Error('Indtast mindst én gyldig dato i formatet ÅÅÅÅ-MM-DD.');return [...new Set(values)];}
function iso(id){const v=$(id).value;return v?new Date(v).toISOString():null;}
async function loadIdentity(){person=await query(db.from('people').select('id').eq('auth_user_id',user.id).single());const roles=await query(db.from('group_role_grants').select('group_id,role').eq('person_id',person.id));const members=await query(db.from('group_memberships').select('group_id,status').eq('person_id',person.id));const active=new Set(members.filter(x=>x.status==='active').map(x=>x.group_id));coachGroups=new Set(roles.filter(x=>active.has(x.group_id)&&['coach','group_admin'].includes(x.role)).map(x=>x.group_id));$('coachArea').hidden=coachGroups.size===0;
 const groups=await query(db.from('groups').select('id,name'));optionList($('coachGroup'),groups.filter(g=>coachGroups.has(g.id)).map(g=>[g.id,g.name]));
 discCatalog=await query(db.from('disciplines').select('code,name').eq('active',true).order('name'));checkList('coachDisciplines',discCatalog.map(d=>[d.code,d.name]));}
async function refresh(preferred){events=await query(db.from('events').select('id,group_id,title,event_type,visibility,starts_at,ends_at,registration_deadline,capacity,allow_waitlist').order('starts_at',{ascending:true}));
 optionList($('eventSelect'),events.map(e=>[e.id,`${e.title} · ${new Date(e.starts_at).toLocaleDateString('da-DK')} · ${e.visibility}`]));if(preferred&&events.some(e=>e.id===preferred))$('eventSelect').value=preferred;await selectEvent();}
async function selectEvent(){current=events.find(e=>e.id===$('eventSelect').value)||null;$('participation').hidden=!current;$('participants').hidden=!current;$('configArea').hidden=!current||!coachGroups.has(current.group_id);
 if(!current){$('eventInfo').textContent='Ingen synlige aktiviteter.';$('myStatus').textContent='';return;}
 $('eventInfo').textContent=`${current.title} · ${new Date(current.starts_at).toLocaleString('da-DK')} til ${new Date(current.ends_at).toLocaleString('da-DK')} · ${current.visibility}`;
 const [disc,days,mine]=await Promise.all([
 query(db.from('event_disciplines').select('discipline_code').eq('event_id',current.id)),
 query(db.from('event_days').select('event_day').eq('event_id',current.id)),
 rpc('my_event_registration',{p_event_id:current.id})]);
 checkList('disciplines',disc.map(d=>[d.discipline_code,discCatalog.find(x=>x.code===d.discipline_code)?.name||d.discipline_code]),mine?.disciplines||[]);
 checkList('days',days.map(d=>[d.event_day,new Date(d.event_day+'T12:00:00').toLocaleDateString('da-DK')]),mine?.days||[]);
 $('myStatus').textContent=mine?`Min tilmelding: ${mine.status}`:'Du er ikke tilmeldt.';
 const canEdit=current.visibility==='open'&&(!current.registration_deadline||Date.now()<=new Date(current.registration_deadline).getTime());
 $('register').hidden=!canEdit||!!mine;$('change').hidden=!canEdit||!['registered','waitlisted'].includes(mine?.status);
 $('cancel').hidden=!canEdit||!['registered','waitlisted'].includes(mine?.status);
 await loadParticipants();if(coachGroups.has(current.group_id)){checkList('coachDisciplines',discCatalog.map(d=>[d.code,d.name]),disc.map(d=>d.discipline_code));$('eventDays').value=days.map(d=>d.event_day).join('\n');}
}
function addCell(row,text){const td=document.createElement('td');td.textContent=text??'';row.append(td);}
async function loadParticipants(){if(!current)return;const list=await rpc('event_participant_list',{p_event_id:current.id});const tbody=$('participantRows');tbody.replaceChildren();for(const r of list||[]){const tr=document.createElement('tr');[r.display_name,r.registration_status,(r.selected_disciplines||[]).join('; '),(r.selected_days||[]).join('; ')].forEach(v=>addCell(tr,v));tbody.append(tr);}$('exportParticipants').hidden=!coachGroups.has(current.group_id);}
$('reloadParticipants').addEventListener('click',()=>action($('reloadParticipants'),async()=>{await loadParticipants();return 'Opdateret.';}));
function csv(v){return '"'+String(v??'').replaceAll('"','""')+'"';}
$('exportParticipants').addEventListener('click',()=>action($('exportParticipants'),async()=>{if(!current||!coachGroups.has(current.group_id))throw Error('Kun trænere.');const rows=await rpc('coach_event_export',{p_event_id:current.id});const lines=[['Navn','Status','Tilmeldt','Discipliner','Dage'],...(rows||[]).map(r=>[r.full_name,r.registration_status,r.registered_at,(r.disciplines||[]).join('; '),(r.days||[]).join('; ')])];const blob=new Blob(['\uFEFF'+lines.map(line=>line.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='deltagerliste-test.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return 'CSV eksporteret.';}));
async function action(button,fn){button.disabled=true;msg('');try{const result=await fn();msg(result||'Gennemført i testprojektet.');}catch(e){msg('Fejl: '+e.message);}finally{button.disabled=false;}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();await action(e.submitter,async()=>{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display(data.user);return 'Logget ind.';});});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();await display(null);});
$('refresh').addEventListener('click',()=>action($('refresh'),async()=>{await refresh(current?.id);}));
$('eventSelect').addEventListener('change',()=>selectEvent().catch(e=>msg('Fejl: '+e.message)));
$('createForm').addEventListener('submit',async e=>{e.preventDefault();await action(e.submitter,async()=>{const start=iso('start'),end=iso('end'),deadline=iso('deadline');if(!start||!end||new Date(end)<=new Date(start))throw Error('Sluttidspunkt skal ligge efter start.');const cap=$('capacity').value?Number($('capacity').value):null;if(cap!==null&&(!Number.isInteger(cap)||cap<1))throw Error('Ugyldig kapacitet.');const id=await rpc('create_group_event',{p_group_id:$('coachGroup').value,p_title:$('title').value.trim(),p_type:$('type').value,p_starts_at:start,p_ends_at:end,p_deadline:deadline,p_capacity:cap,p_allow_waitlist:$('waitlist').checked});await refresh(id);return 'Kladde oprettet. Vælg discipliner og dage før åbning.';});});
async function configure(open){if(!current||!coachGroups.has(current.group_id))throw Error('Vælg et stævne i din trænergruppe.');const disciplines=checked('coachDisciplines'),days=selectedDays();if(!disciplines.length)throw Error('Vælg mindst én disciplin.');await rpc('configure_group_event',{p_event_id:current.id,p_disciplines:disciplines,p_days:days,p_make_open:open});await refresh(current.id);return open?'Stævnet er åbnet for tilmelding.':'Mulighederne er gemt.';}
$('saveDraft').addEventListener('click',()=>action($('saveDraft'),()=>configure(false)));
$('publishOpen').addEventListener('click',()=>action($('publishOpen'),()=>configure(true)));
async function participation(fn){if(!current)throw Error('Vælg et stævne.');const d=checked('disciplines'),days=checked('days');if(!d.length||!days.length)throw Error('Vælg mindst én disciplin og dag.');const status=await rpc(fn,{p_event_id:current.id,p_disciplines:d,p_days:days});await refresh(current.id);return status?`Tilmelding: ${status}`:'Tilmeldingen er opdateret.';}
$('register').addEventListener('click',()=>action($('register'),()=>participation('register_for_group_event')));
$('change').addEventListener('click',()=>action($('change'),()=>participation('change_my_event_registration')));
$('cancel').addEventListener('click',()=>action($('cancel'),async()=>{if(!current||!confirm('Vil du afmelde dig dette stævne?'))return 'Afmelding annulleret.';await rpc('cancel_my_event_registration',{p_event_id:current.id});await refresh(current.id);return 'Du er afmeldt.';}));
$('selectAthlete').addEventListener('click',()=>action($('selectAthlete'),async()=>{if(!current||!uuidRx.test($('selectedAthlete').value.trim()))throw Error('Indtast et gyldigt person-ID.');await rpc('coach_select_athlete',{p_event_id:current.id,p_athlete_id:$('selectedAthlete').value.trim()});return 'Atleten er udtaget, men endnu ikke offentliggjort.';}));
$('publishSelection').addEventListener('click',()=>action($('publishSelection'),async()=>{if(!current||!confirm('Offentliggør udtagelserne til de udvalgte atleter?'))return 'Ingen ændring.';await rpc('publish_event_selection',{p_event_id:current.id});await refresh(current.id);return 'Udtagelser offentliggjort.';}));
async function display(u){user=u;person=null;events=[];current=null;$('login').hidden=!!u;$('workspace').hidden=!u;$('logout').hidden=!u;msg('');if(u){await loadIdentity();await refresh();}}
async function start(){if(SUPABASE_URL.includes('DIT_TESTPROJEKT')||SUPABASE_ANON_KEY.includes('DIN_PUBLISHABLE')){msg('Indsæt testprojektets URL og publishable key i config.js.');return;}const {data:{user:u}}=await sb.auth.getUser();await display(u);}
start().catch(e=>msg('Kunne ikke starte: '+e.message));
