import { sb } from './shared.js';

const $ = (id) => document.getElementById(id);
let overview = null;

function showNotice(message, isError = false) {
  const node = $('notice');
  node.textContent = message;
  node.classList.toggle('error', isError);
  node.hidden = false;
}

function roleLabel(role) {
  return ({ athlete: 'Atlet', coach: 'Træner', guest_coach: 'Gæstetræner', group_admin: 'Gruppeadministrator', system_admin: 'Systemadministrator', content_editor: 'Redaktør' })[role] ?? role;
}

function groupName(id) {
  return overview?.groups?.find((g) => g.id === id)?.name ?? 'Ukendt gruppe';
}

function renderOverview(data) {
  overview = data;
  $('countPeople').textContent = data.counts?.people ?? data.people?.length ?? 0;
  $('countActive').textContent = data.counts?.activePeople ?? 0;
  $('countLinked').textContent = data.counts?.linkedAuthAccounts ?? 0;
  $('countGroups').textContent = data.counts?.activeGroups ?? data.groups?.length ?? 0;

  const rows = $('peopleRows');
  rows.replaceChildren();
  if (!data.people?.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5; td.className = 'empty'; td.textContent = 'Ingen personer fundet.';
    tr.append(td); rows.append(tr);
  } else {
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
}

async function loadOverview() {
  $('refreshButton').disabled = true;
  try {
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    if (sessionError || !sessionData.session) {
      showNotice('Du er ikke logget ind. Log ind med administratorens konto og åbn siden igen.', true);
      return;
    }
    const { data, error } = await sb.functions.invoke('tp-admin-overview', {
      body: { mode: 'overview' },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });
    if (error) throw error;
    if (!data?.ok) throw new Error(data?.error ?? 'Kunne ikke hente brugeroversigten.');
    renderOverview(data);
    $('notice').hidden = true;
  } catch (error) {
    console.error(error);
    showNotice(error?.message ?? 'Brugeroversigten kunne ikke indlæses.', true);
  } finally {
    $('refreshButton').disabled = false;
  }
}

$('refreshButton').addEventListener('click', loadOverview);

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
