const types = {
  tickets: {
    label: 'Billetterie', hash: '#billetterie', className: 'ticket', form: 'ticketForm', history: 'elites_tickets',
    name: 'name', detail: 'ticket', href: 'index.html#formulaires',
    fields: { org: 'Organisation', qty: 'Quantité', payment: 'Mode de paiement', email: 'E-mail', phone: 'Téléphone' }
  },
  awards: {
    label: 'Nominations', hash: '#nominations', className: 'award', form: 'nominationForm', history: 'elites_nominations',
    name: 'candidate', detail: 'category', href: 'nomine.html#candidature',
    fields: { role: 'Organisation / fonction', email: 'E-mail', phone: 'Téléphone', bio: 'Parcours', reason: 'Motivation', link: 'Portfolio' }
  },
  sponsors: {
    label: 'Sponsors', hash: '#sponsors', className: 'sponsor', form: 'sponsorForm', history: 'elites_sponsors',
    name: 'company', detail: 'package', href: 'sponsors.html#demande-sponsor',
    fields: { contact: 'Contact', email: 'E-mail', phone: 'Téléphone', message: 'Proposition' }
  }
};

const statuses = { draft: 'Brouillon', confirmed: 'Confirmé', approved: 'Approuvé', pending: 'En attente', review: 'En cours d’examen', declined: 'Refusé' };
const examples = [
  { type: 'tickets', name: 'Sarah Mbuyi', detail: 'Billet VIP', status: 'confirmed' },
  { type: 'awards', name: 'David Ilunga', detail: 'Prix de la Révélation Musicale', status: 'review' },
  { type: 'sponsors', name: 'Studio Horizon', detail: 'Partenaire Or', status: 'pending' },
  { type: 'tickets', name: 'Naomi Kabasele', detail: 'Table 8 pers.', status: 'pending' },
  { type: 'awards', name: 'Patrick Mbenza', detail: 'Prix de la littérature', status: 'review' },
  { type: 'tickets', name: 'Jessica Kalala', detail: 'Billet Standard', status: 'confirmed' },
  { type: 'sponsors', name: 'Atelier Kin', detail: 'Partenaire Média', status: 'confirmed' }
];

const search = document.querySelector('#search');
const statusFilter = document.querySelector('#status-filter');
const sourceToggle = document.querySelector('#source-toggle');
const exportButton = document.querySelector('#export');
const rows = document.querySelector('#rows');
const dialog = document.querySelector('#detail');
const newMenu = document.querySelector('.new-menu');
const sectionLinks = document.querySelectorAll('[data-section]');
const cloudToggle = document.querySelector('#cloud-toggle');
const adminAccess = document.querySelector('#admin-access');
const adminLogin = document.querySelector('#admin-login');
const adminLogout = document.querySelector('#admin-logout');
const adminNotice = document.querySelector('#admin-notice');
const editForm = document.querySelector('#edit-dossier');
const editFields = document.querySelector('#edit-fields');
const editNotice = document.querySelector('#edit-notice');
const detailFields = document.querySelector('#detail-fields');
const editDraft = document.querySelector('#edit-draft');
const editSubmit = editForm.querySelector('button[type="submit"]');
const deleteFromDetail = document.querySelector('#delete-from-detail');
const deleteDialog = document.querySelector('#delete-dialog');
const deleteForm = document.querySelector('#delete-form');
const deleteSubmit = deleteForm.querySelector('button[type="submit"]');
const deleteCancel = document.querySelector('#delete-cancel');
const deleteNotice = document.querySelector('#delete-notice');

let localRecords = readLocalRecords();
let demo = localRecords.length === 0;
let visibleRecords = [];
let cloudMode = Boolean(window.getGalaSupabase);
let cloudRecords = [];
let cloudRequest = 0;
let cloudNotice = '';
let publicChoices = null;
let isAdmin = false;
let adminUserId = null;
let authRequest = 0;
let editingRecord = null;
let detailRecord = null;
let deletingRecord = null;
let pendingDeletionId = null;

