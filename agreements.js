import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY),db=sb.schema('tp_next');
let agreements=[],selected=null,latest=null,canEdit=false;
const msg=s=>$('message').textContent=s;
const fields={long_term_goals:'long',short_term_goals:'short',technical_focus:'technical',training_volume:'volume',agreements:'actions',evaluation:'evaluation',goal_status:'goalStatus',review_date:'review'};
function fill(content={}){for(const [key,id] of Object.entries(fields))$(id).value=content[key]??(key==='goal_status'?'not_started':'');}
function collect(){const obj={};for(const [key,id] of Object.entries(fields))obj[key]=$(id).value;return obj;}
async function rpc(name,args){const {data,error}=await db.rpc(name,args);if(error)throw error;return data;}
async function loadList(preserve=true){const old=preserve?$('agreement').value:null;const labels=await rpc('my_agreement_labels',{});const labelMap=new Map((labels||[]).map(x=>[x.agreement_id,`${x.athlete_name} · ${x.group_name}`]));const {data,error}=await db.from('agreement_latest').select('agreement_id,athlete_person_id,group_id,status,version_id,version_number,content,changed_at').order('agreement_id');if(error)throw error;agreements=data||[];
 $('agreement').replaceChildren();for(const a of agreements){const opt=new Option(`${labelMap.get(a.agreement_id)||"Aftale"} · ${a.status}`,a.agreement_id);$('agreement').add(opt);}
 if(old&&agreements.some(a=>a.agreement_id===old))$('agreement').value=old;
 await loadSelected();}
async function loadSelected(){selected=agreements.find(a=>a.agreement_id===$('agreement').value)||null;latest=null;
 $('editor').hidden=!selected;$('historyCard').hidden=!selected;
 if(!selected){$('agreementInfo').textContent='Ingen tilgængelige aftaler. Testkonti skal være knyttet til en atlet eller trænergruppe.';return;}
 $('agreementInfo').textContent=`Atletaftale · Status: ${{draft:'Kladde',open:'Åben',closed:'Afsluttet'}[selected.status]||selected.status}`;
 latest=selected.version_id;fill(selected.content||{});canEdit=await rpc('can_edit_agreement',{p_agreement_id:selected.agreement_id});$('form').hidden=!canEdit;
 $('approve').hidden=!canEdit;$('approve').disabled=!canEdit||!latest||selected.status==='archived';$('save').disabled=!canEdit||selected.status==='archived';
 if(latest){try{const status=await rpc('agreement_approval_status',{p_version_id:latest});$('approval').textContent=`Version ${selected.version_number} · Atlet: ${status.athlete_approved?'Godkendt':'Afventer'} · Træner: ${status.coach_approved?'Godkendt':'Afventer'} · ${status.fully_approved?'Fuldt godkendt':'Afventer dobbeltgodkendelse'}`;}catch(e){$('approval').textContent='Kunne ikke hente godkendelsesstatus: '+e.message;}}
 else $('approval').textContent='Ingen version endnu. Gem den første version.';
 await loadHistory();await loadGuests();}
async function loadGuests(){const area=$('guestShare');const rows=$('guestRows');rows.replaceChildren();area.hidden=true;
 try{const guests=await rpc('my_agreement_guest_options',{p_agreement_id:selected.agreement_id});area.hidden=false;
 if(!guests?.length){rows.textContent='Ingen tilknyttede gæstetrænere i denne gruppe.';return;}
 for(const g of guests){const wrap=document.createElement('div');wrap.className='guestRow';const label=document.createElement('span');label.textContent=g.guest_name;const btn=document.createElement('button');btn.type='button';btn.textContent=g.allowed?'Fjern adgang':'Giv læseadgang';btn.addEventListener('click',async()=>{await guarded(btn,async()=>{await rpc('set_guest_agreement_access',{p_agreement_id:selected.agreement_id,p_guest_person_id:g.guest_person_id,p_allow:!g.allowed});await loadGuests();msg('Delingsindstillingen er opdateret.');});});wrap.append(label,btn);rows.append(wrap);}
 }catch(e){if(!String(e.message).includes('Only the athlete'))msg('Kunne ikke hente gæstetrænere: '+e.message);}}
async function loadHistory(){const {data,error}=await db.from('agreement_versions').select('id,version_number,content,changed_at').eq('agreement_id',selected.agreement_id).order('version_number',{ascending:false}).limit(50);if(error)throw error;
 $('history').replaceChildren();for(const v of data||[]){const details=document.createElement('details');details.className='historyItem';const summary=document.createElement('summary');summary.textContent=`Version ${v.version_number} · ${new Date(v.changed_at).toLocaleString('da-DK')}`;const fieldLabels={long_term_goals:'Langsigtede mål',short_term_goals:'Kortsigtede mål',technical_focus:'Tekniske fokusområder',training_volume:'Træningsmængde',agreements:'Aftaler med trænerteamet',evaluation:'Evaluering',goal_status:'Status på mål',review_date:'Næste evaluering'};
 const statuses={not_started:'Ikke påbegyndt',in_progress:'I gang',achieved:'Opnået',closed:'Afsluttet'};
 const box=document.createElement('div');box.className='versionFields';for(const [key,label] of Object.entries(fieldLabels)){const wrapper=document.createElement('label');wrapper.textContent=label;const input=document.createElement('textarea');input.readOnly=true;input.rows=key==='long_term_goals'||key==='short_term_goals'||key==='agreements'?3:2;const value=v.content?.[key];input.value=key==='goal_status'?(statuses[value]||value||''):key==='review_date'&&value?new Date(value+'T12:00:00').toLocaleDateString('da-DK'):String(value??'');wrapper.append(input);box.append(wrapper);}details.append(summary,box);$('history').append(details);}}
async function guarded(button,action){button.disabled=true;msg('');try{await action();}catch(e){msg('Fejl: '+e.message);}finally{button.disabled=false;}}
$('form').addEventListener('submit',async e=>{e.preventDefault();const button=$('save');await guarded(button,async()=>{if(!selected||!canEdit)throw Error('Ingen redigeringsadgang');const content=collect();if(!content.long_term_goals.trim()||!content.short_term_goals.trim()||!content.agreements.trim()||!content.review_date)throw Error('Udfyld obligatoriske felter.');await rpc('save_agreement_version',{p_agreement_id:selected.agreement_id,p_content:content});await loadList();msg('Ny version gemt. Godkendelser af den tidligere version gælder ikke for den nye.');});});
$('approve').addEventListener('click',async()=>{await guarded($('approve'),async()=>{if(!latest||!canEdit)throw Error('Ingen godkendelsesadgang');await rpc('approve_agreement_version',{p_version_id:latest});await loadList();msg('Din godkendelse er registreret for den seneste version.');});});
$('agreement').addEventListener('change',()=>loadSelected().catch(e=>msg(e.message)));
$('reload').addEventListener('click',()=>loadList().catch(e=>msg(e.message)));
async function display(){const {data:{user}}=await sb.auth.getUser();$('login').hidden=!!user;$('workspace').hidden=!user;$('logout').hidden=!user;if(user)await loadList(false);}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display();}catch(e){msg('Login mislykkedes: '+e.message);}finally{b.disabled=false;}});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();agreements=[];selected=null;latest=null;await display();msg('Logget ud.');});
if(SUPABASE_URL.includes('DIT_TESTPROJEKT'))msg('Konfigurer testprojektets URL i config.js.');else display().catch(e=>msg('Kunne ikke indlæse aftaler: '+e.message));
