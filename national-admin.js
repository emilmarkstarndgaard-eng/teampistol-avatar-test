import { setupClubReview, setupClubLink } from './club-admin.js';
import { $, db, q } from './shared.js';

function setOptions(select, rows, value, label) {
  select.replaceChildren(...rows.map(row => new Option(label(row),value(row))));
}
function startYear() {
  return Number(new Date().toLocaleDateString('da-DK', {year:'numeric',timeZone:'Europe/Copenhagen'}));
}
function seasonLabel(year) {
  return year + '/' + (year + 1);
}
function withControls(form, notice) {
  let busy = false;
  return async action => {
    if (busy) return;
    busy = true;
    const controls = [...form.elements];
    controls.forEach(control => { control.disabled = true; });
    try { await action(); }
    catch (error) { notice(error.message,true); }
    finally {
      controls.forEach(control => { control.disabled = false; });
      busy = false;
    }
  };
}

async function setupClubs(organizations, authorities, notice) {
  if (!organizations.length) return;
  const form = $('clubCountryForm');
  const organization = $('clubCountryOrganization');
  const club = $('clubCountryClub');
  const name = $('clubCountryName');
  const country = $('clubCountryCode');
  const run = withControls(form,notice);
  let clubs = [];
  setOptions(organization,organizations,o=>o.organization_id,o=>o.organization_name);

  function showClub() {
    const row = clubs.find(c=>c.id === club.value);
    name.value = row?.name ?? '';
    const catalogueCountry = authorities.find(a=>a.organization_id===organization.value)?.country_code;
    country.value = catalogueCountry || row?.country_code || '';
    country.readOnly = Boolean(catalogueCountry);
  }
  async function loadClubs(selected = '') {
    clubs = await q(db.rpc('admin_clubs_for_organization',{p_organization_id:organization.value})) || [];
    const isPublisher = authorities.some(a=>a.organization_id===organization.value);
    const options = clubs.map(c=>new Option(c.name,c.id));
    if (isPublisher) options.unshift(new Option('Ny katalogklub',''));
    club.replaceChildren(...options);
    if (clubs.some(c=>c.id===selected)) club.value = selected;
    $('clubCountryFields').hidden = !options.length;
    $('clubCountryEmpty').hidden = Boolean(options.length);
    showClub();
  }
  organization.onchange = () => run(loadClubs);
  club.onchange = showClub;
  form.onsubmit = event => {
    event.preventDefault();
    const args = {p_organization_id:organization.value,p_club_id:club.value || null,
      p_name:name.value.trim(),p_country:country.value.trim().toUpperCase()};
    void run(async () => {
      const id = await q(db.rpc('admin_save_club_country',args));
      await loadClubs(id);
      notice('Klubbens land er gemt.');
    });
  };
  await loadClubs();
  $('clubCountriesPanel').hidden = false;
  return () => run(loadClubs);
}