const dossierStatuses = Object.keys(statuses).filter(status => status !== 'draft');
const detailLabels = { tickets: 'Type de billet', awards: 'Catégorie', sponsors: 'Type de partenariat' };
const nameLabels = { tickets: 'Nom complet', awards: 'Nom du candidat', sponsors: 'Entreprise / Organisation' };
const optionalFields = new Set(['org', 'role', 'link', 'message']);

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function readLocalRecords() {
  const records = [];
  for (const [type, config] of Object.entries(types)) {
    const draft = readStored('elites_draft_' + config.form);
    const history = readStored(config.history);
    const entries = [draft, ...(Array.isArray(history) ? history : [])];
    for (const [index, data] of entries.entries()) {
      const name = data?.[config.name];
      if (typeof name !== 'string' || !name.trim()) continue;
      const editable = index === 0;
      const detail = data[config.detail];
      const status = editable ? 'draft' : Object.hasOwn(statuses, data.status) ? data.status : 'pending';
      records.push({ type, name: name.trim(), detail: typeof detail === 'string' ? detail : '', status, data, editable });
    }
  }
  return records;
}

function normalize(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr');
}

function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}

function actionButton(label, callback, style = 'light') {
  const button = element('button', label, 'button button-' + style);
  button.type = 'button';
  button.addEventListener('click', callback);
  return button;
}

function nameWithDelete(record, name) {
  const remove = actionButton('Supprimer', () => {
    if (!record.isPublic) {
      confirmDeletion(record);
      return;
    }
    pendingDeletionId = record.id;
    adminAccess.hidden = false;
    adminAccess.open = true;
    showAdminNotice('Connectez-vous en tant qu’organisateur pour continuer la suppression.');
    adminLogin.querySelector('input[name="email"]').focus();
  }, 'danger');
  remove.classList.add('person-delete');
  remove.setAttribute('aria-label', `Supprimer le dossier de ${record.name || record.reference}`);
  if (record.isPublic) remove.title = 'Connexion organisateur requise';
  const nameActions = element('div', '', 'person-with-actions');
  nameActions.append(name, remove);
  return nameActions;
}

function renderRow(record) {
  const config = types[record.type];
  const row = element('tr');
  if (record.isPublic) {
    const actions = element('td', '', 'row-action');
    actions.append(actionButton('Modifier', () => showDetail(record, true)));
    const nameCell = element('td');
    nameCell.append(nameWithDelete(record, element('span', record.name || '—')));
    row.append(nameCell, element('td', record.reference),
      element('td', record.phone || '—', 'phone-number'), element('td', config.label),
      element('td', record.detail || '—'), actions);
    return row;
  }
  const statusCell = element('td');
  statusCell.append(element('span', statuses[record.status], 'badge ' + record.status));
  if (cloudMode && !isAdmin) {
    row.append(element('td', config.label), element('td', String(record.total)), statusCell);
    return row;
  }
  const initials = record.name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('fr');
  const avatar = element('span', initials, 'avatar ' + config.className);
  avatar.setAttribute('aria-hidden', 'true');
  const person = element('div', '', 'person');
  person.append(avatar, element('span', record.name));
  const nameCell = element('td');
  nameCell.append(person);
  const actionCell = element('td', '', 'row-action');
  const actions = element('div', '', 'dossier-actions');
  actions.append(actionButton('Voir les détails', () => showDetail(record)));
  if (isAdmin && record.id) {
    actions.append(actionButton('Modifier', () => showDetail(record, true)));
    nameCell.replaceChildren(nameWithDelete(record, person));
  }
  actionCell.append(actions);
  row.append(nameCell, element('td', record.data?.phone || '—', 'phone-number'),
    element('td', config.label), element('td', record.detail || '—'), statusCell, actionCell);
  return row;
}

function showDetail(record, editing = false) {
  const config = types[record.type];
  const fields = [['Type', config.label], [detailLabels[record.type], record.detail], ['Statut', statuses[record.status]]];
  for (const [key, label] of Object.entries(config.fields)) {
    fields.push([label, record.data?.[key]]);
  }
  document.querySelector('#detail-title').textContent = record.name || record.reference;
  detailFields.replaceChildren(...fields.flatMap(([label, value]) =>
    typeof value === 'string' && value.trim() ? [element('dt', label), element('dd', value)] : []
  ));
  editDraft.hidden = editing || !record.editable;
  editDraft.href = config.href;
  detailRecord = record;
  deleteFromDetail.hidden = editing || !isAdmin || !record.id || record.isPublic;
  detailFields.hidden = editing;
  editForm.hidden = !editing;
  editingRecord = editing ? record : null;
  if (editing) {
    if (record.isPublic) fillPublicEditor(record);
    else fillEditor(record);
  }
  dialog.showModal();
}

