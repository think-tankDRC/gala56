const galaFormTypes = { ticketForm: 'tickets', nominationForm: 'awards', sponsorForm: 'sponsors' };
const requestedTicket = new URLSearchParams(location.search).get('billet');
const ticketChoice = document.getElementById('ticketChoice');
const ticketOption = ticketChoice && Array.from(ticketChoice.options).find(option => option.value === requestedTicket);

const galaCurrency = new Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'USD', currencyDisplay: 'code' });
const galaDate = new Intl.DateTimeFormat('fr-CD', { dateStyle: 'long', timeZone: 'Africa/Kinshasa' });

const createGalaInvoiceFile = (() => {
  const sheetWidth = 794;
  const sheetHeight = 1123;
  const sheetInset = 56;
  const ink = '#271e24';
  const mutedInk = '#65545f';

  function wrapText(context, text, width) {
    const lines = [];
    let line = '';
    for (const word of text.split(/\s+/u).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (context.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const character of word) {
        if (line && context.measureText(line + character).width > width) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawInvoice(fields) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const right = sheetWidth - sheetInset;
    const contentWidth = right - sheetInset;
    const text = (value, x, y, font, color = ink, align = 'left') => {
      context.font = `${font} system-ui, sans-serif`;
      context.fillStyle = color;
      context.textAlign = align;
      context.fillText(value, x, y);
    };
    const block = (lines, x, y, font, spacing, color) => {
      for (const line of lines) {
        text(line, x, y, font, color);
        y += spacing;
      }
      return y;
    };

    context.font = '700 24px system-ui, sans-serif';
    const recipient = wrapText(context, fields.recipient, contentWidth);
    context.font = '700 20px system-ui, sans-serif';
    const description = wrapText(context, fields.item, 320);
    context.font = '20px system-ui, sans-serif';
    const notice = wrapText(context, fields.message, contentWidth);
    const height = Math.max(sheetHeight,
      700 + recipient.length * 30 + description.length * 26 + notice.length * 28 + (fields.total ? 100 : 0));
    const scale = Math.min(2, Math.sqrt(12000000 / (sheetWidth * height)), 16000 / height);
    canvas.width = Math.floor(sheetWidth * scale);
    canvas.height = Math.floor(height * scale);
    context.scale(canvas.width / sheetWidth, canvas.height / height);
    context.textBaseline = 'top';

    const accent = context.createLinearGradient(0, 0, sheetWidth, 240);
    accent.addColorStop(0, '#53266b');
    accent.addColorStop(.68, '#9b274c');
    accent.addColorStop(1, '#b6383f');
    context.fillStyle = '#fffdf8';
    context.fillRect(0, 0, sheetWidth, height);
    context.fillStyle = accent;
    context.fillRect(0, 0, sheetWidth, 235);

    text(fields.brand.toLocaleUpperCase('fr'), sheetInset, 52, '700 18px', '#ffdf9e');
    text(fields.title, sheetInset, 88, '800 44px', '#fff');
    text(`Référence ${fields.reference}`, sheetInset, 171, '600 18px', '#fff');
    text(fields.date, right, 171, '600 18px', '#fff', 'right');

    text('Destinataire', sheetInset, 276, '17px', mutedInk);
    let y = block(recipient, sheetInset, 303, '700 24px', 30);
    text(fields.status, sheetInset, y + 10, '700 18px', '#6e4210');
    y += 65;

    context.fillStyle = '#efe8ee';
    context.fillRect(sheetInset, y, contentWidth, 52);
    const quantityX = right - 280;
    text('Désignation', sheetInset + 16, y + 16, '700 17px');
    text('Qté', quantityX, y + 16, '700 17px', ink, 'center');
    text('Montant', right - 16, y + 16, '700 17px', ink, 'right');
    y += 70;

    text(fields.quantity, quantityX, y, '16px', ink, 'center');
    text(fields.amount, right - 16, y, '700 16px', ink, 'right');
    y = block(description, sheetInset + 16, y, '700 20px', 26);
    if (fields.unitPrice) {
      text(fields.unitPrice, sheetInset + 16, y, '17px', mutedInk);
      y += 24;
    }
    y += 16;
    context.fillStyle = '#e7dde5';
    context.fillRect(sheetInset, y, contentWidth, 2);
    y += 24;

    if (fields.total) {
      context.fillStyle = accent;
      context.fillRect(sheetInset, y, contentWidth, 56);
      text(fields.totalLabel, sheetInset + 16, y + 17, '600 18px', '#fff');
      text(fields.total, right - 16, y + 15, '700 21px', '#fff', 'right');
      y += 80;
    }
    y = block(notice, sheetInset, y + 14, '20px', 28);
    text(fields.contact, sheetInset, y + 18, '700 18px', '#672653');
    return canvas;
  }

  function invoicePdf(jpeg, width, height) {
    const pageWidth = 595.28;
    const isStandardSheet = height <= width * sheetHeight / sheetWidth + 1;
    const pageHeight = isStandardSheet ? 841.89 : Number((height * pageWidth / width).toFixed(2));
    const imageScale = Math.min(pageWidth / width, pageHeight / height);
    const imageWidth = Number((width * imageScale).toFixed(2));
    const imageHeight = Number((height * imageScale).toFixed(2));
    const left = ((pageWidth - imageWidth) / 2).toFixed(2);
    const paint = `q\n${imageWidth} 0 0 ${imageHeight} ${left} ${(pageHeight - imageHeight).toFixed(2)} cm\n/Invoice Do\nQ\n`;
    const encoder = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let length = 0;

    function append(content) {
      const part = typeof content === 'string' ? encoder.encode(content) : content;
      parts.push(part);
      length += part instanceof Blob ? part.size : part.byteLength;
    }

    function object(...body) {
      const number = offsets.length;
      offsets.push(length);
      append(`${number} 0 obj\n`);
      for (const part of body) append(part);
      append('\nendobj\n');
    }

    // Byte offsets in the cross-reference table include the binary JPEG stream.
    append('%PDF-1.4\n');
    append(new Uint8Array([37, 226, 227, 207, 211, 10]));
    object('<< /Type /Catalog /Pages 2 0 R >>');
    object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /XObject << /Invoice 5 0 R >> >> >>`);
    object(`<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
    object(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`, jpeg, '\nendstream');

    const startXref = length;
    append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, '0')} 00000 n \n`);
    append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  return (fields, format) => {
    const canvas = drawInvoice(fields);
    const image = canvas.toDataURL('image/jpeg', .95);
    const prefix = 'data:image/jpeg;base64,';
    if (!image.startsWith(prefix)) throw new Error('Encodage JPEG indisponible.');
    const bytes = Uint8Array.from(atob(image.slice(prefix.length)), character => character.charCodeAt(0));
    const jpeg = new Blob([bytes], { type: 'image/jpeg' });
    return format === 'pdf' ? invoicePdf(jpeg, canvas.width, canvas.height) : jpeg;
  };
})();

function createGalaConfirmation() {
  const dialog = document.createElement('dialog');
  dialog.className = 'gala-invoice';
  dialog.setAttribute('aria-labelledby', 'gala-invoice-title');
  dialog.innerHTML = `
    <div class="gala-invoice__intro">
      <div>
        <p class="gala-invoice__brand">Les Élites Awards</p>
        <h2 id="gala-invoice-title" data-invoice="title"></h2>
      </div>
      <dl class="gala-invoice__meta">
        <div><dt>Référence du dossier</dt><dd data-invoice="reference"></dd></div>
        <div><dt>Date d’envoi</dt><dd data-invoice="date"></dd></div>
      </dl>
    </div>
    <div class="gala-invoice__body">
      <dl class="gala-invoice__meta gala-invoice__recipient">
        <div><dt>Destinataire</dt><dd data-invoice="recipient"></dd></div>
        <div><dt>Statut</dt><dd class="gala-invoice__status">En attente de validation</dd></div>
      </dl>
      <table class="gala-invoice__items">
        <thead><tr><th scope="col">Désignation</th><th scope="col">Qté</th><th scope="col">Montant</th></tr></thead>
        <tbody><tr>
          <td><strong data-invoice="item"></strong><small data-invoice="unitPrice"></small></td>
          <td data-invoice="quantity"></td><td data-invoice="amount"></td>
        </tr></tbody>
      </table>
      <div class="gala-invoice__total" data-invoice-total>
        <span>Total à régler après validation</span><strong data-invoice="total"></strong>
      </div>
      <p class="gala-invoice__notice" data-invoice="message"></p>
      <p class="gala-invoice__contact">Think Tank RDC Stratégie · <a href="tel:+243831176196">+243 831 176 196</a></p>
      <p class="gala-invoice__download-status" role="status"></p>
      <form class="gala-invoice__actions" method="dialog">
        <a class="btn outline" href="#" download data-invoice-download="pdf">Télécharger le PDF</a>
        <a class="btn outline" href="#" download data-invoice-download="jpeg">Télécharger le JPEG</a>
        <button class="btn gold" autofocus>Fermer</button>
      </form>
    </div>`;

  const downloadStatus = dialog.querySelector('.gala-invoice__download-status');
  for (const link of dialog.querySelectorAll('[data-invoice-download]')) {
    link.addEventListener('click', event => {
      downloadStatus.textContent = '';
      if (link.getAttribute('href') !== '#') return;
      const fields = Object.fromEntries(Array.from(dialog.querySelectorAll('[data-invoice]'),
        field => [field.dataset.invoice, field.textContent]));
      fields.contact = dialog.querySelector('.gala-invoice__contact').textContent;
      fields.status = dialog.querySelector('.gala-invoice__status').textContent;
      fields.brand = dialog.querySelector('.gala-invoice__brand').textContent;
      fields.totalLabel = dialog.querySelector('[data-invoice-total] span').textContent;
      try {
        const format = link.dataset.invoiceDownload;
        const file = createGalaInvoiceFile(fields, format);
        link.href = URL.createObjectURL(file);
        link.download = `Elites-Awards-${fields.reference}.${format}`;
      } catch {
        event.preventDefault();
        downloadStatus.textContent = 'Le téléchargement a échoué. Réessayez.';
      }
    });
  }
  document.body.append(dialog);
  return dialog;
}

function fillGalaConfirmation(dialog, { type, data, reference, submittedAt, price, inKind }) {
  const isTicket = type === 'tickets';
  const isNomination = type === 'awards';
  const quantity = isTicket ? Number(data.qty) : 1;
  const total = price === undefined ? '' : galaCurrency.format(price * quantity);
  const fields = {
    title: isTicket ? 'Facture pro forma' : isNomination ? 'Accusé de réception' : 'Récapitulatif du partenariat',
    reference,
    date: galaDate.format(submittedAt),
    recipient: (data.name || data.candidate || data.company).trim(),
    item: isTicket ? `Billet ${data.ticket}` : isNomination ? data.category : data.package,
    unitPrice: isTicket && total ? `${galaCurrency.format(price)} / unité` : '',
    quantity: isNomination ? '—' : quantity,
    amount: inKind ? 'En nature' : total || (isNomination ? '—' : 'À confirmer'),
    total,
    message: isNomination
      ? 'L’équipe organisatrice vous contactera pour valider votre candidature et vous informer des prochaines étapes.'
      : isTicket
        ? 'L’équipe organisatrice vous contactera pour valider votre inscription et vous communiquer les modalités de paiement.'
        : 'L’équipe organisatrice vous contactera pour valider votre demande de partenariat et vous communiquer les modalités de règlement.'
  };

  for (const field of dialog.querySelectorAll('[data-invoice]')) {
    field.textContent = fields[field.dataset.invoice];
  }
  dialog.querySelector('[data-invoice-total]').hidden = !total;
  dialog.querySelector('.gala-invoice__download-status').textContent = '';
  for (const link of dialog.querySelectorAll('[data-invoice-download]')) {
    if (link.protocol === 'blob:') URL.revokeObjectURL(link.href);
    link.setAttribute('href', '#');
  }
}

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

  const type = galaFormTypes[form.id];
  let attempt;
  let confirmation;
  let reopen;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (send.disabled) return;
    send.disabled = true;
    saveDraft.disabled = true;
    showStatus('Envoi du dossier en cours…');
    let submitted;
    try {
      const data = Object.fromEntries(new FormData(form));
      const choice = form.elements.namedItem(type === 'tickets' ? 'ticket' : 'package')?.selectedOptions[0];
      const fingerprint = JSON.stringify(data);
      if (attempt?.fingerprint !== fingerprint) attempt = { id: crypto.randomUUID(), fingerprint };
      const client = await window.getGalaSupabase();
      const { error } = await client.rpc('gala_submit', { p_id: attempt.id, p_type: type, p_data: data });
      if (error) throw error;
      const reference = attempt.id.replaceAll('-', '').slice(0, 12).toUpperCase();
      submitted = {
        type, data, reference, submittedAt: new Date(),
        price: choice?.hasAttribute('data-price') ? Number(choice.dataset.price) : undefined,
        inKind: choice?.hasAttribute('data-in-kind')
      };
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

    if (submitted) {
      if (!confirmation) {
        confirmation = createGalaConfirmation();
        reopen = document.createElement('button');
        reopen.type = 'button';
        reopen.className = 'btn outline gala-invoice__reopen';
        reopen.textContent = type === 'tickets' ? 'Voir la facture' : 'Voir le récapitulatif';
        reopen.addEventListener('click', () => confirmation.showModal());
        confirmation.addEventListener('close', () => reopen.focus());
        status.after(reopen);
      }
      fillGalaConfirmation(confirmation, submitted);
      confirmation.showModal();
    }
  });
  send.disabled = !canSend;
}
