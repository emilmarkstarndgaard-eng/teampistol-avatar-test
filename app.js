import {sb, db} from './shared.js';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const setStatus=s=>$('status').textContent=s;
const uuidRx=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let user,person,photoUrl;
let competitionSetup = null;
function showTab(id){if(competitionSetup?.required)id='identity';document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!==id);document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===id)));setStatus('');}
function cell(row,value){const td=document.createElement('td');td.textContent=value??'';row.append(td);}
function checks(id,items,selected){$(id).replaceChildren();for(const item of items){const label=document.createElement('label');label.className='check';const box=document.createElement('input');box.type='checkbox';box.value=item.id;box.checked=selected.includes(item.id);label.append(box,document.createTextNode(item.name));$(id).append(label);}}
function renderDisciplinePicker(disciplines, selectedCodes) {
  const root = $('disciplines');
  const search = $('disciplineSearch');
  const groups = new Map();
  const selected = new Set(selectedCodes);
  const items = [];
  root.replaceChildren();
  search.value = '';

  for (const {code, name, group_name, format_version} of disciplines) {
    const distance = name.match(/^(\d+)\s*m\b/i)?.[1];
    const group = distance ? Number(distance) : Infinity;
    if (!groups.has(group)) groups.set(group, []);
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = code;
    check.checked = selected.has(code);
    const display = group_name ? `${name} · ${group_name} · v${format_version}` : name;
    label.append(check, document.createTextNode(display));
    const item = {label, check, name: display, searchText: (display + ' ' + code).toLocaleLowerCase('da')};
    groups.get(group).push(item);
    items.push(item);
  }

  const sections = [];
  for (const distance of [...groups.keys()].sort((a, b) => a - b)) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = Number.isFinite(distance) ? distance + ' m' : 'Øvrige discipliner';
    const choices = document.createElement('div');
    choices.className = 'discipline-options';
    const entries = groups.get(distance);
    choices.append(...entries.map(item => item.label));
    fieldset.append(legend, choices);
    root.append(fieldset);
    sections.push({fieldset, entries});
  }

  function showSelected() {
    const selection = items.filter(item => item.check.checked);
    $('disciplineSelection').replaceChildren(...selection.map(item => {
      const chip = document.createElement('li');
      chip.textContent = item.name;
      return chip;
    }));
    $('disciplineSelectionEmpty').hidden = selection.length > 0;
    $('disciplineCount').textContent = selection.length + ' valgt';
  }

  search.oninput = () => {
    const terms = search.value.toLocaleLowerCase('da').trim().split(/\s+/);
    let matches = 0;
    for (const {fieldset, entries} of sections) {
      let visible = 0;
      for (const item of entries) {
        const match = terms.every(term => item.searchText.includes(term));
        item.label.hidden = !match;
        if (match) visible++;
      }
      fieldset.hidden = !visible;
      matches += visible;
    }
    $('disciplineSearchEmpty').hidden = matches > 0;
  };
  root.onchange = showSelected;
  showSelected();
  search.oninput();
}

