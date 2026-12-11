import { sb, db, elem } from './shared.js';

const pages = [
  ['Forside', 'dashboard.html'],
  ['Min profil', 'index.html'],
  ['Statistik', 'statistics.html'],
  ['Atletaftaler', 'agreements.html'],
  ['Aktiviteter', 'events.html'],
  ['Notifikationer', 'notifications.html']
];
const activityPages = new Set([
  'documents.html', 'practical.html', 'registration.html', 'session-participants.html',
  'sessions.html', 'transport.html'
]);
const page = location.pathname.split('/').pop() || 'index.html';
const section = page.startsWith('event-') || page === 'event.html' || activityPages.has(page)
  ? 'events.html'
  : page;

const header = document.querySelector('.site-header');
const nav = elem('nav', null, 'site-links');
nav.setAttribute('aria-label', 'Hovedmenu');
for (const [label, href] of pages) {
  const link = elem('a', label);
  link.href = href;
  if (section === href) link.setAttribute('aria-current', page === href ? 'page' : 'location');
  nav.append(link);
}

const account = elem('div', null, 'site-account');
const profile = elem('a', '👤', 'site-avatar');
profile.href = 'index.html';
profile.setAttribute('aria-label', 'Min profil');
const logout = elem('button', 'Log ud');
logout.type = 'button';
const status = elem('p', null, 'site-nav-status');
status.setAttribute('role', 'status');
status.hidden = true;
logout.addEventListener('click', async () => {
  logout.disabled = true;
  status.hidden = true;
  try {
    const { error } = await sb.auth.signOut();
    if (error) throw error;
    location.assign('dashboard.html');
  } catch {
    status.textContent = 'Du kunne ikke logges ud. Prøv igen.';
    status.hidden = false;
    logout.disabled = false;
  }
});
account.append(profile, logout);
header.append(nav, account, status);

let checkedUser = null;
sb.auth.onAuthStateChange((_event, session) => {
  const userId = session?.user?.id ?? null;
  header.toggleAttribute('data-signed-in', Boolean(userId) && page !== 'reset.html');
  if (!userId) {
    checkedUser = null;
    return;
  }
  if (page === 'index.html' || page === 'reset.html' || checkedUser === userId) return;
  checkedUser = userId;
  // Run the RPC outside Supabase's auth callback.
  setTimeout(async () => {
    try {
      const { data, error } = await db.rpc('my_profile_setup');
      if (error) throw error;
      if (checkedUser === userId && data?.[0]?.required) location.replace('index.html?setup=1');
    } catch (error) {
      if (checkedUser === userId) checkedUser = null;
      console.warn('Profilopsætning kunne ikke kontrolleres:', error.message);
    }
  }, 0);
});