function fillEditor(record) {
  const config = types[record.type];
  const fields = { [config.name]: nameLabels[record.type], [config.detail]: detailLabels[record.type], ...config.fields };
  const controls = Object.entries(fields).map(([key, label]) => {
    const wrapper = element('label', label);
    const field = element(key === 'ticket' ? 'select' : ['bio', 'reason', 'message'].includes(key) ? 'textarea' : 'input');
    field.name = key;
    if (field.tagName === 'INPUT') field.type = key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text';
    if (key === 'ticket') field.append(...['Standard', 'VIP', 'Table 8 pers.'].map(value => new Option(value, value)));
    field.required = !optionalFields.has(key);
    field.maxLength = key === 'email' ? 254 : 10000;
    field.value = record.data?.[key] ?? '';
    wrapper.append(field);
    return wrapper;
  });
  const status = element('select');
  status.name = 'status';
  status.append(...dossierStatuses.map(value => new Option(statuses[value], value)));
  status.value = record.status;
  const label = element('label', 'Statut');
  label.append(status);
  editFields.replaceChildren(...controls, label);
  editNotice.textContent = '';
}

function fillPublicEditor(record) {
  const choice = element('select');
  choice.name = 'choice';
  choice.required = true;
  choice.append(new Option('Sélectionner', ''), ...publicChoices[record.type].map(value => new Option(value, value)));
  choice.value = record.choice ?? '';
  const label = element('label', detailLabels[record.type]);
  label.append(choice);
  editFields.replaceChildren(label);
  if (record.type === 'tickets') {
    const quantity = element('input');
    quantity.type = 'number';
    quantity.name = 'quantity';
    quantity.min = '1';
    quantity.max = '999999999';
    quantity.required = true;
    quantity.value = record.quantity ?? '';
    const quantityLabel = element('label', 'Quantité');
    quantityLabel.append(quantity);
    editFields.append(quantityLabel);
  }
  editNotice.textContent = '';
}

