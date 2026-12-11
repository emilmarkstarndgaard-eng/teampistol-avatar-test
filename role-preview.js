import { $, sb, db, elem, q } from './shared.js';
import { SUPABASE_URL } from './config.js';

const testProject = 'https://jclhpdsfyfdojeeptbfr.supabase.co';

if (SUPABASE_URL === testProject) setupPreview();

function setupPreview() {
  const button = $('openRolePreview');
  const dialog = $('rolePreview');
  const form = $('rolePreviewForm');
  const role = $('rolePreviewRole');
  const scope = $('rolePreviewScope');
  const status = $('rolePreviewStatus');
  const results = $('rolePreviewResults');
  let scopes = [];
  let userId = null;
  let previewRequest = 0;

  function updateScopes() {
    const kind = role.value === 'organization_admin' ? 'organization' : 'group';
    $('rolePreviewScopeLabel').textContent = kind === 'group' ? 'Gruppe' : 'Organisation';
    scope.replaceChildren(...scopes.filter(row=>row.kind===kind).map(row=>new Option(row.name,row.id)));
    clearResults();
  }

  function clearResults() {
    ++previewRequest;
    form.querySelector('button[type="submit"]').disabled = false;
    results.replaceChildren();
    status.textContent = '';
  }

  sb.auth.onAuthStateChange((_event, session) => {
    const next = session?.user?.id ?? null;
    if (next === userId) return;
    userId = next;
    button.hidden = true;
    if (dialog.open) dialog.close();
    if (!next) return;
    setTimeout(async () => {
      try {
        const rows = await q(db.rpc('role_preview_scopes'));
        if (next !== userId) return;
        scopes = rows || [];
        button.hidden = !scopes.length;
      } catch {
        if (next === userId) button.hidden = true;
      }
    },0);
  });

  button.onclick = () => {
    updateScopes();
    dialog.showModal();
  };
  $('closeRolePreview').onclick = () => dialog.close();
  dialog.addEventListener('close',clearResults);
  role.onchange = updateScopes;
  scope.onchange = clearResults;
  form.onsubmit = async event => {
    event.preventDefault();
    const request = ++previewRequest;
    const label = role.selectedOptions[0].textContent + ' · ' + scope.selectedOptions[0].textContent;
    event.submitter.disabled = true;
    results.replaceChildren();
    status.textContent = 'Henter adgang for ' + label + ' …';
    try {
      const data = await q(db.rpc('read_role_preview',{p_role:role.value,p_scope:scope.value}));
      if (!dialog.open || request !== previewRequest) return;
      const caps = data.capabilities || {};
      const rows = [
        ['Brugeradministration',Object.values(caps).some(Boolean) ? 'Tilgængelig' : 'Skjult'],
        ['Grupper med medlems- og rolleadministration',data.managed_groups.join(', ') || 'Ingen'],
        ['Grupper med redigering af udtagelseskrav',data.qualification_groups.join(', ') || 'Ingen'],
        ['Atleter i træneroversigten',data.coach_roster_count],
        ['Synlige aktiviteter',data.visible_activities],
        ['Synlige resultater',data.visible_results]
      ];
      for (const [title,value] of rows) results.append(elem('dt',title),elem('dd',value));
      status.textContent = 'Skrivebeskyttet forhåndsvisning · ' + label;
    } catch (error) {
      if (request === previewRequest) status.textContent = error.message;
    } finally {
      if (request === previewRequest) event.submitter.disabled = false;
    }
  };
}
