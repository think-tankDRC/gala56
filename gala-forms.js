const galaFormTypes = { ticketForm: 'tickets', nominationForm: 'awards', sponsorForm: 'sponsors' };
const requestedTicket = new URLSearchParams(location.search).get('billet');
const ticketChoice = document.getElementById('ticketChoice');
const ticketOption = ticketChoice && Array.from(ticketChoice.options).find(option => option.value === requestedTicket);

if (ticketOption) {
  ticketOption.defaultSelected = true;
  ticketOption.selected = true;
}

for (const form of document.querySelectorAll('form[data-draft-status]')) {
  const status = document.getElementById(form.dataset.draftStatus);
  const send = form.querySelector('button[type="submit"]');
  const saveDraft = form.querySelector('[data-save-draft]');
  const canSend = Boolean(window.getGalaSupabase);
  const unavailable = 'Les inscriptions en ligne sont temporairement indisponibles.';

  if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    window.addEventListener('pageshow', () => form.reset(), { once: true });
  }

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
    status.classList.add('show');
  }

  saveDraft.addEventListener('click', () => {
    if (!form.reportValidity()) return;
    try {
      localStorage.setItem('elites_draft_' + form.id, JSON.stringify(Object.fromEntries(new FormData(form))));
      showStatus(canSend
        ? 'Brouillon enregistré sur cet appareil. Pour transmettre votre dossier, utilisez « Envoyer le dossier ».'
        : 'Brouillon enregistré sur cet appareil. ' + unavailable);
    } catch {
      showStatus('L’enregistrement du brouillon a échoué. Réessayez.', true);
    }
  });
  saveDraft.disabled = false;

  if (!canSend) showStatus(unavailable, true);

  let attempt;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (send.disabled) return;
    send.disabled = true;
    saveDraft.disabled = true;
    showStatus('Envoi du dossier en cours…');
    try {
      const data = Object.fromEntries(new FormData(form));
      const fingerprint = JSON.stringify(data);
      if (attempt?.fingerprint !== fingerprint) attempt = { id: crypto.randomUUID(), fingerprint };
      const client = await window.getGalaSupabase();
      const { error } = await client.rpc('gala_submit', { p_id: attempt.id, p_type: galaFormTypes[form.id], p_data: data });
      if (error) throw error;
      const reference = attempt.id.replaceAll('-', '').slice(0, 12).toUpperCase();
      form.reset();
      attempt = undefined;
      showStatus(`Dossier envoyé à l’organisation. Statut : en attente. Référence : ${reference}.`);
    } catch (error) {
      if (error?.code === '22023') {
        showStatus('Vérifiez les champs de votre formulaire avant de renvoyer le dossier.', true);
      } else if (['PGRST202', '42501'].includes(error?.code)) {
        showStatus(unavailable, true);
      } else {
        showStatus('L’envoi a échoué. Votre saisie est toujours disponible. Réessayez.', true);
      }
    } finally {
      send.disabled = false;
      saveDraft.disabled = false;
    }
  });
  send.disabled = !canSend;
}