function render() {
  const publicView = cloudMode && !isAdmin && publicChoices !== null;
  const summaryMode = cloudMode && !isAdmin && !publicView;
  const records = cloudMode ? cloudRecords : demo ? examples : localRecords;
  const section = Object.keys(types).find(type => types[type].hash === location.hash) || 'all';
  const sectionRecords = records.filter(record => section === 'all' || record.type === section);
  const previousStatus = statusFilter.value;
  const availableStatuses = new Set(sectionRecords.map(record => record.status).filter(Boolean));
  statusFilter.replaceChildren(new Option('Tous les statuts', ''), ...Array.from(availableStatuses, status => new Option(statuses[status], status)));
  statusFilter.value = availableStatuses.has(previousStatus) ? previousStatus : '';
  const query = normalize(search.value.trim());
  visibleRecords = sectionRecords.filter(record => {
    const values = [record.name, record.reference, record.phone ?? record.data?.phone,
      types[record.type].label, record.detail, statuses[record.status]];
    return (!statusFilter.value || record.status === statusFilter.value) && normalize(values.join(' ')).includes(query);
  });

  for (const link of sectionLinks) {
    if (link.dataset.section === section) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.querySelector('#breadcrumb').textContent = types[section]?.label || 'Vue d’ensemble';
  const note = document.querySelector('#source-note');
  note.textContent = publicView ? 'Tout visiteur peut modifier les choix indiqués ici. Ouvrez « Connexion organisateur » pour supprimer un dossier.'
    : summaryMode ? 'Totaux des dossiers transmis à l’organisation. Ouvrez « Connexion organisateur » pour gérer les dossiers.'
    : !cloudMode && demo ? 'Données fictives de démonstration.' : '';
  note.hidden = !note.textContent;
  sourceToggle.setAttribute('aria-pressed', String(!cloudMode && demo));
  cloudToggle.setAttribute('aria-pressed', String(cloudMode));
  const nameColumn = document.querySelector('#name-column');
  nameColumn.hidden = summaryMode;
  nameColumn.textContent = publicView ? 'Nom' : 'Nom / Organisation';
  document.querySelector('#reference-column').hidden = !publicView;
  document.querySelector('#phone-column').hidden = summaryMode;
  document.querySelector('#status-column').hidden = publicView;
  document.querySelector('#status-control').hidden = publicView;
  document.querySelector('#action-column').hidden = summaryMode;
  document.querySelector('#detail-column').textContent = summaryMode ? 'Nombre de dossiers' : 'Détail';
  document.querySelector('.table-scroll').classList.toggle('summary-table', summaryMode);
  for (const type of Object.keys(types)) {
    document.querySelector('#count-' + type).textContent = records.reduce((total, record) =>
      record.type === type ? total + (record.total ?? 1) : total, 0);
  }

  rows.replaceChildren(...visibleRecords.map(renderRow));
  if (visibleRecords.length === 0) {
    const row = rows.insertRow();
    const cell = row.insertCell();
    cell.colSpan = summaryMode ? 3 : 6;
    cell.className = 'empty';
    cell.textContent = cloudNotice && cloudMode ? cloudNotice
      : sectionRecords.length ? 'Aucun dossier ne correspond à vos filtres.' : 'Aucun dossier enregistré dans cette rubrique.';
  }
  const count = visibleRecords.reduce((total, record) => total + (record.total ?? 1), 0);
  document.querySelector('#result-count').textContent = `${count} dossier${count > 1 ? 's' : ''}`;
  exportButton.disabled = count === 0;
}

async function loadCloud() {
  const request = ++cloudRequest;
  const admin = isAdmin;
  cloudRecords = [];
  publicChoices = null;
  cloudNotice = 'Chargement des dossiers…';
  render();
  try {
    const client = await window.getGalaSupabase();
    if (request !== cloudRequest) return;
    const result = admin ? { data: await listDossiers(client, request) } : await loadPublicDossiers(client, request);
    if (request !== cloudRequest) return;
    cloudRecords = result.data;
    publicChoices = result.choices ?? null;
    cloudNotice = '';
  } catch {
    if (request !== cloudRequest) return;
    cloudNotice = 'Impossible de charger les dossiers.';
  }
  render();
  if (admin && pendingDeletionId && !cloudNotice) {
    const record = cloudRecords.find(record => record.id === pendingDeletionId);
    pendingDeletionId = null;
    if (record) confirmDeletion(record);
    else showAdminNotice('Ce dossier n’est plus disponible.');
  }
}

async function loadPublicDossiers(client, request) {
  const { data: choices, error } = await client.rpc('gala_public_choices');
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    const summary = await client.rpc('gala_public_summary');
    if (summary.error) throw summary.error;
    return { data: summary.data.map(({ type, status, total }) => ({ type, status, total: Number(total) })) };
  }
  if (error) throw error;
  const records = [];
  while (request === cloudRequest) {
    const page = await client.rpc('gala_public_dossiers', { p_offset: records.length });
    if (page.error) throw page.error;
    if (!page.data.length) break;
    records.push(...page.data.map(({ id, type, choice, quantity, updated_at, display_name, phone }) => ({
      id, type, choice, quantity, updatedAt: updated_at, isPublic: true,
      reference: id.replaceAll('-', '').slice(0, 12).toUpperCase(),
      name: display_name, phone,
      detail: quantity == null ? choice || '' : `${choice || 'Billet'} × ${quantity}`
    })));
  }
  return { data: records, choices };
}

async function listDossiers(client, request) {
  const records = [];
  const pageSize = 200;
  while (request === cloudRequest) {
    const { data, error } = await client.from('gala_dossiers')
      .select('id, type, data, status, updated_at')
      .order('created_at', { ascending: false }).order('id')
      .range(records.length, records.length + pageSize - 1);
    if (error) throw error;
    if (!data.length) break;
    records.push(...data.map(({ id, type, data, status, updated_at }) => {
      const config = types[type];
      return {
        id, type, data, status, updatedAt: updated_at,
        name: data[config.name]?.trim() || 'Dossier sans nom',
        detail: data[config.detail] || ''
      };
    }));
  }
  return records;
}

function showAdminNotice(message = '') {
  adminNotice.textContent = message;
  adminNotice.hidden = !message;
}

