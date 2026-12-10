import { sb, db } from './shared.js';

const $ = (id) => document.getElementById(id);
let capabilities = null;
let overview = null;
let organizations = [];
let organizationMembers = [];

function notice(message, error = false) {
  const node = $('notice');
  node.textContent = message;
  node.classList.toggle('error', error);
  node.hidden = false;
}
function emptyRow(body, message, span = 5) {
  const tr = document.createElement('tr'); const td = document.createElement('td');
  td.colSpan = span; td.className = 'empty'; td.textContent = message; tr.append(td); body.append(tr);
}
function showPanels(c) {
  $('organizationsPanel').hidden = !c.can_manage_organizations;
  $('groupsPanel').hidden = !c.can_manage_groups;
  $('coachesPanel').hidden = !c.can_manage_coaches;
  $('guestCoachesPanel').hidden = !c.can_manage_guest_coaches;
  $('athletesPanel').hidden = !c.can_create_athletes;
  $('invitePanel').hidden = !c.can_invite_users;
}
async function loadOverviewForPeople() {
  const { data: sessionData, error: sessionError } = await sb.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error('Du er ikke logget ind.');
  const { data, error } = await sb.functions.invoke('tp-admin-overview', { body: { mode: 'overview' } });
  if (error) throw error;
  if (!data?.ok) throw new Error(data?.error || 'Personoversigten kunne ikke indlæses.');
  overview = data;
  const select = $('organizationPersonId');
  select.replaceChildren(new Option('Vælg person', ''));
  for (const p of data.people || []) {
    if (p.status === 'active') select.add(new Option(p.fullName, p.id));
  }
}
async function loadOrganizations() {
  const { data, error } = await db.rpc('admin_organizations');
  if (error) throw error;
  organizations = data || [];
  const select = $('organizationSelect'); const prior = select.value;
  select.replaceChildren(new Option('Vælg organisation', ''));
  for (const org of organizations) select.add(new Option(org.organization_name, org.organization_id));
  if ([...select.options].some(o => o.value === prior)) select.value = prior;
  if (!select.value && organizations.length) select.value = organizations[0].organization_id;
  if (select.value) await loadMembers();
  else {
    $('organizationMeta').textContent = 'Der er endnu ingen organisationer.';
    $('organizationMembersRows').replaceChildren();
    emptyRow($('organizationMembersRows'), 'Opret den første organisation ovenfor.');
  }
}
async function loadMembers() {
  const orgId = $('organizationSelect').value;
  const body = $('organizationMembersRows'); body.replaceChildren();
  if (!orgId) { emptyRow(body, 'Vælg en organisation.'); return; }
  const org = organizations.find(x => x.organization_id === orgId);
  $('organizationMeta').textContent = org ? `${org.organization_type} · ${org.is_active ? 'Aktiv' : 'Inaktiv'}` : '';
  const { data, error } = await db.rpc('admin_organization_members', { p_organization_id: orgId });
  if (error) throw error;
  organizationMembers = data || [];
  if (!organizationMembers.length) emptyRow(body, 'Der er endnu ingen organisationsadministratorer.');
  for (const m of organizationMembers) {
    // Systemadministrationens oversigt viser kun organisationsadministratorer – ikke alle atleter.
    if (!m.is_organization_admin) continue;
    const tr = document.createElement('tr');
    for (const value of [m.full_name, m.person_status]) { const td = document.createElement('td'); td.textContent = value || '—'; tr.append(td); }
    const status = document.createElement('td'); const pill = document.createElement('span');
    pill.className = `pill${m.membership_status === 'active' ? '' : ' off'}`; pill.textContent = m.membership_status; status.append(pill); tr.append(status);
    const role = document.createElement('td'); role.textContent = 'Organisationsadministrator'; tr.append(role);
    const action = document.createElement('td'); const button = document.createElement('button');
    button.type = 'button'; button.className = 'button danger'; button.textContent = 'Fjern administratorrolle';
    button.addEventListener('click', () => removeAdmin(m.person_id, button)); action.append(button); tr.append(action); body.append(tr);
  }
}
async function removeAdmin(personId, button) {
  if (!confirm('Vil du fjerne personens organisationsadministratorrolle? Medlemskabet i organisationen bevares.')) return;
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
$('createOrganizationForm').addEventListener('submit', async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  try {
    const { data, error } = await db.rpc('admin_create_organization', {
      p_name: $('newOrganizationName').value.trim(),
      p_organization_type: $('newOrganizationType').value
    });
    if (error) throw error;
    $('createOrganizationForm').reset(); notice('Organisationen er oprettet.');
    await loadOrganizations(); $('organizationSelect').value = data; await loadMembers();
  } catch (e) { notice(e.message || 'Organisationen kunne ikke oprettes.', true); }
  finally { button.disabled = false; }
});
$('addOrganizationAdminForm').addEventListener('submit', async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  const orgId = $('organizationSelect').value; const personId = $('organizationPersonId').value;
  try {
    if (!orgId || !personId) throw new Error('Vælg både organisation og person.');
    let result = await db.rpc('admin_set_organization_membership', {
      p_organization_id: orgId, p_person_id: personId, p_status: 'active'
    });
    if (result.error) throw result.error;
    result = await db.rpc('admin_set_organization_role', {
      p_organization_id: orgId, p_person_id: personId,
      p_role: 'organization_admin', p_allow: true
    });
    if (result.error) throw result.error;
    $('addOrganizationAdminForm').reset(); notice('Personen er nu organisationsadministrator.'); await loadMembers();
  } catch (e) { notice(e.message || 'Organisationsadministratoren kunne ikke tilføjes.', true); }
  finally { button.disabled = false; }
});
$('refreshOrganizationsButton').addEventListener('click', async () => {
  const b = $('refreshOrganizationsButton'); b.disabled = true;
  try { await loadOrganizations(); notice('Organisationsoversigten er opdateret.'); }
  catch (e) { notice(e.message || 'Organisationerne kunne ikke indlæses.', true); }
  finally { b.disabled = false; }
});
$('organizationSelect').addEventListener('change', async () => {
  try { await loadMembers(); } catch (e) { notice(e.message || 'Medlemmerne kunne ikke indlæses.', true); }
});

async function start() {
  try {
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) { location.href = 'dashboard.html'; return; }
    const { data, error } = await db.rpc('my_admin_capabilities');
    if (error) throw error;
    capabilities = Array.isArray(data) ? data[0] : data;
    if (!capabilities || !Object.values(capabilities).some(Boolean)) {
      throw new Error('Din konto har ikke adgang til brugeradministration.');
    }
    showPanels(capabilities); $('loadingPanel').hidden = true;
    if (capabilities.can_manage_organizations) {
      await loadOverviewForPeople();
      await loadOrganizations();
    }
  } catch (e) {
    $('loadingPanel').textContent = e.message || 'Brugeradministrationen kunne ikke indlæses.';
    notice(e.message || 'Adgangen kunne ikke kontrolleres.', true);
  }
}
start();
