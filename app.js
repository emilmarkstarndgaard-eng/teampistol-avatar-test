import { loadProfileClubs } from './club-profile.js';
import {sb, db, elem} from './shared.js';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const setStatus=s=>$('status').textContent=s;
const uuidRx=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let user,person,photoUrl;
let competitionSetup = null;
function showTab(id){if(competitionSetup?.required)id='identity';document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!==id);document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===id)));setStatus('');if(id==='access' && !accessLoaded)void loadAccess();}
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
    const section = elem('details',null,'discipline-group');
    const title = Number.isFinite(distance) ? distance + ' m' : 'Øvrige discipliner';
    const summary = elem('summary',title);
    const count = elem('span',null,'discipline-group-count');
    summary.append(count);
    const choices = elem('div',null,'discipline-options');
    const entries = groups.get(distance);
    choices.append(...entries.map(item => item.label));
    section.append(summary,choices);
    root.append(section);
    sections.push({section,entries,count});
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
    for (const {entries,count} of sections) {
      const chosen = entries.filter(item=>item.check.checked).length;
      count.textContent = chosen ? chosen + ' valgt' : '';
    }
  }

  let openBeforeSearch = null;
  search.oninput = () => {
    const query = search.value.toLocaleLowerCase('da').trim();
    const terms = query ? query.split(/\s+/) : [];
    if (query && !openBeforeSearch) {
      openBeforeSearch = new Set(sections.filter(row=>row.section.open).map(row=>row.section));
    }
    let matches = 0;
    for (const {section,entries} of sections) {
      let visible = 0;
      for (const item of entries) {
        const match = terms.every(term => item.searchText.includes(term));
        item.label.hidden = !match;
        if (match) visible++;
      }
      section.hidden = !visible;
      if (query) section.open = Boolean(visible);
      else if (openBeforeSearch) section.open = openBeforeSearch.has(section);
      matches += visible;
    }
    if (!query) openBeforeSearch = null;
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
 await loadProfileClubs(p.id, setStatus);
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
wireForm('sharingForm',async()=>{const {error}=await db.from('contact_sharing').upsert({person_id:person.id,share_email:$('shareEmail').checked,share_phone:$('sharePhone').checked,share_clubs:$('shareClubs').checked},{onConflict:'person_id'});if(error)throw error;});
const accessLabels = {group_coach:'Træner', guest_coach:'Gæstetræner'};
let accessLoaded = false;
let accessRequest = 0;

function renderAccess(rows) {
  const groups = new Map();
  for (const row of rows) {
    const group = row.group_name || 'Gruppe uden navn';
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group).push(row);
  }
  const sections = [];
  for (const [group,people] of groups) {
    const section = elem('section',null,'access-group');
    const list = elem('ul');
    section.append(elem('h3',group),list);
    for (const person of people) {
      const row = elem('li',null,'access-person');
      const heading = elem('div',null,'access-person-heading');
      heading.append(elem('strong',person.viewer_name),elem('span',accessLabels[person.access_kind] || 'Ukendt rolle'));
      const permissions = [
        ['Resultater',person.can_see_results],['Kontaktoplysninger',person.can_see_contact],['Atletaftale',person.can_see_agreement]
      ].filter(([,allowed])=>allowed);
      const items = elem('ul',null,'access-permissions');
      items.setAttribute('aria-label','Adgang til');
      items.append(...permissions.map(([label])=>elem('li',label)));
      row.append(heading,permissions.length ? items : elem('p','Ingen adgang til resultater, kontaktoplysninger eller atletaftale.'));
      list.append(row);
    }
    sections.push(section);
  }
  $('accessGroups').replaceChildren(...sections);
}

function renderGuestChoices(choices) {
  const root = $('guestConsentChoices');
  root.replaceChildren();
  if (!choices.length) root.append(elem('p','Du har ingen tilknyttede gæstetrænere.'));
  for (const guest of choices) {
    const row = elem('div',null,'item');
    row.append(elem('strong',guest.guest_name + ' · ' + guest.group_name));
    const action = guest.approved ? 'Fjern adgang' : 'Godkend adgang til resultater';
    const button = elem('button',action);
    button.type = 'button';
    button.setAttribute('aria-label',action + ' for ' + guest.guest_name + ' i ' + guest.group_name);
    button.addEventListener('click',async () => {
      button.disabled = true;
      const {error} = await db.rpc('set_my_guest_result_consent',{
        p_group_id:guest.group_id,p_guest_id:guest.guest_id,p_allow:!guest.approved
      });
      if (error) {
        $('accessStatus').textContent = 'Adgangen kunne ikke ændres. ' + error.message;
        button.disabled = false;
        return;
      }
      await loadAccess();
    });
    row.append(document.createElement('br'),button);
    root.append(row);
  }
}