function setAdminAccess(allowed) {
  isAdmin = allowed;
  if (!allowed) adminUserId = null;
  adminAccess.hidden = allowed;
  adminLogout.hidden = !allowed;
  if (allowed) adminAccess.open = false;
  if (!allowed) {
    pendingDeletionId = null;
    deletingRecord = null;
    if (deleteDialog.open) deleteDialog.close();
    if (dialog.open) dialog.close();
    clearDialog();
  }
  if (cloudMode) loadCloud();
}

async function verifyAdmin(client, session) {
  if (!session) return;
  const request = ++authRequest;
  try {
    const { data, error } = await client.rpc('gala_is_admin');
    if (request !== authRequest) return;
    if (error) throw error;
    if (!data) {
      showAdminNotice('Ce compte n’a pas accès aux dossiers de l’organisation.');
      return;
    }
    showAdminNotice();
    adminUserId = session.user.id;
    cloudMode = true;
    setAdminAccess(true);
  } catch {
    if (request !== authRequest) return;
    showAdminNotice('Impossible de vérifier l’accès organisateur dans Supabase.');
  }
}

async function initializeAdmin() {
  try {
    const client = await window.getGalaSupabase();
    client.auth.onAuthStateChange((event, session) => {
      const accountChanged = event === 'SIGNED_IN' && isAdmin && session?.user.id !== adminUserId;
      if (event !== 'SIGNED_OUT' && !accountChanged) return;
      authRequest++;
      if (isAdmin) setAdminAccess(false);
    });
    const { data } = await client.auth.getSession();
    await verifyAdmin(client, data?.session);
  } catch {
    showAdminNotice('La connexion organisateur est momentanément indisponible.');
  }
}

