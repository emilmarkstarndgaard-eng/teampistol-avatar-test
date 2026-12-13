import { setupGroupRetention } from './group-retention.js';
import { setupGroupPrivacy } from './group-privacy.js';
import { setupNationalAdmin } from './national-admin.js';
import { setupGroupDisciplines } from './group-disciplines.js';
import { sb, db, person as currentPerson } from './shared.js';

const $ = (id) => document.getElementById(id);
let capabilities = null;
let overview = null;
let organizations = [];
let groups = [];

function notice(message, error = false) {
  const node = $('notice');
  node.textContent = message;
  node.classList.toggle('error', error);
  node.hidden = false;
}
function emptyRow(body, message, span = 4) {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = span; td.className = 'empty'; td.textContent = message;
  tr.append(td); body.append(tr);
}
function showPanels(c) {
  $('organizationsPanel').hidden = !c.can_manage_organizations;
  $('groupsPanel').hidden = !(c.can_manage_groups || c.can_manage_organizations);
  if ($('coachesPanel')) $('coachesPanel').hidden = !c.can_manage_coaches;
  if ($('guestCoachesPanel')) $('guestCoachesPanel').hidden = !c.can_manage_guest_coaches;
  if ($('athletesPanel')) $('athletesPanel').hidden = !c.can_create_athletes;
  if ($('invitePanel')) $('invitePanel').hidden = !c.can_invite_users;
}
async function loadPeople() {
  const { data: sessionData, error: sessionError } = await sb.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error('Du er ikke logget ind.');
  const { data, error } = await sb.functions.invoke('tp-admin-overview', { body: { mode: 'overview' } });
  if (error) throw error;
  if (!data?.ok) throw new Error(data?.error || 'Personlisten kunne ikke indlæses.');
  overview = data;
  installExistingPersonForm();
  for (const id of ['organizationPersonId', 'groupAdminPersonId']) {
    const select = $(id);
    if (!select) continue;
    select.replaceChildren(new Option('Vælg person', ''));
    for (const person of data.people || []) {
      if (person.status === 'active') select.add(new Option(person.fullName, person.id));
    }
  }
}
async function loadOrganizations() {
  const { data, error } = await db.rpc('admin_organizations');
  if (error) throw error;
  organizations = data || [];
  for (const id of ['organizationSelect', 'groupOrganizationSelect']) {
    const select = $(id);
    if (!select) continue;
    const prior = select.value;
    select.replaceChildren(new Option('Vælg organisation', ''));
    for (const org of organizations) select.add(new Option(org.organization_name, org.organization_id));
    if ([...select.options].some(o => o.value === prior)) select.value = prior;
    if (!select.value && organizations.length) select.value = organizations[0].organization_id;
  }
  if (capabilities?.can_manage_organizations && $('organizationSelect') && $('organizationSelect').value) await loadMembers();
  if ($('groupOrganizationSelect') && $('groupOrganizationSelect').value) await loadGroups();
}
async function loadMembers() {
  if (!$('organizationMembersRows')) return;
  const orgId = $('organizationSelect').value;
  const body = $('organizationMembersRows'); body.replaceChildren();
  if (!orgId) { emptyRow(body, 'Vælg en organisation.', 5); return; }
  const org = organizations.find(x => x.organization_id === orgId);
  $('organizationMeta').textContent = org ? `${org.organization_type} · ${org.is_active ? 'Aktiv' : 'Inaktiv'}` : '';
  const { data, error } = await db.rpc('admin_organization_members', { p_organization_id: orgId });
  if (error) throw error;
  const admins = (data || []).filter(m => m.is_organization_admin);
  if (!admins.length) emptyRow(body, 'Der er endnu ingen organisationsadministratorer.', 5);
  for (const m of admins) {
    const tr = document.createElement('tr');
    for (const value of [m.full_name, m.person_status, m.membership_status, 'Organisationsadministrator']) {
      const td = document.createElement('td'); td.textContent = value || '—'; tr.append(td);
    }
    const action = document.createElement('td');
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'button danger'; button.textContent = 'Fjern administratorrolle';
    button.addEventListener('click', () => removeOrgAdmin(m.person_id, button));
    action.append(button); tr.append(action); body.append(tr);
  }
}
async function removeOrgAdmin(personId, button) {
  if (!confirm('Fjern personens organisationsadministratorrolle? Medlemskabet bevares.')) return;
  button.disabled = true;
  try {
    const { error } = await db.rpc('admin_set_organization_role', {
      p_organization_id: $('organizationSelect').value, p_person_id: personId,
      p_role: 'organization_admin', p_allow: false
    });
    if (error) throw error;
    notice('Organisationsadministratorrollen er fjernet.'); await loadMembers();
  } catch (e) { notice(e.message || 'Rollen kunne ikke fjernes.', true); }
  finally { button.disabled = false; }
}
async function loadGroups() {
  const orgId = $('groupOrganizationSelect').value;
  const body = $('groupRows'); body.replaceChildren();
  const groupSelect = $('groupAdminGroupId');
  groupSelect.replaceChildren(new Option('Vælg gruppe', ''));
  if (!orgId) { groups = []; emptyRow(body, 'Vælg en organisation.'); return; }
  const { data, error } = await db.rpc('admin_organization_groups', { p_organization_id: orgId });
  if (error) throw error;
  groups = data || [];
  const directory = await db.rpc('admin_org_group_directory',{p_organization_id:orgId});
  if(directory.error)throw directory.error;
  const entries=directory.data||[];
  if(!capabilities.can_manage_organizations){
    const select=$('groupAdminPersonId');
    select.replaceChildren(new Option('Vælg person',''));
    for(const p of entries.filter(x=>!x.is_group_admin))select.add(new Option(p.full_name,p.person_id));
  }
  if (!groups.length) emptyRow(body, 'Der er endnu ingen grupper i denne organisation.');
  for (const group of groups) {
    groupSelect.add(new Option(group.group_name, group.group_id));
    const tr = document.createElement('tr');
    const name = document.createElement('td'); name.textContent = group.group_name; tr.append(name);
    const status = document.createElement('td'); status.textContent = group.is_active ? 'Aktiv' : 'Inaktiv'; tr.append(status);
    const admins = document.createElement('td');
    admins.textContent = (group.group_admin_names || []).join(', ') || 'Ingen'; tr.append(admins);
    const action = document.createElement('td');
    if (group.is_active) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'button secondary'; btn.textContent = 'Administrér administratorer';
      btn.addEventListener('click', () => { groupSelect.value = group.group_id; $('groupAdminPersonId').focus(); });
      action.append(btn);
      const candidates = entries.filter(p=>p.is_group_admin&&p.group_id===group.group_id).map(p=>({id:p.person_id,fullName:p.full_name}));
      for (const person of candidates) {
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'button danger';
        remove.textContent = 'Fjern rolle: ' + person.fullName;
        remove.addEventListener('click', async () => {
          remove.disabled = true;
          try {
            const ownRole = (await currentPerson()).id === person.id;
            const prompt = ownRole
              ? 'Fjern din egen gruppeadministratorrolle? Du mister adgangen til at administrere gruppen med denne rolle.'
              : 'Fjern gruppeadministratorrollen for ' + person.fullName + '? Øvrige roller og medlemskab bevares.';
            if (!confirm(prompt)) return;
            const { error } = await db.rpc('admin_set_group_admin', { p_group_id: group.group_id, p_person_id: person.id, p_allow: false });
            if (error) throw error;
            if (ownRole) { location.reload(); return; }
            if(capabilities.can_manage_organizations) await loadPeople(); await loadGroups();
            notice('Gruppeadministratorrollen er fjernet.');
          } catch (e) { notice(e.message || 'Rollen kunne ikke fjernes.', true); }
          finally { remove.disabled = false; }
        });
        action.append(remove);
      }
    }
    tr.append(action); body.append(tr);
  }
}
$('createOrganizationForm')?.addEventListener('submit', async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  try {
    const { data, error } = await db.rpc('admin_create_organization', {
      p_name: $('newOrganizationName').value.trim(),
      p_organization_type: $('newOrganizationType').value
    });
    if (error) throw error;
    $('createOrganizationForm').reset(); notice('Organisationen er oprettet.');
    await loadOrganizations();
    if (data) { $('organizationSelect').value = data; $('groupOrganizationSelect').value = data; await loadMembers(); await loadGroups(); }
  } catch (e) { notice(e.message || 'Organisationen kunne ikke oprettes.', true); }
  finally { button.disabled = false; }
});
$('addOrganizationAdminForm')?.addEventListener('submit', async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  const orgId = $('organizationSelect').value; const personId = $('organizationPersonId').value;
  try {
    if (!orgId || !personId) throw new Error('Vælg både organisation og person.');
    let result = await db.rpc('admin_set_organization_membership', { p_organization_id: orgId, p_person_id: personId, p_status: 'active' });
    if (result.error) throw result.error;
    result = await db.rpc('admin_set_organization_role', { p_organization_id: orgId, p_person_id: personId, p_role: 'organization_admin', p_allow: true });
    if (result.error) throw result.error;
    $('addOrganizationAdminForm').reset(); notice('Personen er nu organisationsadministrator.'); await loadMembers();
  } catch (e) { notice(e.message || 'Organisationsadministratoren kunne ikke tilføjes.', true); }
  finally { button.disabled = false; }
});
$('organizationSelect')?.addEventListener('change', () => loadMembers().catch(e => notice(e.message, true)));
$('groupOrganizationSelect')?.addEventListener('change', () => loadGroups().catch(e => notice(e.message, true)));
$('refreshOrganizationsButton')?.addEventListener('click', () => loadOrganizations().then(() => notice('Organisationerne er opdateret.')).catch(e => notice(e.message, true)));
$('refreshGroupsButton')?.addEventListener('click', () => loadGroups().then(() => notice('Grupperne er opdateret.')).catch(e => notice(e.message, true)));
$('createGroupForm')?.addEventListener('submit', async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  try {
    const orgId = $('groupOrganizationSelect').value;
    if (!orgId) throw new Error('Vælg en organisation først.');
    const { error } = await db.rpc('admin_create_group', { p_organization_id: orgId, p_name: $('newGroupName').value.trim() });
    if (error) throw error;
    $('createGroupForm').reset(); notice('Gruppen er oprettet.'); await loadGroups();
  } catch (e) { notice(e.message || 'Gruppen kunne ikke oprettes.', true); }
  finally { button.disabled = false; }
});
$('addGroupAdminForm')?.addEventListener('submit', async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  try {
    const groupId = $('groupAdminGroupId').value;
    const personId = $('groupAdminPersonId').value;
    if (!groupId || !personId) throw new Error('Vælg både gruppe og person.');
    const { error } = await db.rpc('admin_set_group_admin', { p_group_id: groupId, p_person_id: personId, p_allow: true });
    if (error) throw error;
    $('addGroupAdminForm').reset(); notice('Gruppeadministratoren er tilføjet.'); if(capabilities.can_manage_organizations) await loadPeople(); await loadGroups();
  } catch (e) { notice(e.message || 'Gruppeadministratoren kunne ikke tilføjes.', true); }
  finally { button.disabled = false; }
});