async function one(table,column,value,fields='*'){const {data,error}=await db.from(table).select(fields).eq(column,value).maybeSingle();if(error)throw error;return data;}
async function loadProfile(){const {data:p,error}=await db.from('people').select('id,full_name,date_of_birth').eq('auth_user_id',user.id).maybeSingle();if(error)throw error;if(!p)throw Error('Din testkonto er ikke knyttet til en person i tp_next.people.');person=p;
 $('profilePersonId').value=p.id;$('profilePersonIdentity').hidden=false;
 $('fullName').value=p.full_name||'';$('birthDate').value=p.date_of_birth||'';
 const contact=await one('person_contacts','person_id',p.id,'email,phone,address_line1,postal_code,city');
 $('contactEmail').value=contact?.email||'';$('phone').value=contact?.phone||'';$('address').value=contact?.address_line1||'';$('postcode').value=contact?.postal_code||'';$('city').value=contact?.city||'';
 const {data:ds,error:de}=await db.rpc('discipline_catalog');if(de)throw de;
 const {data:ad,error:ae}=await db.from('athlete_disciplines').select('discipline_code').eq('person_id',p.id);if(ae)throw ae;
 renderDisciplinePicker((ds || []).filter(d => d.selectable), (ad || []).map(d => d.discipline_code));
 const {data:clubs,error:ce}=await db.from('clubs').select('id,name,country_code').eq('active',true).order('name');if(ce)throw ce;
 const {data:mine,error:me}=await db.from('person_clubs').select('club_id,is_primary').eq('person_id',p.id);if(me)throw me;
 const namedClubs = (clubs || []).map(c => ({...c,name:c.country_code ? c.name + ' · ' + c.country_code : c.name}));
 checks('clubs',namedClubs,(mine||[]).map(x=>x.club_id));$('primaryClub').replaceChildren(new Option('Ingen primær klub',''));
 for(const c of namedClubs)$('primaryClub').add(new Option(c.name,c.id));$('primaryClub').value=mine?.find(x=>x.is_primary)?.club_id||'';
 const share=await one('contact_sharing','person_id',p.id,'share_email,share_phone,share_clubs');$('shareEmail').checked=!!share?.share_email;$('sharePhone').checked=!!share?.share_phone;$('shareClubs').checked=!!share?.share_clubs;
 const year=p.date_of_birth?Number(p.date_of_birth.slice(0,4))+22:null;$('junior').textContent=year?`Første seniorår: ${year}`:'Fødselsdato mangler.';
}
async function call(fn,args){const {error}=await db.rpc(fn,args);if(error)throw error;}
function wireForm(id,handler){$(id).addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{await handler();setStatus('Ændringer gemt i testprojektet.');}catch(err){setStatus('Kunne ikke gemme: '+err.message);}finally{button.disabled=false;}});}
async function loadProfileSetup() {
  const { data, error } = await db.rpc('my_profile_setup');
  if (error) throw error;
  competitionSetup = data?.[0] ?? null;
  const required = Boolean(competitionSetup?.required);
  const showCategory = required || Boolean(competitionSetup?.confirmed);
  $('identityHeading').textContent = required ? 'Færdiggør din profil' : 'Mine oplysninger';
  $('profileSetupIntro').hidden = !required;
  $('tabs').hidden = required;
  $('contactForm').hidden = required;
  $('competitionProfileFields').hidden = !showCategory;
  $('competitionCategory').value = competitionSetup?.category || '';
  $('competitionCategory').required = showCategory;
  $('birthDate').required = showCategory;
  $('birthDate').max = new Date().toLocaleDateString('sv-SE', { timeZone:'Europe/Copenhagen' });
  $('confirmProfileNameWrap').hidden = !required;
  $('confirmProfileName').required = required;
  $('confirmProfileName').checked = false;
  $('saveIdentity').textContent = required ? 'Bekræft profil' : showCategory ? 'Gem oplysninger' : 'Gem navn og fødselsdato';
}