adminLogin.addEventListener('submit', async event => {
  event.preventDefault();
  const button = adminLogin.querySelector('button[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  showAdminNotice();
  try {
    const credentials = Object.fromEntries(new FormData(adminLogin));
    const client = await window.getGalaSupabase();
    const { data, error } = await client.auth.signInWithPassword(credentials);
    if (error) throw error;
    await verifyAdmin(client, data.session);
  } catch {
    showAdminNotice('Connexion impossible. Vérifiez l’adresse e-mail et le mot de passe.');
  } finally {
    adminLogin.reset();
    button.disabled = false;
  }
});

adminLogout.addEventListener('click', async () => {
  authRequest++;
  showAdminNotice();
  setAdminAccess(false);
  try {
    const client = await window.getGalaSupabase();
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
  } catch {
    showAdminNotice('La déconnexion a échoué. Réessayez.');
    adminLogout.hidden = false;
  }
});

function clearDialog() {
  if (dialog.open) return;
  editingRecord = null;
  detailRecord = null;
  detailFields.replaceChildren();
  editFields.replaceChildren();
  editNotice.textContent = '';
  document.querySelector('#detail-title').textContent = 'Dossier';
}

dialog.addEventListener('close', clearDialog);

editForm.addEventListener('submit', async event => {
  event.preventDefault();
  const record = editingRecord;
  if (!record || (!record.isPublic && !isAdmin) || editSubmit.disabled) return;
  editSubmit.disabled = true;
  editNotice.textContent = '';
  try {
    const fields = Object.fromEntries(new FormData(editForm));
    const client = await window.getGalaSupabase();
    const version = { p_id: record.id, p_updated_at: record.updatedAt };
    let result;
    if (record.isPublic) {
      result = await client.rpc('gala_public_update', {
        ...version, p_choice: fields.choice, p_quantity: record.type === 'tickets' ? Number(fields.quantity) : null
      });
    } else {
      const { status, ...data } = fields;
      result = await client.rpc('gala_admin_update', { ...version, p_status: status, p_data: data });
    }
    if (result.error) throw result.error;
    if (!isAdmin && !record.isPublic) return;
    if (editingRecord === record && dialog.open) dialog.close();
    showAdminNotice(result.data ? 'Dossier modifié.' : 'Ce dossier a changé. Ouvrez-le à nouveau avant de le modifier.');
    if (cloudMode) await loadCloud();
  } catch (error) {
    if (editingRecord === record) editNotice.textContent = error?.code === '22023'
      ? 'Vérifiez les informations du dossier.' : 'Impossible d’enregistrer les modifications.';
  } finally {
    editSubmit.disabled = false;
  }
});

function confirmDeletion(record) {
  if (!isAdmin || !record?.id || record.isPublic || deleteSubmit.disabled || deleteDialog.open) return;
  deletingRecord = record;
  document.querySelector('#delete-description').textContent = `Le dossier de « ${record.name} » sera supprimé définitivement.`;
  deleteNotice.textContent = '';
  deleteDialog.showModal();
}

deleteFromDetail.addEventListener('click', () => confirmDeletion(detailRecord));
deleteCancel.addEventListener('click', () => deleteDialog.close());
deleteDialog.addEventListener('cancel', event => {
  if (deleteSubmit.disabled) event.preventDefault();
});
deleteDialog.addEventListener('close', () => {
  if (!deleteDialog.open) deletingRecord = null;
});

deleteForm.addEventListener('submit', async event => {
  event.preventDefault();
  const record = deletingRecord;
  if (!isAdmin || !record || !deleteDialog.open || deleteSubmit.disabled) return;
  const session = authRequest;
  deleteSubmit.disabled = true;
  deleteCancel.disabled = true;
  deleteNotice.textContent = 'Suppression en cours…';
  try {
    const client = await window.getGalaSupabase();
    if (!isAdmin || session !== authRequest) return;
    const { data, error } = await client.from('gala_dossiers').delete()
      .eq('id', record.id).eq('updated_at', record.updatedAt).select('id');
    if (error) throw error;
    if (!isAdmin || session !== authRequest) return;
    deleteDialog.close();
    if (dialog.open && detailRecord === record) dialog.close();
    showAdminNotice(data.length ? 'Dossier supprimé.' : 'Ce dossier a changé ou a déjà été supprimé.');
    adminNotice.focus();
    if (cloudMode) await loadCloud();
  } catch {
    if (isAdmin && session === authRequest && deleteDialog.open) {
      deleteNotice.textContent = 'Impossible de supprimer le dossier. Réessayez.';
    }
  } finally {
    deleteSubmit.disabled = false;
    deleteCancel.disabled = false;
  }
});

function csvCell(value) {
  const safeValue = /^[\s\u0000-\u001f]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safeValue.replaceAll('"', '""') + '"';
}

exportButton.addEventListener('click', () => {
  const publicView = cloudMode && !isAdmin && publicChoices !== null;
  const summaryMode = cloudMode && !isAdmin && !publicView;
  const data = publicView
    ? [['Référence', 'Type', 'Choix'], ...visibleRecords.map(record => [record.reference, types[record.type].label, record.detail])]
    : summaryMode
    ? [['Type', 'Nombre de dossiers', 'Statut'], ...visibleRecords.map(record =>
      [types[record.type].label, String(record.total), statuses[record.status]])]
    : [['Nom / Organisation', 'Type', 'Détail', 'Statut'], ...visibleRecords.map(record =>
      [record.name, types[record.type].label, record.detail, statuses[record.status]])];
  const csv = '\ufeff' + data.map(row => row.map(csvCell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = summaryMode ? 'elites-awards-totaux.csv' : !cloudMode && demo ? 'elites-awards-demo.csv' : 'elites-awards-dossiers.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

sourceToggle.addEventListener('click', () => {
  if (cloudMode) demo = false;
  cloudMode = false;
  cloudRequest++;
  cloudRecords = [];
  demo = !demo;
  statusFilter.value = '';
  render();
});

if (window.getGalaSupabase) {
  cloudToggle.hidden = false;
  adminAccess.hidden = false;
  initializeAdmin();
  cloudToggle.addEventListener('click', () => {
    cloudMode = !cloudMode;
    statusFilter.value = '';
    if (cloudMode) {
      loadCloud();
    } else {
      cloudRequest++;
      cloudRecords = [];
      render();
    }
  });
}

search.addEventListener('input', render);
statusFilter.addEventListener('change', render);
window.addEventListener('hashchange', render);
window.addEventListener('storage', () => {
  localRecords = readLocalRecords();
  render();
});
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  const previousCount = localRecords.length;
  localRecords = readLocalRecords();
  if (!previousCount && localRecords.length) demo = false;
  newMenu.open = false;
  render();
});
document.addEventListener('click', event => {
  if (!newMenu.contains(event.target)) newMenu.open = false;
});
newMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !newMenu.open) return;
  newMenu.open = false;
  newMenu.querySelector('summary').focus();
});

if (cloudMode) loadCloud();
else render();
