import { sb, db } from './shared.js';

const $ = (id) => document.getElementById(id);
let overview = null;
let organizations = [];
let organizationMembers = [];

function showNotice(message, isError = false) {
  const node = $('notice');
  node.textContent = message;
  node.classList.toggle('error', isError);
  node.hidden = false;
}

function roleLabel(role) {
  return ({
    athlete: 'Atlet', coach: 'Træner', guest_coach: 'Gæstetræner',
    group_admin: 'Gruppeadministrator', system_admin: 'Systemadministrator',
    content_editor: 'Redaktør', organization_admin: 'Organisationsadministrator',
    organization_manager: 'Organisationsmedarbejder'
  })[role] ?? role;
}

function groupName(id) {
  return overview?.groups?.find((g) => g.id === id)?.name ?? 'Ukendt gruppe';
}

function addEmptyRow(tbody, colspan, message) {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = colspan;
  td.className = 'empty';
  td.textContent = message;
  tr.append(td);
  tbody.append(tr);
}

function renderOverview(data) {
  overview = data;
  $('countPeople').textContent = data.counts?.people ?? data.people?.length ?? 0;
  $('countActive').textContent = data.counts?.activePeople ?? 0;
  $('countLinked').textContent = data.counts?.linkedAuthAccounts ?? 0;
  $('countGroups').textContent = data.counts?.activeGroups ?? data.groups?.length ?? 0;

  const rows = $('peopleRows');
  rows.replaceChildren();
  if (!data.people?.length) addEmptyRow(rows, 5, 'Ingen personer fundet.');
  else {
    for (const person of data.people) {
      const tr = document.createElement('tr');
      const name = document.createElement('td'); name.textContent = person.fullName;
      const email = document.createElement('td'); email.textContent = person.email ?? '—';
      const status = document.createElement('td');
      const pill = document.createElement('span');
      pill.className = `pill${person.status === 'active' ? '' : ' off'}`;
      pill.textContent = person.status === 'active' ? 'Aktiv' : person.status;
      status.append(pill);
      const roles = document.createElement('td');
      const roleParts = [];
      for (const membership of person.memberships ?? []) {
        const assigned = (person.roles ?? []).filter((r) => r.groupId === membership.groupId).map((r) => roleLabel(r.role));
        roleParts.push(`${groupName(membership.groupId)}: ${assigned.join(', ') || 'Intet tildelt'}`);
      }
      for (const role of person.systemRoles ?? []) roleParts.push(roleLabel(role));
      roles.textContent = roleParts.join(' · ') || '—';
      const login = document.createElement('td'); login.textContent = person.hasAuthAccount ? 'Tilknyttet' : 'Mangler login';
      tr.append(name, email, status, roles, login); rows.append(tr);
    }
  }

  const groupSelect = $('groupId');
  const selectedGroup = groupSelect.value;
  groupSelect.replaceChildren(new Option('Vælg gruppe', ''));
  for (const group of data.groups ?? []) groupSelect.add(new Option(group.name, group.id));
  if ([...groupSelect.options].some((o) => o.value === selectedGroup)) groupSelect.value = selectedGroup;

  const personSelect = $('existingPersonId');
  const selectedPerson = personSelect.value;
  personSelect.replaceChildren(new Option('Opret ny person', ''));
  for (const person of data.people ?? []) {
    if (person.status === 'active' && !person.hasAuthAccount) {
      personSelect.add(new Option(`${person.fullName} · eksisterende person`, person.id));
    }
  }
  if ([...personSelect.options].some((o) => o.value === selectedPerson)) personSelect.value = selectedPerson;

  renderOrganizationPersonOptions();
}

function renderOrganizationPersonOptions() {
  const select = $('organizationPersonId');
  if (!select) return;
  const selected = select.value;
  select.replaceChildren(new Option('Vælg person', ''));
  const existing = new Set(organizationMembers.map((m) => m.person_id));
  for (const person of overview?.people ?? []) {
    if (person.status === 'active' && !existing.has(person.id)) {
      select.add(new Option(person.fullName, person.id));
    }
  }
  if ([...select.options].some((o) => o.value === selected)) select.value = selected;
}

