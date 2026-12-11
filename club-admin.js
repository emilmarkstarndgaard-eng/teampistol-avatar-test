import { $, db, q } from './shared.js';

const clubLabel = c => c.country_code ? c.name + ' · ' + c.country_code : c.name;

export async function setupClubReview(notice, reloadClubs) {
  if (!await q(db.rpc('can_review_club_requests'))) return;
  const panel = $('clubReviewPanel');
  const form = $('clubReviewForm');
  const request = $('clubReviewRequest');
  const search = $('clubReviewSearch');
  const match = $('clubReviewMatch');
  const name = $('clubReviewName');
  const link = $('clubReviewLink');
  let requests = [];
  let version = 0;
  let timer;
  let busy = false;

  async function findMatches() {
    const row = requests.find(r=>r.id===request.value);
    if (!row) return;
    const token = ++version;
    const matches = await q(db.rpc('search_club_directory',{p_query:search.value,p_country:row.country_code})) || [];
    if (token !== version) return;
    match.replaceChildren(new Option('Vælg en eksisterende klub',''),
      ...matches.map(c=>new Option(clubLabel(c),c.id)));
    link.disabled = true;
  }
  async function showRequest() {
    const row = requests.find(r=>r.id===request.value);
    name.value = row?.name ?? '';
    search.value = row?.name ?? '';
    await findMatches();
  }
  async function load() {
    requests = await q(db.rpc('admin_catalog_club_requests')) || [];
    request.replaceChildren(...requests.map(r=>new Option(r.name + ' · ' + r.country_code,r.id)));
    form.hidden = !requests.length;
    $('clubReviewEmpty').hidden = Boolean(requests.length);
    await showRequest();
  }
  async function decide(decision) {
    if (busy) return;
    const row = requests.find(r=>r.id===request.value);
    if (!row || (decision==='existing' && !match.value)) return;
    const prompt = decision==='reject' ? 'Afvis anmodningen om ' + row.name + '?'
      : decision==='existing' ? 'Godkend anmodningen med ' + match.selectedOptions[0].textContent + '?'
      : 'Opret ' + name.value.trim() + ' i kataloget og godkend anmodningen?';
    if (!confirm(prompt)) return;
    busy = true;
    const args = {p_request_id:row.id,p_decision:decision,p_club_id:match.value || null,p_name:name.value.trim()};
    for (const control of form.elements) control.disabled = true;
    try {
      await q(db.rpc('admin_decide_catalog_club',args));
      await load();
      await reloadClubs?.();
      notice(decision==='reject' ? 'Anmodningen er afvist.' : 'Anmodningen er godkendt.');
    } catch (error) {
      notice(error.message,true);
    } finally {
      busy = false;
      for (const control of form.elements) control.disabled = false;
      link.disabled = !match.value;
    }
  }
  request.onchange = () => showRequest().catch(error=>notice(error.message,true));
  search.oninput = () => {
    ++version;
    clearTimeout(timer);
    timer = setTimeout(()=>findMatches().catch(error=>notice(error.message,true)),200);
  };
  match.onchange = () => { link.disabled = !match.value; };
  link.onclick = () => decide('existing');
  $('clubReviewCreate').onclick = () => decide('create');
  $('clubReviewReject').onclick = () => decide('reject');
  await load();
  panel.hidden = false;
}

export async function setupClubLink(notice, reloadClubs) {
  const orgs = await q(db.rpc('admin_organizations')) || [];
  const form = $('clubLinkForm');
  const organization = $('clubLinkOrganization');
  const club = $('clubLinkClub');
  const search = $('clubLinkSearch');
  const associations = orgs.filter(o=>o.is_active && o.organization_type==='shooting_association');
  if (!associations.length) return;
  const button = form.querySelector('button');
  let timer;
  let version = 0;
  organization.replaceChildren(...associations.map(o=>new Option(o.organization_name,o.organization_id)));

  async function loadClubs() {
    const request = ++version;
    const rows = await q(db.rpc('search_club_directory',{p_query:search.value})) || [];
    if (version !== request) return;
    const open = rows.filter(c=>!c.organization_id);
    club.replaceChildren(new Option('Vælg en klubpost',''),...open.map(c=>new Option(clubLabel(c),c.id)));
    button.disabled = !open.length;
  }
  search.oninput = () => {
    ++version;
    clearTimeout(timer);
    timer = setTimeout(()=>loadClubs().catch(error=>notice(error.message,true)),200);
  };
  form.onsubmit = async event => {
    event.preventDefault();
    button.disabled = true;
    const args = {p_club_id:club.value,p_organization_id:organization.value};
    try {
      await q(db.rpc('admin_link_club_organization',args));
      await loadClubs();
      await reloadClubs?.();
      notice('Klubposten er knyttet til organisationen.');
    } catch (error) {
      notice(error.message,true);
      button.disabled = false;
    }
  };
  await loadClubs();
  form.hidden = false;
}
