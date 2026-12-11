import { $, db, elem, q } from './shared.js';

const fields = [
  ['name', 'Afsnittets navn', { type:'text', maxLength:100 }],
  ['series_count', 'Antal serier', { type:'number', min:1, max:50, step:1 }],
  ['shots_per_series', 'Skud pr. serie', { type:'number', min:1, max:100, step:1 }],
  ['max_series_score', 'Maks. point pr. serie', { type:'number', min:0.1, max:9999, step:0.1 }]
];
const blank = { name:'', series_count:'', shots_per_series:'', max_series_score:'', score_step:1 };

export async function setupGroupDisciplines(roster, notice) {
  const groups = new Map(roster.map(row => [row.group_id, row.group_name]));
  if (!groups.size) return;
  const panel = $('groupDisciplinePanel');
  const group = $('disciplineGroup');
  const source = $('disciplineSource');
  const form = $('groupDisciplineForm');
  const title = $('groupDisciplineName');
  const rows = $('disciplineSegments');
  const add = $('addDisciplineSegment');
  const publish = $('publishDiscipline');
  const preview = $('disciplinePreview');
  const previewFields = $('disciplinePreviewFields');
  let catalog = [];
  let segments = [];
  let busy = false;

  group.replaceChildren(...[...groups].map(([id,name]) => new Option(name,id)));

  function readRows() {
    return [...rows.querySelectorAll('fieldset')].map(section => {
      const row = {};
      for (const [name] of fields) {
        const input = section.querySelector('[name="' + name + '"]');
        row[name] = name === 'name' ? input.value.trim() : input.valueAsNumber;
      }
      row.score_step = Number(section.querySelector('select').value);
      return row;
    });
  }

  function renderPreview() {
    if (!preview.open) return;
    previewFields.replaceChildren();
    for (const [index, segment] of readRows().entries()) {
      if (!Number.isInteger(segment.series_count) || segment.series_count < 1 || segment.series_count > 50) continue;
      const section = elem('section');
      const grid = elem('div', null, 'form-grid');
      section.append(elem('h4', segment.name || 'Afsnit ' + (index + 1)), grid);
      for (let i = 1; i <= segment.series_count; i++) {
        const label = elem('label','Serie ' + i);
        const input = elem('input');
        input.type = 'number';
        input.disabled = true;
        if (segment.max_series_score > 0) input.placeholder = '0–' + segment.max_series_score;
        label.append(input);
        grid.append(label);
      }
      previewFields.append(section);
    }
    if (!previewFields.childElementCount) previewFields.textContent = 'Angiv antal serier for at se resultatfelterne.';
  }

  function renderRows() {
    rows.replaceChildren();
    for (const [index, row] of segments.entries()) {
      const fieldset = elem('fieldset');
      const grid = elem('div', null, 'form-grid compact');
      for (const [name,label,attributes] of fields) {
        const field = elem('label',label);
        const input = Object.assign(elem('input'), attributes, {name, required:true});
        input.value = Number.isNaN(row[name]) ? '' : row[name];
        field.append(input);
        grid.append(field);
      }
      const scoring = elem('label','Pointtrin');
      const step = elem('select');
      step.add(new Option('Hele point','1'));
      step.add(new Option('Tiendedele','0.1'));
      step.value = String(row.score_step);
      scoring.append(step);
      grid.append(scoring);
      const remove = elem('button','Fjern afsnit','secondary');
      remove.type = 'button';
      remove.disabled = segments.length === 1;
      remove.onclick = () => {
        segments = readRows();
        segments.splice(index,1);
        renderRows();
        rows.querySelector('input')?.focus();
      };
      fieldset.append(elem('legend','Afsnit ' + (index + 1)),grid,remove);
      rows.append(fieldset);
    }
    add.disabled = segments.length >= 12;
    renderPreview();
  }

  async function loadSource() {
    const chosen = catalog.find(d => d.code === source.value);
    title.value = chosen?.name ?? '';
    publish.textContent = chosen?.group_id ? 'Udgiv ny version' : 'Udgiv disciplin';
    const formats = chosen ? await q(db.from('discipline_segments')
      .select('name,series_count,shots_per_series,max_series_score,score_step')
      .eq('discipline_code',chosen.code).order('segment_order')) : [];
    segments = formats?.length ? formats.map(segment => ({
      ...segment,
      max_series_score: segment.max_series_score ?? segment.shots_per_series * 10,
      score_step: segment.score_step ?? 0.1
    })) : [{...blank}];
    renderRows();
  }

  async function loadCatalog(selected = '') {
    catalog = (await q(db.rpc('discipline_catalog')) || []).filter(d => d.active);
    const local = elem('optgroup');
    local.label = 'Gruppens nuværende formater';
    const common = elem('optgroup');
    common.label = 'Kopiér en fælles disciplin';
    for (const d of catalog) {
      if (!d.group_id) common.append(new Option(d.name,d.code));
      if (d.group_id === group.value) local.append(new Option(d.name + ' · v' + d.format_version,d.code));
    }
    source.replaceChildren(new Option('Ny disciplin',''));
    if (local.children.length) source.append(local);
    if (common.children.length) source.append(common);
    source.value = selected;
    if (source.selectedIndex < 0) source.value = '';
    await loadSource();
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    const controls = [...form.elements];
    const previous = controls.map(control => control.disabled);
    for (const control of controls) control.disabled = true;
    rows.inert = true;
    try {
      await action();
    } catch (error) {
      notice(error.message,true);
    } finally {
      controls.forEach((control,index) => { control.disabled = previous[index]; });
      rows.inert = false;
      add.disabled = segments.length >= 12;
      busy = false;
    }
  }

  group.onchange = () => run(loadCatalog);
  source.onchange = () => run(loadSource);
  rows.oninput = renderPreview;
  preview.ontoggle = renderPreview;
  add.onclick = () => {
    segments = [...readRows(), {...blank}];
    renderRows();
    rows.lastElementChild.querySelector('input')?.focus();
  };
  form.onsubmit = event => {
    event.preventDefault();
    const previous = catalog.find(d => d.code === source.value && d.group_id === group.value);
    if (previous && !confirm('Udgiv en ny version? Tidligere resultater bliver på den tidligere version.')) return;
    const args = {
      p_group_id:group.value, p_name:title.value.trim(), p_segments:readRows(), p_previous_code:previous?.code ?? null
    };
    void run(async () => {
      const code = await q(db.rpc('admin_publish_group_discipline',args));
      notice(previous ? 'Den nye version er udgivet.' : 'Disciplinen er udgivet.');
      await loadCatalog(code);
    });
  };
  await loadCatalog();
  panel.hidden = false;
}