async function loadAccess() {
  const request = ++accessRequest;
  const button = $('refreshAccess');
  const status = $('accessStatus');
  button.disabled = true;
  status.textContent = 'Henter adgangsoversigten …';
  try {
    const [{data,error}, choices] = await Promise.all([
      db.rpc('my_access_overview'),
      db.rpc('my_guest_result_choices')
    ]);
    if (request !== accessRequest) return;
    if (error) throw error;
    if (choices.error) throw choices.error;
    const guests = choices.data || [];
    const rows = data || [];
    renderAccess(rows);
    renderGuestChoices(guests);
    accessLoaded = true;
    status.textContent = rows.length ? '' : 'Der er ingen registrerede træneradgange via dine grupper.';
  } catch (error) {
    if (request === accessRequest) status.textContent = 'Adgangsoversigten kunne ikke hentes. Prøv at opdatere.';
  } finally {
    if (request === accessRequest) button.disabled = false;
  }
}
$('refreshAccess').addEventListener('click',loadAccess);
$('uploadAvatar').addEventListener('click',async()=>{const f=$('avatarFile').files?.[0];if(!f||f.type!=='image/jpeg'||f.size<1||f.size>2097152){setStatus('Vælg JPEG på højst 2 MB.');return;}const h=new Uint8Array(await f.slice(0,3).arrayBuffer());if(h[0]!==255||h[1]!==216||h[2]!==255){setStatus('Filen har ikke et JPEG-header.');return;}try{const {error}=await sb.storage.from('tp-avatars-dev').upload(`${user.id}/avatar.jpg`,f,{upsert:true,contentType:'image/jpeg',cacheControl:'0'});if(error)throw error;setStatus('Billedet er uploadet.');}catch(err){setStatus('Upload fejlede: '+err.message);}});
$('viewAvatar').addEventListener('click',async()=>{try{const {data,error}=await sb.storage.from('tp-avatars-dev').download(`${user.id}/avatar.jpg`);if(error)throw error;if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=URL.createObjectURL(data);$('avatar').src=photoUrl;$('avatar').hidden=false;setStatus('Billedet er hentet.');}catch(err){setStatus('Kunne ikke hente billede: '+err.message);}});
$('copyProfilePersonId').onclick = async () => {
  const field = $('profilePersonId');
  if (!field.value) return;
  try {
    await navigator.clipboard.writeText(field.value);
    setStatus('Performio-id er kopieret.');
  } catch {
    field.focus();
    field.select();
    setStatus('Performio-id er markeret og kan kopieres.');
  }
};
async function display(u){user=u;person=null;competitionSetup=null;accessLoaded=false;++accessRequest;$('accessGroups').replaceChildren();$('guestConsentChoices').replaceChildren();$('accessStatus').textContent='';$('refreshAccess').disabled=false;$('profilePersonIdentity').hidden=true;$('profilePersonIdentity').open=false;$('profilePersonId').value='';$('login').hidden=!!u;$('workspace').hidden=true;setStatus('');if(!u)return;try{await loadProfileSetup();await loadProfile();$('workspace').hidden=false;showTab(location.hash === '#sport' ? 'sport' : 'identity');}catch(err){setStatus('Kunne ikke indlæse profilen: '+err.message);}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display(data.user);}catch(err){setStatus('Login mislykkedes: '+err.message);}finally{button.disabled=false;}});
$('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)showTab(b.dataset.tab);});
async function start(){if(SUPABASE_URL.includes('DIT_TESTPROJEKT')||SUPABASE_ANON_KEY.includes('DIN_PUBLISHABLE')){setStatus('Udfyld config.js med testprojektets URL og publishable key.');return;}const {data:{user:u}}=await sb.auth.getUser();await display(u);}
start().catch(err=>setStatus('Startfejl: '+err.message));