async function loadOrganizations() {
  const button = $('refreshOrganizationsButton');
  button.disabled = true;
  try {
    const { data, error } = await db.rpc('admin_organizations');
    if (error) throw error;
    organizations = data ?? [];
    const select = $('organizationSelect');
    const selected = select.value;
    select.replaceChildren(new Option('Vælg organisation', ''));
    for (const org of organizations) {
      const suffix = org.is_active ? '' : ' (inaktiv)';
      select.add(new Option(`${org.organization_name}${suffix}`, org.organization_id));
    }
    if ([...select.options].some((o) => o.value === selected)) select.value = selected;
    if (!organizations.length) {
      $('organizationMeta').textContent = 'Ingen organisationer er tilgængelige for denne konto.';
      $('organizationMembersRows').replaceChildren();
      addEmptyRow($('organizationMembersRows'), 5, 'Ingen organisationer fundet.');
    } else if (select.value) {
      await loadOrganizationMembers();
    } else {
      $('organizationMeta').textContent = 'Vælg en organisation for at se dens medlemmer.';
      $('organizationMembersRows').replaceChildren();
      addEmptyRow($('organizationMembersRows'), 5, 'Vælg en organisation.');
      organizationMembers = [];
      renderOrganizationPersonOptions();
    }
  } catch (error) {
    console.error(error);
    showNotice(error?.message ?? 'Organisationerne kunne ikke indlæses.', true);
  } finally {
    button.disabled = false;
  }
}

async function loadOrganizationMembers() {
  const organizationId = $('organizationSelect').value;
  const rows = $('organizationMembersRows');
  rows.replaceChildren();
  if (!organizationId) {
    organizationMembers = [];
    $('organizationMeta').textContent = 'Vælg en organisation for at se dens medlemmer.';
    addEmptyRow(rows, 5, 'Vælg en organisation.');
    renderOrganizationPersonOptions();
    return;
  }

  const org = organizations.find((item) => item.organization_id === organizationId);
  $('organizationMeta').textContent = org ? `${org.organization_type} · ${org.is_active ? 'Aktiv' : 'Inaktiv'}` : '';
  const { data, error } = await db.rpc('admin_organization_members', { p_organization_id: organizationId });
  if (error) throw error;
  organizationMembers = data ?? [];
  if (!organizationMembers.length) addEmptyRow(rows, 5, 'Der er endnu ingen medlemmer i organisationen.');

  for (const member of organizationMembers) {
    const tr = document.createElement('tr');
    const name = document.createElement('td'); name.textContent = member.full_name;
    const personStatus = document.createElement('td'); personStatus.textContent = member.person_status;
    const membership = document.createElement('td');
    const membershipPill = document.createElement('span');
    membershipPill.className = `pill${member.membership_status === 'active' ? '' : ' off'}`;
    membershipPill.textContent = member.membership_status;
    membership.append(membershipPill);
    const roles = document.createElement('td');
    const roleNames = [];
    if (member.is_organization_admin) roleNames.push(roleLabel('organization_admin'));
    if (member.is_organization_manager) roleNames.push(roleLabel('organization_manager'));
    roles.textContent = roleNames.join(', ') || 'Ingen organisationsrolle';

    const actions = document.createElement('td');
    const actionWrap = document.createElement('div'); actionWrap.className = 'row-actions';
    const statusSelect = document.createElement('select');
    statusSelect.setAttribute('aria-label', `Medlemsstatus for ${member.full_name}`);
    for (const [value, label] of [['active', 'Aktiv'], ['inactive', 'På pause'], ['ended', 'Afsluttet']]) {
      statusSelect.add(new Option(label, value));
    }
    statusSelect.value = member.membership_status;
    const statusButton = document.createElement('button');
    statusButton.type = 'button'; statusButton.className = 'button small secondary'; statusButton.textContent = 'Gem status';
    statusButton.addEventListener('click', () => updateMembership(member.person_id, statusSelect.value, statusButton));

    const roleSelect = document.createElement('select');
    roleSelect.setAttribute('aria-label', `Organisationsrolle for ${member.full_name}`);
    roleSelect.add(new Option('Vælg rolle', ''));
    roleSelect.add(new Option('Organisationsadministrator', 'organization_admin'));
    roleSelect.add(new Option('Organisationsmedarbejder', 'organization_manager'));
    const roleButton = document.createElement('button');
    roleButton.type = 'button'; roleButton.className = 'button small secondary'; roleButton.textContent = 'Tildel';
    roleButton.addEventListener('click', () => {
      if (!roleSelect.value) { showNotice('Vælg en organisationsrolle først.', true); return; }
      setOrganizationRole(member.person_id, roleSelect.value, true, roleButton);
    });
    const revokeButton = document.createElement('button');
    revokeButton.type = 'button'; revokeButton.className = 'button small danger'; revokeButton.textContent = 'Fjern rolle';
    revokeButton.addEventListener('click', () => {
      if (!roleSelect.value) { showNotice('Vælg den rolle, der skal fjernes.', true); return; }
      setOrganizationRole(member.person_id, roleSelect.value, false, revokeButton);
    });
    actionWrap.append(statusSelect, statusButton, roleSelect, roleButton, revokeButton);
    actions.append(actionWrap);
    tr.append(name, personStatus, membership, roles, actions);
    rows.append(tr);
  }
  renderOrganizationPersonOptions();
}

