import { $, sb } from './shared.js';
import { formatDateTime } from './display-dates.js';

async function requestNotice(body) {
  const { data, error } = await sb.functions.invoke('tp-privacy-notice', { body });
  if (error) {
    const details = await error.context?.json?.().catch(() => null);
    throw new Error(details?.error || 'Privatlivsbeskeden kunne ikke behandles. Prøv igen senere.');
  }
  return data;
}

export async function openPrivacyNotice(groupId, athleteId) {
  const dialog = $('privacyNoticeDialog');
  if (dialog.open) return;
  const status = $('privacyNoticeStatus');
  const preview = $('privacyNoticePreview');
  const send = $('privacyNoticeSend');
  const copy = $('privacyNoticeCopy');
  const close = $('privacyNoticeClose');
  const target = { groupId, athleteId };

  status.textContent = 'Henter forhåndsvisning…';
  preview.hidden = send.hidden = copy.hidden = true;
  send.onclick = copy.onclick = null;
  dialog.showModal();
  // Keep the dialog bound to this skytte while a request is in flight.
  let pending = true;
  close.disabled = true;
  const preventCancel = event => {
    if (pending) event.preventDefault();
  };
  dialog.addEventListener('cancel', preventCancel);
  dialog.addEventListener('close', () => dialog.removeEventListener('cancel', preventCancel), { once: true });

  try {
    const notice = await requestNotice({ action: 'preview', ...target });
    $('privacyNoticeRecipient').textContent = notice.recipient || 'Ingen e-mailadresse registreret';
    $('privacyNoticeReply').textContent = notice.replyEmail || 'Ingen gruppe-e-mail registreret';
    $('privacyNoticeSubject').textContent = notice.subject;
    $('privacyNoticeMessage').textContent = notice.message;
    preview.hidden = false;
    status.textContent = notice.sentAt ? 'Afsendt ' + formatDateTime(notice.sentAt)
      : notice.problem || (!notice.canSend ? 'Skytten mangler en gyldig e-mailadresse.' : '');
    send.hidden = !notice.canSend;
    copy.hidden = !notice.canCopy || !!notice.sentAt;
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(notice.message);
        status.textContent = 'Beskeden er kopieret.';
      } catch {
        status.textContent = 'Beskeden kunne ikke kopieres. Du kan markere teksten i forhåndsvisningen.';
      }
    };
    send.onclick = async () => {
      pending = send.disabled = close.disabled = copy.disabled = true;
      status.textContent = 'Sender beskeden…';
      try {
        const { recipient, replyEmail, subject, message } = notice;
        const result = await requestNotice({ action: 'send', ...target, recipient, replyEmail, subject, message });
        status.textContent = 'Afsendt ' + formatDateTime(result.sentAt);
        send.hidden = copy.hidden = true;
      } catch (error) {
        status.textContent = error.message;
      } finally {
        pending = send.disabled = close.disabled = copy.disabled = false;
        close.focus();
      }
    };
  } catch (error) {
    status.textContent = error.message;
  } finally {
    pending = close.disabled = false;
    close.focus();
  }
}