let roster = [];
let qualificationGroupIds = new Set();
const membershipLabels = {active:'Aktiv',paused:'På pause',left:'Udmeldt'};
const roleLabels = {group_admin:'Gruppeadministrator',coach:'Træner',guest_coach:'Gæstetræner',athlete:'Skytte'};
async function loadRoster(){
 const {data,error}=await db.rpc('admin_group_roster'); if(error) throw error;
 roster=data||[]; $('groupRosterPanel').hidden=!roster.length;
 const select=$('rosterGroup'), prior=select.value;
 select.replaceChildren(); for(const [id,name] of new Map(roster.map(r=>[r.group_id,r.group_name]))) select.add(new Option(name,id));
 if([...select.options].some(o=>o.value===prior))select.value=prior;
 renderRoster();
 if(roster.length)installInviteForm();
 if(roster.length&&!capabilities?.can_manage_organizations)await loadScopedCandidates();
}
async function confirmNewPerson(groupId,fullName){
 const {data,error}=await db.rpc('admin_group_person_name_matches',{p_group_id:groupId,p_full_name:fullName});if(error)throw error;
 if(!data?.length)return true;
 return confirm('Der findes allerede '+data.length+' person(er) med samme navn i dit adgangsområde. Brug en eksisterende profil, hvis det er samme person. Fortsæt kun, hvis det er en anden person.');
}
function rosterForm(form, title, fields, buttons) {
 const section = document.createElement('details');
 section.className = 'subpanel roster-form';
 const heading = document.createElement('summary');
 heading.textContent = title;
 const actions = document.createElement('div');
 actions.className = 'form-actions';
 actions.append(...buttons);
 form.className = 'form-grid compact';
 for (const [label, field] of fields) {
   const wrapper = document.createElement('label');
   wrapper.append(document.createTextNode(label), field);
   form.append(wrapper);
 }
 form.append(actions);
 section.append(heading, form);
 $('groupRosterPanel').querySelector('.menu-content').append(section);
}