$('fullName').addEventListener('input', () => { $('confirmProfileName').checked = false; });
wireForm('identityForm', async () => {
  const wasRequired = competitionSetup?.required;
  const identity = { p_full_name:$('fullName').value.trim(), p_birth_date:$('birthDate').value || null };
  if (wasRequired || competitionSetup?.confirmed) {
    await call('save_competition_profile', {
      ...identity, p_category:$('competitionCategory').value,
      p_confirm_name:$('confirmProfileName').checked
    });
  } else {
    await call('update_my_identity', identity);
  }
  if (wasRequired && new URLSearchParams(location.search).has('setup')) {
    location.replace('dashboard.html');
    return;
  }
  await loadProfileSetup();
  await loadProfile();
});
wireForm('contactForm',async()=>{const payload={person_id:person.id,email:$('contactEmail').value.trim()||null,phone:$('phone').value.trim()||null,address_line1:$('address').value.trim()||null,postal_code:$('postcode').value.trim()||null,city:$('city').value.trim()||null};const {error}=await db.from('person_contacts').upsert(payload,{onConflict:'person_id'});if(error)throw error;});
wireForm('disciplineForm',async()=>{await call('set_my_disciplines',{p_codes:[...$('disciplines').querySelectorAll('input:checked')].map(x=>x.value)});});
wireForm('clubForm',async()=>{const ids=[...$('clubs').querySelectorAll('input:checked')].map(x=>x.value),primary=$('primaryClub').value||null;if(primary&&!ids.includes(primary))throw Error('Vælg også den primære klub på listen.');await call('set_my_clubs',{p_club_ids:ids,p_primary:primary});});
wireForm('sharingForm',async()=>{const {error}=await db.from('contact_sharing').upsert({person_id:person.id,share_email:$('shareEmail').checked,share_phone:$('sharePhone').checked,share_clubs:$('shareClubs').checked},{onConflict:'person_id'});if(error)throw error;});
$('refreshAccess').addEventListener('click',async()=>{try{const {data,error}=await db.rpc('my_access_overview');if(error)throw error;const body=$('accessRows');body.replaceChildren();for(const a of data||[]){const row=document.createElement('tr');for(const v of [a.viewer_name,a.group_name,a.access_kind,a.can_see_results?'Ja':'Nej',a.can_see_contact?'Ja':'Nej',a.can_see_agreement?'Ja':'Nej'])cell(row,v);body.append(row);}setStatus(`${data?.length||0} registrerede adgangsrelationer.`);}catch(err){setStatus('Kunne ikke hente adgangsoversigt: '+err.message);}});
$('uploadAvatar').addEventListener('click',async()=>{const f=$('avatarFile').files?.[0];if(!f||f.type!=='image/jpeg'||f.size<1||f.size>2097152){setStatus('Vælg JPEG på højst 2 MB.');return;}const h=new Uint8Array(await f.slice(0,3).arrayBuffer());if(h[0]!==255||h[1]!==216||h[2]!==255){setStatus('Filen har ikke et JPEG-header.');return;}try{const {error}=await sb.storage.from('tp-avatars-dev').upload(`${user.id}/avatar.jpg`,f,{upsert:true,contentType:'image/jpeg',cacheControl:'0'});if(error)throw error;setStatus('Billedet er uploadet.');}catch(err){setStatus('Upload fejlede: '+err.message);}});
$('viewAvatar').addEventListener('click',async()=>{try{const {data,error}=await sb.storage.from('tp-avatars-dev').download(`${user.id}/avatar.jpg`);if(error)throw error;if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=URL.createObjectURL(data);$('avatar').src=photoUrl;$('avatar').hidden=false;setStatus('Billedet er hentet.');}catch(err){setStatus('Kunne ikke hente billede: '+err.message);}});
$('copyProfilePersonId').onclick = async () => {
  const field = $('profilePersonId');
  if (!field.value) return;
  try {
    await navigator.clipboard.writeText(field.value);
    setStatus('Person-id er kopieret.');
  } catch {
    field.focus();
    field.select();
    setStatus('Person-id er markeret og kan kopieres.');
  }
};
async function display(u){user=u;person=null;competitionSetup=null;$('profilePersonIdentity').hidden=true;$('profilePersonId').value='';$('login').hidden=!!u;$('workspace').hidden=true;setStatus('');if(!u)return;try{await loadProfileSetup();await loadProfile();$('workspace').hidden=false;showTab('identity');}catch(err){setStatus('Kunne ikke indlæse profilen: '+err.message);}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display(data.user);}catch(err){setStatus('Login mislykkedes: '+err.message);}finally{button.disabled=false;}});
$('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)showTab(b.dataset.tab);});
async function start(){if(SUPABASE_URL.includes('DIT_TESTPROJEKT')||SUPABASE_ANON_KEY.includes('DIN_PUBLISHABLE')){setStatus('Udfyld config.js med testprojektets URL og publishable key.');return;}const {data:{user:u}}=await sb.auth.getUser();await display(u);}
start().catch(err=>setStatus('Startfejl: '+err.message));
