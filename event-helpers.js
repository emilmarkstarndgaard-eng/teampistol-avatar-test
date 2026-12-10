import {$,db,q,rpc,init,setupAccount,elem,eventDetail,coachGroups,person,sb} from './shared.js';
init('Eventhjælpere','events.html');setupAccount();
const fields={viewParticipants:'can_view_participants',manageRooms:'can_manage_rooms',manageAccommodation:'can_manage_accommodation',manageOvernight:'can_manage_overnight',manageActivities:'can_manage_activities',manageTransport:'can_manage_transport'};
const labels={view_participants:'Deltageroversigt',manage_rooms:'Værelser',manage_accommodation:'Overnatningssteder',manage_overnight:'Overnatning',manage_activities:'Aktiviteter og sessioner',manage_transport:'Transport og samkørsel'};
let activity=null,rows=[];
const sayForm=s=>{$('formStatus').textContent=s;};
const setFields=row=>{for(const [id,column] of Object.entries(fields))$(id).checked=!!row?.[column];$('validUntil').value=row?.valid_until?toLocal(row.valid_until):'';$('note').value=row?.note||'';};
function toLocal(value){const d=new Date(value);const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;}
function selectedRow(){return rows.find(r=>r.person_id===$('person').value)||null;}
function render(){const root=$('grants');root.replaceChildren();if(!rows.length){root.append(elem('p','Ingen aktive gruppemedlemmer eller tidligere hjælpertildelinger fundet.'));return;}
 for(const r of rows){if(!r.grant_id)continue;const card=elem('article',null,'helper-card');card.append(elem('h3',r.full_name));const status=r.revoked_at?'Tilbagekaldt':r.valid_until&&new Date(r.valid_until)<=new Date()?'Udløbet':'Tildelt';card.append(elem('p',status,'helper-meta'));
 const active=Object.entries(labels).filter(([k])=>r[k]);card.append(elem('p',active.length?'Rettigheder: '+active.map(([,v])=>v).join(', '):'Ingen rettigheder valgt.'));
 if(r.valid_until)card.append(elem('p','Udløber: '+new Date(r.valid_until).toLocaleString('da-DK')));if(r.note)card.append(elem('p','Bemærkning: '+r.note));
 const actions=elem('div',null,'helper-actions');const edit=elem('button','Redigér');edit.type='button';edit.addEventListener('click',()=>{$('person').value=r.person_id;setFields(r);sayForm('Tildelingen er indlæst i formularen.');window.scrollTo({top:0,behavior:'smooth'});});actions.append(edit);
 if(!r.revoked_at){const revoke=elem('button','Tilbagekald','helper-danger');revoke.type='button';revoke.addEventListener('click',async()=>{if(!confirm(`Tilbagekald alle hjælperrettigheder for ${r.full_name} på denne aktivitet?`))return;revoke.disabled=true;try{await rpc('revoke_event_helper_grant',{p_grant_id:r.grant_id});await load();sayForm('Hjælperadgangen er tilbagekaldt.');}catch(e){sayForm('Kunne ikke tilbagekalde: '+e.message);}finally{revoke.disabled=false;}});actions.append(revoke);}card.append(actions);root.append(card);}
}
async function load(){rows=await rpc('event_helper_admin_list',{p_event_id:activity.id})||[];const select=$('person'),old=select.value;select.replaceChildren(new Option('Vælg person',''));for(const r of rows){const suffix=r.grant_id?(r.revoked_at?' · tilbagekaldt':' · har tildeling'):'';select.add(new Option(r.full_name+suffix,r.person_id));}if(rows.some(r=>r.person_id===old))select.value=old;render();}
$('person').addEventListener('change',()=>setFields(selectedRow()));
$('clear').addEventListener('click',()=>{ $('person').value='';setFields(null);sayForm('Felterne er nulstillet.');});
$('save').addEventListener('click',async()=>{const btn=$('save');btn.disabled=true;try{const personId=$('person').value;if(!personId)throw Error('Vælg en person.');const args={p_person_id:personId,p_event_id:activity.id,p_can_view_participants:$('viewParticipants').checked,p_can_manage_rooms:$('manageRooms').checked,p_can_manage_accommodation:$('manageAccommodation').checked,p_can_manage_overnight:$('manageOvernight').checked,p_can_manage_activities:$('manageActivities').checked,p_valid_until:$('validUntil').value?new Date($('validUntil').value).toISOString():null,p_note:$('note').value.trim()||null,p_can_manage_transport:$('manageTransport').checked};
 if(!Object.entries(args).some(([k,v])=>k.startsWith('p_can_')&&v))throw Error('Vælg mindst én rettighed.');if(args.p_valid_until&&new Date(args.p_valid_until)<=new Date())throw Error('Udløbstidspunktet skal ligge i fremtiden.');
 await rpc('set_event_helper_grant',args);await load();sayForm('Hjælperadgangen er gemt.');}catch(e){sayForm('Kunne ikke gemme: '+e.message);}finally{btn.disabled=false;}});
(async()=>{try{activity=await eventDetail();const current=await person();const groups=await coachGroups();if(!groups.has(activity.group_id)){// Systemadministratorer tillades af databasefunktionen; frontend lader databasen afgøre denne adgang.
 const {data:admin,error}=await db.rpc('is_current_system_admin');if(error||!admin)throw Error('Kun aktivitetens gruppetrænere eller systemadministratorer kan administrere hjælpere.');}
 $('back').href='event-manage.html?id='+encodeURIComponent(activity.id);await load();}catch(e){$('grants').textContent='Kunne ikke åbne hjælperadministrationen: '+e.message;}}
)();