async function setupNationalTargets(systemAdmin, notice) {
  const panel = $('nationalTargetsPanel');
  const form = $('nationalTargetForm');
  const authorityForm = $('nationalAuthorityForm');
  const country = $('nationalTargetCountry');
  const discipline = $('nationalTargetDiscipline');
  const category = $('nationalTargetClass');
  const season = $('nationalTargetSeason');
  const competition = $('nationalTargetCompetition');
  const pointInputs = [8,15,30].map(rank=>$('nationalTop' + rank));
  const run = withControls(form,notice);
  let expectedAt = null;
  let authorities = await q(db.rpc('admin_national_qualification_authorities')) || [];
  if (!authorities.length && !systemAdmin) return;
  const catalog = await q(db.rpc('discipline_catalog')) || [];
  setOptions(discipline,catalog.filter(row=>row.active && !row.group_id),d=>d.code,d=>d.name);
  if ([...discipline.options].some(o=>o.value==='AIR10')) discipline.value = 'AIR10';
  const year = startYear();
  setOptions(season,Array.from({length:101},(_,index)=>2000+index),String,seasonLabel);
  season.value = String(year);

  function scope(year = Number(season.value)) {
    return {p_country:country.value,p_code:discipline.value,p_class:category.value,
      p_season:year,p_competition:competition.value};
  }
  function showRows(rows) {
    for (const [index,input] of pointInputs.entries()) input.value = rows.find(row=>row.rank===[8,15,30][index])?.points ?? '';
  }
  async function loadRows() {
    const rows = await q(db.rpc('admin_national_qualification_rows',scope())) || [];
    expectedAt = rows.map(row=>row.updated_at).sort().at(-1) ?? null;
    showRows(rows);
  }
  async function loadAuthorities(selected) {
    authorities = await q(db.rpc('admin_national_qualification_authorities')) || [];
    setOptions(country,authorities,a=>a.country_code,a=>a.country_code+' · '+a.organization_name);
    if (authorities.some(a=>a.country_code===selected)) country.value = selected;
    form.hidden = !authorities.length || !discipline.value;
    if (!form.hidden) await loadRows();
  }
  for (const select of [country,discipline,category,season,competition]) select.onchange = () => run(loadRows);
  form.onsubmit = event => {
    event.preventDefault();
    const [p_top8,p_top15,p_top30] = pointInputs.map(input=>input.valueAsNumber);
    const args = {...scope(),p_top8,p_top15,p_top30,p_expected_at:expectedAt};
    void run(async () => {
      await q(db.rpc('admin_save_national_qualification_rows',args));
      await loadRows();
      notice('De nationale udtagelseskrav er gemt for ' + seasonLabel(args.p_season) + '.');
    });
  };
  $('copyNationalPreviousSeason').onclick = () => {
    if (pointInputs.some(input=>input.value) && !confirm('Erstat værdierne i formularen med forrige sæsons krav?')) return;
    void run(async () => {
      const rows = await q(db.rpc('admin_national_qualification_rows',scope(Number(season.value)-1))) || [];
      if (!rows.length) { notice('Der er ingen krav at kopiere fra forrige sæson.',true); return; }
      showRows(rows);
      notice('Forrige sæsons værdier er kopieret til formularen. Gem for at udgive dem.');
    });
  };
  if (systemAdmin) {
    const organizations = await q(db.rpc('admin_organizations')) || [];
    const eligible = organizations.filter(o=>o.is_active && o.organization_type==='federation'
      && !authorities.some(a=>a.organization_id===o.organization_id));
    if (eligible.length) {
      const publisher = $('nationalAuthorityOrganization'), code = $('nationalAuthorityCountry');
      setOptions(publisher,eligible,o=>o.organization_id,o=>o.organization_name);
      authorityForm.hidden = false;
      const runAuthority = withControls(authorityForm,notice);
      authorityForm.onsubmit = event => {
        event.preventDefault();
        const args = {p_country:code.value.trim().toUpperCase(),p_organization_id:publisher.value};
        void runAuthority(async () => {
          await q(db.rpc('admin_register_national_qualification_authority',args));
          await run(()=>loadAuthorities(args.p_country));
          publisher.selectedOptions[0]?.remove();
          code.value = '';
          authorityForm.hidden = !publisher.options.length;
          notice('Den nationale udgiver er registreret.');
        });
      };
    }
  }
  await loadAuthorities();
  panel.hidden = false;
}

export async function setupNationalAdmin(systemAdmin, notice) {
  const organizations = await q(db.rpc('club_management_organizations')) || [];
  const authorities = await q(db.rpc('admin_national_qualification_authorities')) || [];
  const reloadClubs = await setupClubs(organizations,authorities,notice);
  await Promise.all([
    setupNationalTargets(systemAdmin,notice),setupClubReview(notice,reloadClubs),
    systemAdmin ? setupClubLink(notice,reloadClubs) : undefined
  ]);
}
