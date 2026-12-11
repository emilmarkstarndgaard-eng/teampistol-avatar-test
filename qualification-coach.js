import { $, db, q } from './shared.js';

export async function setupQualifications() {
  const panel = $('qualificationPanel');
  const groups = await q(db.rpc('qualification_coach_groups')) || [];
  if (!groups.length) return;
  const catalog = await q(db.rpc('discipline_catalog')) || [];
  const group = $('qualificationGroup');
  const discipline = $('qualificationDiscipline');
  const category = $('qualificationClass');
  const season = $('qualificationSeason');
  const target = $('qualificationTarget');
  const name = $('qualificationName');
  const points = $('qualificationPoints');
  const form = $('qualificationForm');
  const save = $('qualificationSave');
  const copy = $('qualificationCopy');
  const source = $('qualificationSource');
  const copyEM = $('qualificationCopyEM');
  const copyVM = $('qualificationCopyVM');
  const status = $('qualificationStatus');
  let entries = [];
  let sources = [];
  let busy = false;

  group.replaceChildren(...groups.map(row => new Option(row.group_name,row.group_id)));
  const requestedGroup = new URLSearchParams(location.search).get('qualificationGroup');
  if (groups.some(row => row.group_id === requestedGroup)) group.value = requestedGroup;
  season.value = new Date().toLocaleDateString('da-DK', {year:'numeric',timeZone:'Europe/Copenhagen'});

  function updateDisciplines() {
    const previous = discipline.value;
    discipline.replaceChildren(...catalog
      .filter(row => row.active && (!row.group_id || row.group_id === group.value))
      .map(row => new Option(row.group_id ? row.name + ' · v' + row.format_version : row.name,row.code)));
    if ([...discipline.options].some(option => option.value === previous)) discipline.value = previous;
  }

  function scope() {
    return {p_group_id:group.value,p_code:discipline.value,p_class:category.value,p_season:season.valueAsNumber};
  }

  function showSelected() {
    const row = entries.find(entry => entry.id === target.value);
    name.value = row?.name ?? '';
    points.value = row?.points ?? '';
    if (row?.max_points != null) points.max = row.max_points;
    else points.removeAttribute('max');
  }

  function writable() {
    const value = season.valueAsNumber;
    return Boolean(discipline.value) && Number.isInteger(value) && value >= 2000 && value <= 2100;
  }

  async function loadEntries(selected = '') {
    target.replaceChildren(new Option('Nyt krav',''));
    const previousSource = source.value;
    const args = scope();
    const [existing, available] = writable() ? await Promise.all([
      q(db.rpc('coach_qualification_targets',args)),
      q(db.rpc('qualification_copy_sources',{p_code:args.p_code,p_class:args.p_class,p_season:args.p_season}))
    ]) : [[],[]];
    entries = existing || [];
    sources = available || [];
    source.replaceChildren(...sources.map(row=>new Option(row.country_code + ' · ' + row.organization_name,row.country_code)));
    if (sources.some(row=>row.country_code===previousSource)) source.value = previousSource;
    for (const row of entries) target.add(new Option(row.name,row.id));
    if (entries.some(row => row.id === selected)) target.value = selected;
    copy.hidden = !sources.length;
    showSelected();
  }

  function updateCopyButtons() {
    const competitions = sources.find(row=>row.country_code===source.value)?.competitions || [];
    copyEM.disabled = !competitions.includes('EM');
    copyVM.disabled = !competitions.includes('VM');
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    const controls = [group,discipline,category,season,target,name,points,save,source,copyEM,copyVM];
    for (const control of controls) control.disabled = true;
    status.textContent = '';
    try {
      await action();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      for (const control of controls) control.disabled = false;
      save.disabled = !writable();
      updateCopyButtons();
    }
  }

  group.onchange = () => run(async () => { updateDisciplines(); await loadEntries(); });
  discipline.onchange = category.onchange = season.onchange = () => run(loadEntries);
  target.onchange = showSelected;
  source.onchange = updateCopyButtons;
  form.onsubmit = event => {
    event.preventDefault();
    if (!writable()) return;
    const row = entries.find(entry => entry.id === target.value);
    const args = {...scope(),p_id:row?.id ?? null,p_updated_at:row?.updated_at ?? null,
      p_name:name.value.trim(),p_points:points.valueAsNumber};
    void run(async () => {
      const id = await q(db.rpc('save_group_qualification_target',args));
      await loadEntries(id);
      status.textContent = 'Kravet er gemt.';
    });
  };
  function copyReference(competition) {
    if (!writable()) return;
    void run(async () => {
      const added = await q(db.rpc('copy_national_qualification_targets', {...scope(),p_competition:competition,p_country:source.value}));
      await loadEntries();
      status.textContent = added ? added + ' krav er kopieret til gruppen.' : 'Gruppen har allerede de valgte krav.';
    });
  }
  copyEM.onclick = () => copyReference('EM');
  copyVM.onclick = () => copyReference('VM');
  updateDisciplines();
  panel.hidden = false;
  await run(loadEntries);
  if (location.hash === '#qualificationPanel') {
    panel.open = true;
    panel.scrollIntoView();
  }
}
