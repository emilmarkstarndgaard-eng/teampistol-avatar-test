// Team Pistol Modul 2: capacity display enhancement.
// Load as <script type="module" src="registration-capacity.js"></script>
import { rpc } from './shared.js';

const eventId = new URLSearchParams(location.search).get('id');
const style = document.createElement('style');
style.textContent = `
.tp-capacity{font-size:.9rem;font-weight:600;margin:.4rem 0;padding:.35rem .6rem;border-radius:.45rem;display:inline-block}
.tp-capacity--open{color:#166534;background:#dcfce7}
.tp-capacity--last{color:#92400e;background:#fef3c7}
.tp-capacity--full{color:#991b1b;background:#fee2e2}
.tp-capacity-banner{padding:.8rem 1rem;border:1px solid #fecaca;background:#fef2f2;border-radius:.6rem;margin:1rem 0}
.tp-capacity-note{font-size:.85rem;margin:.25rem 0}
`;
document.head.append(style);

const state = { status: null, error: null };
const findSessionInputs = () => [...document.querySelectorAll('input[type="checkbox"][value]')].filter(el => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(el.value));
function nearestContainer(input) { return input.closest('label, .session-card, .session, .item, article, li') || input.parentElement; }
function showMessage(parent, text, kind) {
  let node = parent.querySelector(':scope > .tp-capacity');
  if (!node) { node = document.createElement('span'); parent.append(node); }
  node.className = `tp-capacity tp-capacity--${kind}`;
  node.textContent = text;
}
function capacityLabel(capacity, available, occupied) {
  if (capacity === null || capacity === undefined) return ['Ledige pladser', 'open'];
  if (available <= 0) return [`Fuldt booket · ${occupied}/${capacity}`, 'full'];
  if (available === 1) return ['1 ledig plads', 'last'];
  return [`${available} ledige pladser`, 'open'];
}
function ensureBanner() {
  let banner = document.getElementById('tpCapacityBanner');
  if (!banner) {
    banner = document.createElement('div'); banner.id = 'tpCapacityBanner';
    banner.className = 'tp-capacity-banner'; banner.setAttribute('role','status');
    const main = document.querySelector('main') || document.body;
    main.prepend(banner);
  }
  return banner;
}
function render() {
  const data = state.status;
  if (!data) return;
  const banner = ensureBanner();
  const full = data.event_full === true;
  
  if (data.registration_open === false) {
    banner.textContent = 'Tilmeldingen er lukket.'; banner.hidden = false;
  } else if (full) {
    banner.textContent = data.allow_waitlist
      ? `Aktiviteten er fuldt booket (${data.event_occupied}/${data.event_capacity} skytter). Aktivitetens venteliste håndteres separat.`
      : `Ingen ledige skyttepladser (${data.event_occupied}/${data.event_capacity}).`;
    banner.hidden = false;
  } else banner.hidden = true;
  const sessions = new Map((data.sessions || []).map(s => [String(s.session_id).toLowerCase(),s]));
  for (const input of findSessionInputs()) {
    const s = sessions.get(input.value.toLowerCase());
    if (!s) continue;
    const parent = nearestContainer(input);
    const [text,kind] = capacityLabel(s.capacity,s.available,s.occupied);
    showMessage(parent,text,kind);
    const existing = s.my_signup === true;
    const blocked = !existing && (data.registration_open === false || !s.can_register_directly);
    input.disabled = blocked;
    if (blocked) {
      input.checked = false;
      input.title = full ? 'Aktivitetens skyttekapacitet er nået' : 'Ingen ledige pladser på skydetiden';
      if (s.my_waitlist) {
        const note = document.createElement('p'); note.className='tp-capacity-note';
        note.textContent='Du står allerede på ventelisten.';
        if (!parent.querySelector('.tp-capacity-note')) parent.append(note);
      } else if (data.allow_waitlist) {
        const note = document.createElement('p'); note.className='tp-capacity-note';
        note.textContent=data.my_registration_status==='registered'?'Brug ventelisteknappen ved skydetiden.':'Venteliste til denne skydetid kræver først en aktiv aktivitetstilmelding.';
        if (!parent.querySelector('.tp-capacity-note')) parent.append(note);
      }
    } else input.title = existing ? 'Din eksisterende reservation er bevaret' : '';
  }
}
async function refresh() {
  if (!eventId) return;
  try {
    state.status = await rpc('registration_capacity_status',{p_event_id:eventId});
    state.error = null; render();document.dispatchEvent(new CustomEvent('teampistol:capacity-updated',{detail:state.status}));
  } catch (error) {
    state.error = error;
    const banner=ensureBanner();banner.hidden=false;
    banner.textContent='Kapacitetsstatus kunne ikke indlæses. Tilmeldingen er ikke ændret. Genindlæs siden og prøv igen.';
  }
}
// The original registration UI builds its checkboxes asynchronously.
// Reapply after the registration module has finished rendering.
let timer;
const observer = new MutationObserver(records => {
  if (!state.status || !records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1 && !n.classList?.contains('tp-capacity')))) return;
  clearTimeout(timer);timer=setTimeout(render,120);
});
observer.observe(document.body,{childList:true,subtree:true});
document.addEventListener('teampistol:registration-updated',()=>refresh());
refresh();