function installInviteForm(){
 if($('groupInviteForm'))return;
 const form=document.createElement('form');form.id='groupInviteForm';
 const name=document.createElement('input');name.required=true;name.placeholder='Fulde navn';name.setAttribute('aria-label','Fulde navn');name.minLength=2;name.maxLength=160;
 const email=document.createElement('input');email.type='email';email.required=true;email.placeholder='E-mail';email.setAttribute('aria-label','E-mail');
 const role=document.createElement('select');role.setAttribute('aria-label','Rolle');for(const [v,l] of Object.entries(roleLabels))role.add(new Option(l,v));role.value='athlete';
 const button=document.createElement('button');button.type='submit';button.className='primary';button.textContent='Send invitation';
 const create=document.createElement('button');create.type='button';create.className='button secondary';create.textContent='Opret uden brugerkonto';
 rosterForm(form, 'Opret eller invitér en ny person', [['Fulde navn',name],['E-mail til invitation',email],['Rolle',role]], [button,create]);
 create.onclick=async()=>{const groupId=$('rosterGroup').value;if(!groupId||!name.reportValidity())return;if(!confirm('Opret '+name.value+' uden login? Kontrollér først, at personen ikke allerede findes.'))return;create.disabled=true;button.disabled=true;try{if(!await confirmNewPerson(groupId,name.value.trim()))return;const {error}=await db.rpc('admin_create_group_person',{p_group_id:groupId,p_full_name:name.value.trim(),p_role:role.value});if(error)throw error;form.reset();role.value='athlete';notice('Personen er oprettet uden brugerkonto.');await loadRoster();}catch(e){notice(e.message,true);}finally{create.disabled=false;button.disabled=false;}};

 form.onsubmit=async e=>{e.preventDefault();const groupId=$('rosterGroup').value;if(!groupId)return;if(!confirm('Send invitation til '+email.value+'?'))return;button.disabled=true;create.disabled=true;try{if(!await confirmNewPerson(groupId,name.value.trim()))return;const {data,error}=await sb.functions.invoke('tp-admin-invite',{body:{fullName:name.value.trim(),email:email.value.trim(),groupId,groupRole:role.value}});if(error)throw error;if(!data?.ok)throw Error(data?.error||'Invitation mislykkedes');form.reset();role.value='athlete';notice('Invitation sendt.');await loadRoster();}catch(e){notice(e.message,true);}finally{button.disabled=false;create.disabled=false;}};
}
function installExistingPersonForm(){
 if(!capabilities?.can_manage_organizations)return;
 $('existingPersonForm')?.closest('details').remove();
 const form=document.createElement('form');form.id='existingPersonForm';
 const person=document.createElement('select');person.required=true;person.setAttribute('aria-label','Eksisterende person');person.add(new Option('Vælg person',''));
 for(const p of overview?.people||[])if(p.status==='active')person.add(new Option(p.fullName,p.id));
 const role=document.createElement('select');for(const [v,l] of Object.entries(roleLabels))role.add(new Option(l,v));
 role.value='athlete';const b=document.createElement('button');b.type='submit';b.textContent='Tilføj til gruppen';b.className='primary';
 const email=document.createElement('input');email.type='email';email.placeholder='E-mail til eksisterende person';email.setAttribute('aria-label','E-mail til eksisterende person');
 const invite=document.createElement('button');invite.type='button';invite.className='button secondary';invite.textContent='Send invitation';
 rosterForm(form, 'Tilføj en eksisterende person', [['Person',person],['Rolle',role],['E-mail til invitation',email]], [b,invite]);
 invite.onclick=async()=>{const groupId=$('rosterGroup').value;const p=(overview?.people||[]).find(x=>x.id===person.value);if(!groupId||!p||!email.value.trim()||!email.reportValidity())return;if(!confirm('Send invitation til '+p.fullName+' på '+email.value+'? Kontrollér identiteten først.'))return;invite.disabled=true;b.disabled=true;try{const {data,error}=await sb.functions.invoke('tp-admin-invite',{body:{existingPersonId:p.id,fullName:p.fullName,email:email.value.trim(),groupId,groupRole:role.value}});if(error)throw error;if(!data?.ok)throw Error(data?.error||'Invitation mislykkedes');email.value='';notice('Invitation sendt til eksisterende person.');await loadRoster();await loadPeople();}catch(e){notice(e.message,true);}finally{invite.disabled=false;b.disabled=false;}};

 form.onsubmit=async e=>{e.preventDefault();const groupId=$('rosterGroup').value;if(!groupId||!person.value)return;if(!confirm('Tilføj personen til den valgte gruppe?'))return;b.disabled=true;try{const {error}=await db.rpc('admin_attach_group_person',{p_group_id:groupId,p_person_id:person.value,p_role:role.value});if(error)throw error;await loadRoster();notice('Personen er tilføjet.');}catch(e){notice(e.message,true);}finally{b.disabled=false;}};
}
function updateGroupQualificationLink() {
 const groupId = $('rosterGroup').value;
 const link = $('groupQualificationLink');
 link.hidden = !qualificationGroupIds.has(groupId);
 if (!link.hidden) link.href = 'coach.html?qualificationGroup=' + encodeURIComponent(groupId) + '#qualificationPanel';
}