async function updateMembership(personId, status, button) {
  button.disabled = true;
  try {
    const { error } = await db.rpc('admin_set_organization_membership', {
      p_organization_id: $('organizationSelect').value,
      p_person_id: personId,
      p_status: status
    });
    if (error) throw error;
    showNotice('Organisationsmedlemskabet er opdateret.');
    await loadOrganizationMembers();
  } catch (error) {
    console.error(error); showNotice(error?.message ?? 'Medlemskabet kunne ikke opdateres.', true);
  } finally { button.disabled = false; }
}

async function setOrganizationRole(personId, role, allow, button) {
  button.disabled = true;
  try {
    const { error } = await db.rpc('admin_set_organization_role', {
      p_organization_id: $('organizationSelect').value,
      p_person_id: personId,
      p_role: role,
      p_allow: allow
    });
    if (error) throw error;
    showNotice(allow ? 'Organisationsrollen er tildelt.' : 'Organisationsrollen er fjernet.');
    await loadOrganizationMembers();
  } catch (error) {
    console.error(error); showNotice(error?.message ?? 'Organisationsrollen kunne ikke ændres.', true);
  } finally { button.disabled = false; }
}

async function loadOverview() {
  $('refreshButton').disabled = true;
  try {
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    if (sessionError || !sessionData.session) {
      showNotice('Du er ikke logget ind. Log ind med administratorens konto og åbn siden igen.', true);
      return;
    }
    const { data, error } = await sb.functions.invoke('tp-admin-overview', { body: { mode: 'overview' } });
    if (error) throw error;
    if (!data?.ok) throw new Error(data?.error ?? 'Kunne ikke hente brugeroversigten.');
    renderOverview(data);
    $('notice').hidden = true;
    await loadOrganizations();
  } catch (error) {
    console.error(error);
    showNotice(error?.message ?? 'Brugeroversigten kunne ikke indlæses.', true);
  } finally {
    $('refreshButton').disabled = false;
  }
}

$('refreshButton').addEventListener('click', loadOverview);
$('refreshOrganizationsButton').addEventListener('click', loadOrganizations);
$('organizationSelect').addEventListener('change', async () => {
  try { await loadOrganizationMembers(); }
  catch (error) { console.error(error); showNotice(error?.message ?? 'Medlemmerne kunne ikke indlæses.', true); }
});

$('organizationMemberForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('addOrganizationMemberButton');
  const organizationId = $('organizationSelect').value;
  const personId = $('organizationPersonId').value;
  if (!organizationId) { showNotice('Vælg en organisation først.', true); return; }
  if (!personId) { showNotice('Vælg en person først.', true); return; }
  button.disabled = true;
  try {
    const { error } = await db.rpc('admin_set_organization_membership', {
      p_organization_id: organizationId,
      p_person_id: personId,
      p_status: 'active'
    });
    if (error) throw error;
    $('organizationMemberForm').reset();
    showNotice('Personen er nu medlem af organisationen.');
    await loadOrganizationMembers();
  } catch (error) {
    console.error(error); showNotice(error?.message ?? 'Personen kunne ikke tilføjes.', true);
  } finally { button.disabled = false; }
});

$('inviteForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('inviteButton');
  const status = $('inviteStatus');
  button.disabled = true;
  status.textContent = 'Sender invitation…';
  try {
    const body = {
      fullName: $('fullName').value.trim(),
      email: $('email').value.trim().toLowerCase(),
      groupId: $('groupId').value,
      groupRole: $('groupRole').value,
    };
    const existingPersonId = $('existingPersonId').value;
    if (existingPersonId) body.existingPersonId = existingPersonId;
    if (!body.groupId) throw new Error('Vælg en gruppe.');

    const { data, error } = await sb.functions.invoke('tp-admin-invite', { body });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);

    status.textContent = 'Invitationen er oprettet.';
    showNotice(`Invitationen til ${body.email} er oprettet. Kontrollér også, at invitationsmailen er modtaget.`);
    $('inviteForm').reset();
    await loadOverview();
  } catch (error) {
    console.error(error);
    status.textContent = 'Invitationen mislykkedes.';
    showNotice(error?.message ?? 'Invitationen kunne ikke sendes.', true);
  } finally {
    button.disabled = false;
  }
});

loadOverview();
