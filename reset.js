import {sb} from './shared.js';

const $ = id => document.getElementById(id);
let recoverySessionReady = false;

function showError(message) {
  $('intro').textContent = message;
  $('passwordForm').hidden = true;
}

const { data: listener } = sb.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) {
    recoverySessionReady = true;
    $('intro').textContent = 'Vælg en ny adgangskode. Brug mindst 10 tegn.';
    $('passwordForm').hidden = false;
  }
  if (event === 'SIGNED_OUT') {
    recoverySessionReady = false;
  }
});

window.addEventListener('pagehide', () => listener.subscription.unsubscribe(), { once: true });

$('passwordForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('savePassword');
  const password = $('newPassword').value;
  const confirmation = $('confirmPassword').value;
  $('status').textContent = '';
  if (!recoverySessionReady) {
    showError('Nulstillingssessionen er ikke gyldig. Gå tilbage til login og anmod om et nyt link.');
    return;
  }
  if (password.length < 10) {
    $('status').textContent = 'Adgangskoden skal være mindst 10 tegn.';
    return;
  }
  if (password !== confirmation) {
    $('status').textContent = 'Adgangskoderne er ikke ens.';
    return;
  }
  button.disabled = true;
  try {
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
    $('passwordForm').hidden = true;
    $('intro').textContent = 'Din adgangskode er ændret. Du kan nu logge ind med den nye adgangskode.';
    $('status').textContent = 'Adgangskoden er gemt.';
    $('newPassword').value = '';
    $('confirmPassword').value = '';
    await sb.auth.signOut();
  } catch (error) {
    $('status').textContent = 'Adgangskoden kunne ikke gemmes. Anmod om et nyt nulstillingslink og prøv igen.';
  } finally {
    button.disabled = false;
  }
});

// Supabase JS v2 emits PASSWORD_RECOVERY after it processes the recovery link.
// If no recovery event arrives, do not expose the password form.
setTimeout(() => {
  if (!recoverySessionReady) {
    showError('Linket er udløbet, allerede brugt eller ugyldigt. Gå tilbage til login og anmod om et nyt nulstillingslink.');
  }
}, 5000);