async function loadGroupQualificationAccess() {
 const {data,error} = await db.rpc('qualification_coach_groups');
 if (error) throw error;
 qualificationGroupIds = new Set((data || []).map(group => group.group_id));
 updateGroupQualificationLink();
}

function renderRoster(){
 updateGroupQualificationLink();
 const body=$('rosterRows'); body.replaceChildren();
 const rows=roster.filter(r=>r.group_id===$('rosterGroup').value && r.person_id);
 if(!rows.length)emptyRow(body,'Ingen medlemmer.');
 for(const r of rows){
 const tr=document.createElement('tr');
 const name = document.createElement('th');
 name.scope = 'row';
 name.textContent = r.full_name;
 const statusCell = document.createElement('td');
 const badge = document.createElement('span');
 badge.className = 'pill' + (r.membership_status === 'active' ? '' : ' off');
 badge.textContent = membershipLabels[r.membership_status] || r.membership_status;
 statusCell.append(badge);
 const roles = document.createElement('td');
 for (const role of r.roles || []) {
   const chip = document.createElement('span');
   chip.className = 'role-chip';
   chip.textContent = roleLabels[role] || role;
   roles.append(chip);
 }
 if (!roles.childElementCount) roles.textContent = 'Ingen roller';
 tr.append(name, statusCell, roles);
 const td = document.createElement('td');
 const edit = document.createElement('button');
 edit.type = 'button';
 edit.className = 'secondary roster-edit';
 edit.textContent = 'Redigér';
 edit.dataset.personId = r.person_id;
 edit.setAttribute('aria-label', 'Redigér ' + r.full_name);
 edit.disabled = r.person_status !== 'active';
 edit.onclick = () => openRosterEditor(r);
 td.append(edit);
 tr.append(td);
 body.append(tr);
 }
}
function openRosterEditor(r) {
 const dialog = $('rosterEditor');
 const actions = $('rosterEditorRoles');
 const statusField = $('rosterEditorStatus');
 $('rosterEditorName').textContent = r.full_name;
 actions.replaceChildren();
 statusField.replaceChildren();
 const groupId = r.group_id;
 const refresh = async message => {
   dialog.close();
   await loadRoster();
   notice(message);
   if ($('rosterGroup').value === groupId) {
     [...$('rosterRows').querySelectorAll('.roster-edit')]
       .find(button => button.dataset.personId === r.person_id)?.focus();
   }
 };
 for(const [role,label] of Object.entries(roleLabels)){
 const has=(r.roles||[]).includes(role), b=document.createElement('button');b.type='button';b.className='button '+(has?'danger':'secondary');b.textContent=(has?'Fjern ':'Tilføj ')+label;
 b.disabled=r.person_status!=='active'||(!has&&r.membership_status!=='active');
 b.onclick = async () => {
   b.disabled = true;
   try {
     const ownRole = (has || role === 'group_admin' || role === 'coach') && (await currentPerson()).id === r.person_id;
     const prompt = ownRole && has && role === 'group_admin'
       ? 'Fjern din egen gruppeadministratorrolle? Du mister adgangen til at administrere gruppen med denne rolle.'
       : b.textContent + ' for ' + r.full_name + '?';
     if (!confirm(prompt)) return;
     const { error } = await db.rpc('admin_set_group_role', {
       p_group_id:r.group_id, p_person_id:r.person_id, p_role:role, p_allow:!has
     });
     if (error) throw error;
     if (ownRole) { location.reload(); return; }
     await refresh('Rollen er opdateret.');
   } catch (error) {
     notice(error.message, true);
   } finally {
     b.disabled = false;
   }
 };
 actions.append(b);
 }
 const status=statusField;
 for(const [value,label] of [['active','Aktiv'],['paused','På pause'],['left','Udmeldt']])status.add(new Option(label,value));
 status.value=r.membership_status;status.disabled=r.person_status!=='active';
 status.onchange=async()=>{const next=status.value;if(!confirm('Ændr medlemsstatus for '+r.full_name+'?')){status.value=r.membership_status;return;}status.disabled=true;try{const {error}=await db.rpc('admin_set_group_membership',{p_group_id:r.group_id,p_person_id:r.person_id,p_status:next});if(error)throw error;await refresh('Medlemsstatus er opdateret.');}catch(e){status.value=r.membership_status;notice(e.message,true);}finally{status.disabled=false;}};
 dialog.showModal();
}
async function loadScopedCandidates(){
 const groupId=$('rosterGroup').value;
 let form=$('scopedExistingForm');
 if(!form){form=document.createElement('form');form.id='scopedExistingForm';const p=document.createElement('select');p.id='scopedPerson';p.required=true;p.setAttribute('aria-label','Person');const role=document.createElement('select');role.id='scopedRole';role.setAttribute('aria-label','Rolle');for(const [v,l] of Object.entries(roleLabels))role.add(new Option(l,v));role.value='athlete';const b=document.createElement('button');b.type='submit';b.textContent='Tilføj til gruppen';b.className='primary';rosterForm(form,'Tilføj et organisationsmedlem',[['Person',p],['Rolle',role]],[b]);
 form.onsubmit=async e=>{e.preventDefault();if(!p.value||!confirm('Tilføj valgt person til gruppen?'))return;b.disabled=true;try{const {error}=await db.rpc('admin_attach_group_person',{p_group_id:$('rosterGroup').value,p_person_id:p.value,p_role:role.value});if(error)throw error;await loadRoster();notice('Medlem tilføjet.');}catch(e){notice(e.message,true);}finally{b.disabled=false;}};}
 const p=$('scopedPerson');p.replaceChildren(new Option('Vælg person',''));const {data,error}=await db.rpc('admin_group_person_candidates',{p_group_id:groupId});if(error)throw error;if(groupId!==$('rosterGroup').value)return;for(const x of data||[])p.add(new Option(x.full_name,x.person_id));
}
$('rosterGroup').addEventListener('change',()=>{renderRoster();if(!capabilities?.can_manage_organizations)loadScopedCandidates().catch(e=>notice(e.message,true));});
async function inviteAthlete(body) {
  const { data, error } = await sb.functions.invoke('tp-admin-invite', { body });
  if (error) {
    const details = await error.context?.json?.().catch(() => null);
    throw new Error(details?.error || error.message);
  }
  if (!data?.ok) throw new Error(data?.error || 'Invitationen kunne ikke sendes.');
}

