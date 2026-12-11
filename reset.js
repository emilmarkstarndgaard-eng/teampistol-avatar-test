
import { sb } from './shared.js';

const $ = id => document.getElementById(id);

let recoverySessionReady = false;
let flowType = new URLSearchParams(location.hash.slice(1)).get('type');

function showError(message) {
  $('intro').textContent = message;
  $('passwordForm').hidden = true;
}

function showPasswordForm(message) {
  recoverySessionReady = true;
  $('intro').textContent = message;
  $('passwordForm').hidden = false;
}

const { data: listener } = sb.auth.onAuthStateChange(
  (event, session) => {
    if (!session) return;

    if (event === 'PASSWORD_RECOVERY') {
      flowType = 'recovery';
      showPasswordForm(
        'Vælg en ny adgangskode. Brug mindst 10 tegn.'
      );
      return;
    }

    if (event === 'SIGNED_IN' && flowType === 'invite') {
      showPasswordForm(
        'Velkommen til Team Pistol. Vælg din adgangskode for at aktivere din konto.'
      );
    }
  }
);

window.addEventListener('pagehide', () => {
  listener.subscription.unsubscribe();
}, { once: true });

$('passwordForm').addEventListener('submit', async event => {
  event.preventDefault();

  const button = $('savePassword');
  const password = $('newPassword').value;
  const confirmation = $('confirmPassword').value;

  $('status').textContent = '';

  if (!recoverySessionReady) {
    showError(
      'Der er ikke en gyldig invitation eller nulstillingssession. Anmod om et nyt link.'
    );
    return;
  }

  if (password.length < 10) {
    $('status').textContent =
      'Adgangskoden skal være mindst 10 tegn.';
    return;
  }

  if (password !== confirmation) {
    $('status').textContent =
      'Adgangskoderne er ikke ens.';
    return;
  }

  button.disabled = true;

  try {
    const { error } = await sb.auth.updateUser({ password });

    if (error) throw error;

    recoverySessionReady = false;
    clearTimeout(linkTimeout);
    if (flowType === 'invite') {
      location.replace('index.html?setup=1');
      return;
    }

    $('passwordForm').hidden = true;
    $('intro').textContent =
      'Din adgangskode er oprettet. Du kan nu logge ind på Team Pistol.';
    $('status').textContent =
      'Adgangskoden er gemt.';

    $('newPassword').value = '';
    $('confirmPassword').value = '';

    await sb.auth.signOut();

  } catch (error) {
    $('status').textContent =
      'Adgangskoden kunne ikke gemmes. Anmod om et nyt link og prøv igen.';
  } finally {
    button.disabled = false;
  }
});

const linkTimeout = setTimeout(() => {
  if (!recoverySessionReady) {
    showError(
      'Linket er udløbet, allerede brugt eller ugyldigt. Gå tilbage til login og anmod om et nyt link.'
    );
  }
}, 5000);
