import { $, db, elem, q } from './shared.js';

const labelFor = club => club.country_code ? club.name + ' · ' + club.country_code : club.name;

export async function loadProfileClubs(personId, notice) {
  const search = $('clubSearch');
  const results = $('clubs');
  const primary = $('primaryClub');
  const requestForm = $('clubRequestForm');
  const requestStatus = $('clubRequestStatus');
  const searchStatus = $('clubSearchStatus');
  const memberships = await q(db.from('person_clubs').select('club_id,is_primary').eq('person_id',personId)) || [];
  const selectedIds = memberships.map(row=>row.club_id);
  const initial = selectedIds.length ? await q(db.from('clubs').select('id,name,country_code')
    .eq('active',true).in('id',selectedIds)) || [] : [];
  const selected = new Map(initial.map(row=>[row.id,row]));
  let found = [];
  let selectedPrimary = memberships.find(row=>row.is_primary)?.club_id ?? '';
  let searchVersion = 0;
  let timer;

  function render() {
    const all = new Map([...selected,...found.map(row=>[row.id,row])]);
    results.replaceChildren();
    for (const [id,club] of all) {
      const label = elem('label',null,'check');
      const check = elem('input');
      check.type = 'checkbox';
      check.value = id;
      check.checked = selected.has(id);
      check.onchange = () => {
        if (check.checked) selected.set(id,club);
        else selected.delete(id);
        if (!selected.has(selectedPrimary)) selectedPrimary = '';
        renderPrimary();
      };
      label.append(check,document.createTextNode(' ' + labelFor(club)));
      results.append(label);
    }
    searchStatus.textContent = found.length ? '' : 'Ingen klubber fundet i kataloget.';
    renderPrimary();
  }
  function renderPrimary() {
    primary.replaceChildren(new Option('Ingen primær klub',''),
      ...[...selected.values()].map(club=>new Option(labelFor(club),club.id)));
    primary.value = selected.has(selectedPrimary) ? selectedPrimary : '';
  }
  async function findClubs() {
    const request = ++searchVersion;
    try {
      const rows = await q(db.rpc('search_club_directory',{p_query:search.value})) || [];
      if (request !== searchVersion) return;
      found = rows;
      render();
    } catch (error) {
      if (request === searchVersion) searchStatus.textContent = error.message;
    }
  }
  async function loadRequests() {
    const requests = await q(db.rpc('my_catalog_club_requests')) || [];
    const words = {pending:'Afventer godkendelse',approved:'Godkendt',rejected:'Afvist'};
    $('myClubRequestRows').replaceChildren(...requests.map(row=>elem(
      'li', (row.club_name || row.name) + ' · ' + row.country_code + ' · ' + words[row.status]
    )));
    $('myClubRequests').hidden = !requests.length;
  }

  search.value = '';
  search.oninput = () => {
    ++searchVersion;
    clearTimeout(timer);
    timer = setTimeout(findClubs,200);
  };
  primary.onchange = () => { selectedPrimary = primary.value; };
  $('clubForm').onsubmit = async event => {
    event.preventDefault();
    event.submitter.disabled = true;
    try {
      await q(db.rpc('set_my_clubs',{p_club_ids:[...selected.keys()],p_primary:primary.value || null}));
      notice('Dine klubber er gemt.');
    } catch (error) {
      notice(error.message);
    } finally { event.submitter.disabled = false; }
  };
  requestForm.onsubmit = async event => {
    event.preventDefault();
    event.submitter.disabled = true;
    try {
      await q(db.rpc('request_catalog_club',{
        p_name:$('clubRequestName').value.trim(),p_country:$('clubRequestCountry').value.trim().toUpperCase()
      }));
      requestForm.reset();
      await loadRequests();
      requestStatus.textContent = 'Anmodningen er sendt til godkendelse.';
    } catch (error) {
      requestStatus.textContent = error.message;
    } finally { event.submitter.disabled = false; }
  };
  await Promise.all([findClubs(),loadRequests()]);
}