async function loadCoachAthletes() {
  const { data, error } = await db.rpc('coach_athlete_groups');
  if (error) throw error;
  const adminGroups = new Set(roster.map(row => row.group_id));
  const coachGroups = (data || []).filter(group => !adminGroups.has(group.group_id));
  const panel = $('coachAthletesPanel');
  panel.hidden = !coachGroups.length;
  if (!coachGroups.length) return;

  if (!roster.length && !capabilities.can_manage_groups) {
    document.title = 'Skytteadministration · Team Pistol';
    document.querySelector('.intro h1').textContent = 'Skytteadministration';
    document.querySelector('.intro .intro-description').textContent = 'Opret, invitér og tilføj skytter til dine grupper.';
  }

  const group = $('coachAthleteGroup');
  const previous = group.value;
  group.replaceChildren(...coachGroups.map(row => new Option(row.group_name, row.group_id)));
  if (coachGroups.some(row => row.group_id === previous)) group.value = previous;

  const createForm = $('coachNewAthlete');
  const fullName = createForm.elements.namedItem('fullName');
  const email = createForm.elements.namedItem('email');
  const attachForm = $('coachAttachAthlete');
  const person = attachForm.elements.namedItem('personId');
  const attachButton = attachForm.querySelector('button');
  const status = $('coachAthleteCandidatesStatus');
  let directory = [];
  let directoryRequest = 0;
  let busy = false;

  async function loadCandidates() {
    const groupId = group.value;
    const request = ++directoryRequest;
    directory = [];
    person.replaceChildren(new Option('Vælg skytte', ''));
    attachButton.disabled = true;
    status.textContent = 'Henter skytter …';
    const { data, error } = await db.rpc('coach_athlete_directory', { p_group_id: groupId });
    if (request !== directoryRequest) return;
    if (error) {
      status.textContent = 'Skytterne kunne ikke hentes.';
      throw error;
    }
    directory = data || [];
    const candidates = directory.filter(row => row.can_attach);
    for (const row of candidates) person.add(new Option(row.full_name, row.person_id));
    status.textContent = candidates.length ? '' : 'Der er ingen skytter, som kan tilføjes til gruppen.';
    attachButton.disabled = !candidates.length || busy;
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    const buttons = [...panel.querySelectorAll('button')];
    const fields = [group, fullName, email, person];
    for (const control of [...buttons, ...fields]) control.disabled = true;
    try {
      await action();
    } catch (error) {
      notice(error.message, true);
    } finally {
      busy = false;
      for (const control of [...buttons, ...fields]) control.disabled = false;
      attachButton.disabled = person.options.length < 2;
    }
  }

  function saveNew(invite) {
    const name = fullName.value.trim();
    const groupId = group.value;
    const recipient = email.value.trim();
    if (name.length < 2) {
      notice('Skriv skyttens fulde navn.', true);
      return;
    }
    return run(async () => {
      // Refresh the directory before checking for another profile with the same name.
      await loadCandidates();
      const normalize = value => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('da');
      if (directory.some(row => normalize(row.full_name) === normalize(name)) &&
          !confirm('En skytte har allerede samme navn. Fortsæt kun, hvis det er en anden person.')) return;
      if (invite) {
        if (!confirm('Send invitation til ' + recipient + '?')) return;
        await inviteAthlete({ email: recipient, fullName: name, groupId, groupRole: 'athlete' });
      } else {
        const { error } = await db.rpc('admin_create_group_person', {
          p_group_id: groupId, p_full_name: name, p_role: 'athlete'
        });
        if (error) throw error;
      }
      createForm.reset();
      notice(invite ? 'Invitation sendt.' : 'Skytten er oprettet uden brugerkonto.');
    });
  }

  group.onchange = () => loadCandidates().catch(error => notice(error.message, true));
  $('coachCreateAthlete').onclick = () => saveNew(false);
  createForm.onsubmit = event => {
    event.preventDefault();
    saveNew(true);
  };
  attachForm.onsubmit = event => {
    event.preventDefault();
    const groupId = group.value;
    const personId = person.value;
    const selected = directory.find(row => row.person_id === personId && row.can_attach);
    if (!selected || !confirm('Tilføj ' + selected.full_name + ' til den valgte gruppe?')) return;
    run(async () => {
      const { error } = await db.rpc('coach_attach_athlete', {
        p_group_id: groupId, p_person_id: personId
      });
      if (error) throw error;
      notice('Skytten er tilføjet til gruppen.');
      await loadCandidates();
    });
  };
  await loadCandidates();
}

