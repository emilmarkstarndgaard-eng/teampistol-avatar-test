import { $, db, q, rpc, elem, say, session } from './shared.js';
import { activityDateKey, activityDayLabel } from './activity-dates.js';

const params = new URLSearchParams(location.search);
const scope = {p_group:params.get('group'),p_athlete:params.get('athlete')};
const names = {instruction:'Instruktion',coaching:'Coaching',conversation:'Samtale'};
const form = $('interactionForm');
let editing = null;

function open(row) {
  editing = row?.id || null;
  $('interactionFormTitle').textContent = editing ? 'Ret interaktion' : 'Ny interaktion';
  $('interactionKind').value = row?.kind || 'instruction';
  $('interactionDate').value = row?.interaction_date || activityDateKey(Date.now());
  $('interactionDescription').value = row?.description || '';
  form.hidden = false;
  $('interactionKind').focus();
}

async function render() {
  const rows = await rpc('list_coach_interactions',scope);
  const list = $('interactionList');
  list.replaceChildren();
  if (!rows.length) list.append(elem('p','Der er endnu ingen trænerinteraktioner.'));
  for (const row of rows) {
    const card = elem('article',null,'card');
    card.append(elem('h2',names[row.kind]),elem('p',activityDayLabel(row.interaction_date)+' '+row.interaction_date.slice(0,4)+' · '+row.author_name));
    const description = elem('p',row.description);
    description.style.whiteSpace = 'pre-wrap';
    description.style.overflowWrap = 'anywhere';
    card.append(description);
    if (row.can_edit) {
      const edit = elem('button','Ret');
      edit.type = 'button';
      edit.addEventListener('click',()=>open(row));
      card.append(edit);
    }
    list.append(card);
  }
}

$('newInteraction').addEventListener('click',()=>open());
$('cancelInteraction').addEventListener('click',()=>{form.hidden = true;});
form.onsubmit = async event=>{
  event.preventDefault();
  event.submitter.disabled = true;
  try {
    await rpc('save_coach_interaction',{
      ...scope,p_kind:$('interactionKind').value,p_date:$('interactionDate').value,
      p_description:$('interactionDescription').value,p_id:editing
    });
    form.hidden = true;
    await render();
    say('Interaktionen er gemt.');
  } catch (error) {
    say('Kunne ikke gemme: '+error.message);
  } finally {
    event.submitter.disabled = false;
  }
};

async function start() {
  await session();
  const members = await q(db.rpc('my_coach_roster')
    .select('athlete_id,full_name,group_id,group_name').eq('group_id',scope.p_group).eq('athlete_id',scope.p_athlete));
  if (!members.length) throw Error('Du har ikke adgang til skytten i denne gruppe.');
  await render();
  $('interactionAthlete').textContent = members[0].full_name+' · '+members[0].group_name;
  $('interactionAthlete').hidden = false;
  $('newInteraction').hidden = false;
}
start().catch(error=>say(error.message));