async function athleteLinkRpc(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}

async function setupAthleteLink() {
  const targets = await athleteLinkRpc('admin_athlete_link_targets');
  if (!targets?.length) return;
  const targetSelect = $('athleteLinkTarget');
  const field = $('athleteLinkPersonId');
  const form = $('athleteLinkForm');
  const submit = form.querySelector('button');
  const approvalRows = $('athleteLinkApprovalRows');
  const organizationTargets = targets.filter(target => target.target_type === 'organization');
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

  targetSelect.replaceChildren(...targets.map((target, index) => {
    const label = target.target_type === 'organization' ? 'Organisation' : 'Gruppe';
    return new Option(label + ' · ' + target.target_name, String(index));
  }));
  $('athleteLinkPanel').hidden = false;
  $('athleteLinkApprovals').hidden = !organizationTargets.length;

  async function loadApprovals() {
    if (!organizationTargets.length) return;
    const sections = await Promise.all(organizationTargets.map(async target => ({
      target,
      requests: await athleteLinkRpc('admin_athlete_link_requests', {
        p_organization_id: target.target_id
      })
    })));
    approvalRows.replaceChildren();
    for (const { target, requests } of sections) {
      for (const request of requests) {
        const row = document.createElement('p');
        row.append(document.createTextNode(
          request.full_name + ' · ' + target.target_name + ' / ' + request.group_name + ' '
        ));
        const buttons = [];
        for (const approve of [true, false]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = approve ? 'primary' : 'secondary';
          button.textContent = approve ? 'Godkend' : 'Afvis';
          button.onclick = async () => {
            if (!confirm(button.textContent + ' anmodningen for ' + request.full_name + '?')) return;
            for (const control of buttons) control.disabled = true;
            try {
              await athleteLinkRpc('admin_decide_athlete_link', {
                p_request_id: request.request_id, p_approve: approve
              });
              notice(approve ? 'Tilknytningen er godkendt.' : 'Anmodningen er afvist.');
              await loadApprovals();
              if (approve) await loadRoster();
            } catch (error) {
              notice(error.message, true);
            } finally {
              for (const control of buttons) control.disabled = false;
            }
          };
          buttons.push(button);
          row.append(button, document.createTextNode(' '));
        }
        approvalRows.append(row);
      }
    }
    if (!approvalRows.childElementCount) approvalRows.textContent = 'Ingen ventende anmodninger.';
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const personId = field.value.trim();
    const target = targets[Number(targetSelect.value)];
    if (!uuid.test(personId) || !target) {
      notice('Indtast et gyldigt Performio-id, og vælg organisation eller gruppe.', true);
      return;
    }
    const args = {
      p_target_type: target.target_type, p_target_id: target.target_id, p_person_id: personId
    };
    for (const control of [submit, field, targetSelect]) control.disabled = true;
    try {
      const [preview] = await athleteLinkRpc('admin_link_athlete_by_id', { ...args, p_confirm:false });
      if (preview.outcome === 'already_linked') {
        notice('Skytten er allerede tilknyttet.');
        return;
      }
      const prompt = preview.outcome === 'approval_required'
        ? 'Bed organisationsadministratoren om at tilknytte ' + preview.full_name + ' til ' + target.target_name + '?'
        : 'Tilknyt ' + preview.full_name + ' til ' + target.target_name + '?';
      if (!confirm(prompt)) return;
      const [result] = await athleteLinkRpc('admin_link_athlete_by_id', { ...args, p_confirm:true });
      const messages = {
        linked: 'Skytten er tilknyttet.',
        already_linked: 'Skytten er allerede tilknyttet.',
        requested: 'Anmodningen er sendt til organisationsadministratoren.',
        already_requested: 'Der ligger allerede en anmodning om denne tilknytning.'
      };
      notice(messages[result.outcome]);
      field.value = '';
      if (target.target_type === 'group' && result.outcome === 'linked') await loadRoster();
    } catch (error) {
      notice(error.message, true);
    } finally {
      for (const control of [submit, field, targetSelect]) control.disabled = false;
    }
  };
  await loadApprovals();
}

async function start() {
  try {
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      location.href = location.hash === '#retentionPanel' ? 'dashboard.html?retention=1' : 'dashboard.html';
      return;
    }
    const { data, error } = await db.rpc('my_admin_capabilities');
    if (error) throw error;
    capabilities = Array.isArray(data) ? data[0] : data;
    if (!capabilities || !Object.values(capabilities).some(Boolean)) throw new Error('Din konto har ikke adgang til brugeradministration.');
    showPanels(capabilities); $('loadingPanel').hidden = true;
    if (capabilities.can_manage_groups || capabilities.can_manage_coaches) {
      await setupAthleteLink().catch(error => notice(error.message, true));
    }
    if (capabilities.can_manage_organizations || capabilities.can_manage_groups) {
      setupNationalAdmin(capabilities.can_manage_organizations, notice).catch(error => notice(error.message,true));
    }
    await loadRoster();
    if (roster.length) loadGroupQualificationAccess().catch(error => notice(error.message,true));
    setupGroupPrivacy(roster);
    setupGroupRetention().catch(error => notice(error.message,true));
    setupGroupDisciplines(roster, notice).catch(error => notice(error.message, true));
    await loadCoachAthletes();
    if (capabilities.can_manage_organizations) {
      await loadPeople();
    }
    if (capabilities.can_manage_organizations || capabilities.can_manage_groups) await loadOrganizations();
  } catch (e) {
    $('loadingPanel').textContent = e.message || 'Brugeradministrationen kunne ikke indlæses.';
    notice(e.message || 'Adgangen kunne ikke kontrolleres.', true);
  }
}
start();
