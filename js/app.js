import { loadConfig } from './config.js?v=20261211b';
import { requestGoogleToken, verifyAuthorizedUser, revokeGoogleToken } from './auth.js?v=20261211b';
import { fetchAllSheetData, batchUpdateCells, appendRow } from './sheets.js?v=20261205a';
import {
  groupBillsIntoBuckets,
  renderKpis,
  renderProjectorTab,
  renderCheckingHistoryPanel,
  groupCheckingHistory,
  renderSafeToSpendCard,
  renderBillsView,
  renderCardsTables,
  renderMortgageTab,
  renderActionItemsBanner,
  renderSyncDigestBanner,
  buildSyncDigest,
  renderRewardsTab,
  getHistoryForItem,
  renderHistoryModal,
  renderVaultTab,
  refreshIcons
} from './ui.js?v=20261210b';
import { encryptVaultPayload, decryptVaultPayload, cleanDigits } from './vault.js?v=20261205a';

const state = {
  config: loadConfig(),
  accessToken: null,
  userEmail: null,
  userRole: null,
  userDisplayName: '',
  vacationLoaded: false,
  activeTab: 'projector',
  billsViewMode: 'buckets',
  expandedBuckets: new Set(),
  horizonDays: 45,
  cushion: 500,
  bills: [],
  cards: [],
  income: [],
  accounts: [],
  mortgageSchedule: [],
  canceledLog: [],
  citTransfers: [],
  cardRewards: [],
  actionItems: [],
  transactionsAudit: [],
  rateHistory: [],
  receipts: [],
  cardVault: [],
  checkingLedger: [],
  syncLog: [],
  showSyncHistory: false,
  showCashFlowHistory: false,
  historyLedgerYear: '',
  expandedHistoryMonths: new Set(),
  historyLedgerQuery: '',
  stsShowTxns: true,
  stsCategoryFilter: 'all',
  vaultPassphrase: null,
  decryptedVault: [],
  revealedVaultRows: new Set(),
  vaultEditTarget: null,
  safeToSpendMonth: '',
  showQuickSpendForm: false,
  historyTarget: null,
  historyViewMode: 'chronological',
  historySelectedMonth: new Date().getMonth(),
  quickRewardCat: 'dining',
  showAllRewards: false,
  showAllTodos: false,
  selectedAuditCard: '',
  rewardsQuery: '',
  _latestSuggestions: [],
  editTarget: null
};

function showToast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className =
    'fixed bottom-5 right-5 z-50 max-w-sm text-xs font-medium px-4 py-3 rounded-xl shadow-xl fade-in ' +
    (isError
      ? 'bg-rose-950 border border-rose-800 text-rose-200'
      : 'bg-slate-800 border border-slate-700 text-slate-100');
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 3600);
}

function showLoginError(msg) {
  const box = document.getElementById('login-error');
  box.textContent = msg;
  box.classList.remove('hidden');
}

function clearLoginError() {
  const box = document.getElementById('login-error');
  box.textContent = '';
  box.classList.add('hidden');
}

function renderAll() {
  renderKpis(state);
  renderSyncDigestBanner(state);
  renderActionItemsBanner(state);
  renderProjectorTab(state);
  renderCheckingHistoryPanel(state);
  renderSafeToSpendCard(state);
  renderBillsView(state);
  renderCardsTables(state);
  renderMortgageTab(state);
  renderRewardsTab(state);
  renderVaultTab(state);
  
// =============================================================================
// ENCRYPTED CARD VAULT HANDLERS
// =============================================================================

async function decryptAllVaultEntries(passphrase) {
  const results = [];
  for (const row of state.cardVault || []) {
    const data = await decryptVaultPayload(row.encryptedPayload, passphrase);
    results.push({
      row: row.row,
      cardName: row.cardName,
      last4: row.last4,
      network: row.network,
      updatedAt: row.updatedAt,
      ...data
    });
  }
  state.decryptedVault = results;
}

async function handleUnlockVault(e) {
  e.preventDefault();
  const input = document.getElementById('input-vault-passphrase');
  const errBox = document.getElementById('vault-unlock-error');
  const btn = document.getElementById('btn-unlock-vault');
  const pass = input.value;
  errBox.classList.add('hidden');

  if (!pass || pass.length < 6) {
    errBox.textContent = 'Passphrase must be at least 6 characters.';
    errBox.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Decrypting...';
  try {
    await decryptAllVaultEntries(pass);
    state.vaultPassphrase = pass;
    input.value = '';
    renderVaultTab(state);
    refreshIcons();
    showToast('Card Vault unlocked locally.');
  } catch (err) {
    errBox.textContent = err.message || 'Incorrect vault passphrase.';
    errBox.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Unlock Vault';
  }
}

function handleLockVault() {
  state.vaultPassphrase = null;
  state.decryptedVault = [];
  state.revealedVaultRows.clear();
  state.vaultEditTarget = null;
  const grid = document.getElementById('vault-cards-grid');
  if (grid) grid.innerHTML = '';
  renderVaultTab(state);
  refreshIcons();
  showToast('Card Vault locked and cleared from memory.');
}

function openVaultModal(editIdx = null) {
  const modal = document.getElementById('vault-modal');
  const title = document.getElementById('vault-modal-title');
  const form = document.getElementById('vault-card-form');
  form.reset();

  if (editIdx !== null && state.decryptedVault[editIdx]) {
    const c = state.decryptedVault[editIdx];
    state.vaultEditTarget = c;
    title.textContent = 'Edit ' + c.cardName;
    document.getElementById('vault-input-name').value = c.cardName || '';
    document.getElementById('vault-input-network').value = c.network || 'Visa';
    document.getElementById('vault-input-holder').value = c.nameOnCard || '';
    document.getElementById('vault-input-number').value = c.cardNumber || '';
    document.getElementById('vault-input-exp').value = c.expiration || '';
    document.getElementById('vault-input-cvc').value = c.cvc || '';
    document.getElementById('vault-input-zip').value = c.billingZip || '';
    document.getElementById('vault-input-notes').value = c.notes || '';
  } else {
    state.vaultEditTarget = null;
    title.textContent = 'Add Card to Vault';
  }
  modal.classList.remove('hidden');
}

function closeVaultModal() {
  document.getElementById('vault-modal').classList.add('hidden');
  state.vaultEditTarget = null;
}

async function handleSaveVaultCard(e) {
  e.preventDefault();
  if (!state.vaultPassphrase) {
    showToast('Unlock the Card Vault first.', true);
    return;
  }
  const btn = document.getElementById('btn-save-vault-card');
  btn.disabled = true;
  btn.textContent = 'Encrypting...';
  try {
    const cardName = document.getElementById('vault-input-name').value.trim();
    const network = document.getElementById('vault-input-network').value;
    const nameOnCard = document.getElementById('vault-input-holder').value.trim();
    const cardNumber = cleanDigits(document.getElementById('vault-input-number').value);
    const expiration = document.getElementById('vault-input-exp').value.trim();
    const cvc = cleanDigits(document.getElementById('vault-input-cvc').value);
    const billingZip = document.getElementById('vault-input-zip').value.trim();
    const notes = document.getElementById('vault-input-notes').value.trim();

    if (cardNumber.length < 13 || cardNumber.length > 19) {
      throw new Error('Enter a valid card number (13–19 digits).');
    }

    const last4 = cardNumber.slice(-4);
    const todayIso = new Date().toISOString().slice(0, 10);
    const encryptedPayload = await encryptVaultPayload(
      { cardNumber, expiration, cvc, nameOnCard, billingZip, notes },
      state.vaultPassphrase
    );

    if (state.vaultEditTarget) {
      const r = state.vaultEditTarget.row;
      await batchUpdateCells(
        state.config.SPREADSHEET_ID,
        state.accessToken,
        [{ range: `Card_Vault!A${r}:E${r}`, values: [[cardName, last4, network, encryptedPayload, todayIso]] }],
        handleSignOut
      );
    } else {
      await appendRow(
        state.config.SPREADSHEET_ID,
        state.accessToken,
        'Card_Vault!A:E',
        [cardName, last4, network, encryptedPayload, todayIso],
        handleSignOut
      );
    }

    closeVaultModal();
    await syncFromSheets();
    showToast(`Encrypted & saved ${cardName} (•••• ${last4}) to Google Sheets.`);
  } catch (err) {
    showToast(err.message || 'Failed to save encrypted card.', true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Encrypt & Save';
  }
}

document.getElementById('vault-unlock-form').addEventListener('submit', handleUnlockVault);
document.getElementById('btn-lock-vault').addEventListener('click', handleLockVault);
document.getElementById('btn-add-vault-card').addEventListener('click', () => openVaultModal(null));
document.getElementById('btn-close-vault-modal').addEventListener('click', closeVaultModal);
document.getElementById('btn-cancel-vault-modal').addEventListener('click', closeVaultModal);
document.getElementById('vault-card-form').addEventListener('submit', handleSaveVaultCard);

document.getElementById('vault-cards-grid').addEventListener('click', async (e) => {
  const revBtn = e.target.closest('[data-vault-reveal]');
  if (revBtn) {
    const r = parseInt(revBtn.dataset.vaultReveal, 10);
    if (state.revealedVaultRows.has(r)) state.revealedVaultRows.delete(r);
    else state.revealedVaultRows.add(r);
    renderVaultTab(state);
    refreshIcons();
    return;
  }
  const editBtn = e.target.closest('[data-vault-edit]');
  if (editBtn) {
    openVaultModal(parseInt(editBtn.dataset.vaultEdit, 10));
    return;
  }
  const copyBtn = e.target.closest('[data-vault-copy]');
  if (copyBtn) {
    const idx = parseInt(copyBtn.dataset.vaultCopy, 10);
    const field = copyBtn.dataset.vaultField;
    const entry = state.decryptedVault[idx];
    if (!entry) return;
    const val = String(entry[field] || '');
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      const labelMap = { cardNumber: 'Card number', expiration: 'Expiration', cvc: 'CVC', nameOnCard: 'Name on card' };
      showToast(`Copied ${labelMap[field] || field} for ${entry.cardName}.`);
    } catch (_) {
      showToast('Clipboard blocked by browser — tap Show to view.', true);
    }
  }
});

// Cash Flow Historical Explorer Wiring
const showHistoryCheckbox = document.getElementById('toggle-show-history');
if (showHistoryCheckbox) {
  showHistoryCheckbox.addEventListener('change', (e) => {
    state.showCashFlowHistory = e.target.checked;
    renderCheckingHistoryPanel(state);
    refreshIcons();
  });
}

const checkingHistoryPanel = document.getElementById('checking-history-panel');
if (checkingHistoryPanel) {
  checkingHistoryPanel.addEventListener('click', (e) => {
    const yearBtn = e.target.closest('[data-history-year]');
    if (yearBtn) {
      state.historyLedgerYear = yearBtn.dataset.historyYear;
      renderCheckingHistoryPanel(state);
      refreshIcons();
      return;
    }
    const monthBtn = e.target.closest('[data-toggle-history-month]');
    if (monthBtn) {
      const mk = monthBtn.dataset.toggleHistoryMonth;
      if (state.expandedHistoryMonths.has(mk)) state.expandedHistoryMonths.delete(mk);
      else state.expandedHistoryMonths.add(mk);
      renderCheckingHistoryPanel(state);
      refreshIcons();
      return;
    }
    if (e.target.closest('#btn-history-expand-all')) {
      const grouped = groupCheckingHistory(state.checkingLedger, state.rateHistory, state.historyLedgerQuery);
      const activeYear = grouped.years.find((y) => y.year === state.historyLedgerYear) || grouped.years[0];
      if (activeYear) {
        const allOpen = activeYear.months.every((m) => state.expandedHistoryMonths.has(m.monthKey));
        activeYear.months.forEach((m) => {
          if (allOpen) state.expandedHistoryMonths.delete(m.monthKey);
          else state.expandedHistoryMonths.add(m.monthKey);
        });
        renderCheckingHistoryPanel(state);
        refreshIcons();
      }
    }
  });
  checkingHistoryPanel.addEventListener('input', (e) => {
    if (e.target.id === 'input-history-search') {
      state.historyLedgerQuery = e.target.value;
      renderCheckingHistoryPanel(state);
      refreshIcons();
      const inp = document.getElementById('input-history-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }
  });
}

async function handleMarkSyncDigestRead() {
  const digest = buildSyncDigest(state.syncLog);
  if (!digest.allUnreadRows.length) return;
  const now = new Date();
  const readAt =
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ` +
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const updates = [];
  digest.allUnreadRows.forEach((r) => {
    updates.push({ range: `Sync_Log!C${r}`, values: [['Read']] });
    updates.push({ range: `Sync_Log!H${r}`, values: [[readAt]] });
  });

  try {
    await batchUpdateCells(state.config.SPREADSHEET_ID, state.accessToken, updates, handleSignOut);
    state.syncLog.forEach((item) => {
      if (digest.allUnreadRows.includes(item.row)) {
        item.status = 'Read';
        item.readAt = readAt;
      }
    });
    state.showSyncHistory = false;
    renderSyncDigestBanner(state);
    refreshIcons();
    showToast('Sync digest marked as read. Next sync will start fresh.');
  } catch (err) {
    showToast(err.message || 'Failed to mark sync digest as read.', true);
  }
}

const syncDigestBanner = document.getElementById('sync-digest-banner');
if (syncDigestBanner) {
  syncDigestBanner.addEventListener('click', (e) => {
    if (e.target.closest('#btn-toggle-sync-history')) {
      state.showSyncHistory = !state.showSyncHistory;
      renderSyncDigestBanner(state);
      refreshIcons();
      return;
    }
    const markBtn = e.target.closest('#btn-mark-sync-read');
    if (markBtn) {
      markBtn.disabled = true;
      handleMarkSyncDigestRead();
    }
  });
}

refreshIcons();
}

async function syncFromSheets() {
  const loader = document.getElementById('app-loading');
  loader.classList.remove('hidden');
  try {
    const parsed = await fetchAllSheetData(state.config.SPREADSHEET_ID, state.accessToken, handleSignOut);
    Object.assign(state, parsed);
    if (state.vaultPassphrase) {
      await decryptAllVaultEntries(state.vaultPassphrase);
    }
    renderAll();
    const now = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    document.getElementById('kpi-sync-time').textContent = 'Synced ' + now;
    showToast('Synced live data from Google Sheets.');
  } catch (err) {
    showToast(err.message || 'Failed to sync from Google Sheets.', true);
  } finally {
    loader.classList.add('hidden');
  }
}

async function handleInitiateCitTransfer(suggestionIdx) {
  const sug = state._latestSuggestions[suggestionIdx];
  if (!sug) return;

  try {
    const note = `Covers through ${sug.nextPaycheckDate} paycheck (shortfall $${sug.shortfallNeeded.toFixed(2)} + buffer $${sug.bufferNeeded.toFixed(2)})`;
    await appendRow(
      state.config.SPREADSHEET_ID,
      state.accessToken,
      'CIT_Transfers!A:F',
      [sug.date, sug.totalNeeded, sug.shortfallNeeded, sug.bufferNeeded, 'Initiated', note],
      handleSignOut
    );
    await syncFromSheets();
    showToast(`Logged $${sug.totalNeeded.toFixed(2)} reserve transfer — timeline updated!`);
  } catch (err) {
    showToast(err.message || 'Failed to log CIT transfer.', true);
  }
}

async function handleMarkCitCleared(transferRow) {
  try {
    await batchUpdateCells(
      state.config.SPREADSHEET_ID,
      state.accessToken,
      [{ range: `CIT_Transfers!E${transferRow}`, values: [['Cleared']] }],
      handleSignOut
    );
    await syncFromSheets();
    showToast('Marked reserve transfer as Cleared (update checking balance if needed).');
  } catch (err) {
    showToast(err.message || 'Failed to update CIT transfer status.', true);
  }
}

async function handleUpdateTodoStatus(todoRow, nextStatus) {
  try {
    await batchUpdateCells(
      state.config.SPREADSHEET_ID,
      state.accessToken,
      [{ range: `Action_Items!H${todoRow}`, values: [[nextStatus]] }],
      handleSignOut
    );
    await syncFromSheets();
    showToast(nextStatus === 'Done' ? 'Marked to-do as Done!' : 'Reopened to-do item.');
  } catch (err) {
    showToast(err.message || 'Failed to update to-do status.', true);
  }
}

function postVacationAuth(triggerSync = false) {
  const frame = document.getElementById('vacation-frame');
  if (!frame || !frame.contentWindow || !state.accessToken) return;
  frame.contentWindow.postMessage(
    {
      type: 'MYPFC_VACATION_AUTH',
      accessToken: state.accessToken,
      userEmail: state.userEmail,
      userName: state.userDisplayName || state.userEmail,
      userRole: state.userRole || 'owner',
      spreadsheetId: state.config.VACATION_SPREADSHEET_ID,
      triggerSync
    },
    window.location.origin
  );
}

function openVacationArea() {
  try {
    sessionStorage.setItem('mypfc_vacation_auth', '1');
  } catch (_) {}

  const frame = document.getElementById('vacation-frame');
  if (frame) {
    if (!state.vacationLoaded) {
      frame.src = './vacation/index.html?v=20261212b';
      state.vacationLoaded = true;
    } else {
      postVacationAuth(true);
    }
  }

  const sheetLink = document.getElementById('link-open-vacation-sheet');
  if (sheetLink) {
    if (state.config.VACATION_SPREADSHEET_ID) {
      sheetLink.href = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(state.config.VACATION_SPREADSHEET_ID) + '/edit';
    }
    sheetLink.classList.toggle('hidden', state.userRole !== 'owner');
  }

  const badge = document.getElementById('vacation-user-badge');
  if (badge) badge.textContent = state.userEmail || '';

  const backBtn = document.getElementById('btn-back-to-finances');
  if (backBtn) {
    backBtn.classList.toggle('hidden', state.userRole !== 'owner');
  }

  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('vacation-shell').classList.remove('hidden');
  refreshIcons();
}

function closeVacationArea() {
  if (state.userRole !== 'owner') return;
  document.getElementById('vacation-shell').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  refreshIcons();
}

function handleSignIn() {
  clearLoginError();
  requestGoogleToken(
    state.config.CLIENT_ID,
    async (token) => {
      const btnLabel = document.getElementById('signin-btn-label');
      btnLabel.textContent = 'Verifying account...';
      try {
        const user = await verifyAuthorizedUser(token, state.config.AUTHORIZED_USERS || state.config.ALLOWED_EMAIL_HASH);
        state.accessToken = token;
        state.userEmail = user.email;
        state.userRole = user.role;
        state.userDisplayName = user.displayName || user.email;
        btnLabel.textContent = 'Sign in with Google';

        if (user.role === 'vacation' || user.defaultArea === 'vacation') {
          openVacationArea();
          return;
        }

        try {
          sessionStorage.setItem('mypfc_vacation_auth', '1');
        } catch (_) {}

        document.getElementById('user-email-badge').textContent = user.email;
        document.getElementById('link-open-sheet').href =
          'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(state.config.SPREADSHEET_ID) + '/edit';

        document.getElementById('login-screen').classList.add('hidden');
        document.getElementById('vacation-shell').classList.add('hidden');
        document.getElementById('app-shell').classList.remove('hidden');
        await syncFromSheets();
      } catch (err) {
        showLoginError(err.message || 'Authentication failed.');
        btnLabel.textContent = 'Sign in with Google';
      }
    },
    (errMsg) => {
      showLoginError(errMsg);
    }
  );
}

function handleSignOut() {
  revokeGoogleToken(state.accessToken);
  try {
    sessionStorage.removeItem('mypfc_vacation_auth');
  } catch (_) {}
  state.accessToken = null;
  state.userEmail = null;
  state.userRole = null;
  state.userDisplayName = '';
  state.vacationLoaded = false;
  const vacFrame = document.getElementById('vacation-frame');
  if (vacFrame) vacFrame.src = 'about:blank';
  const backBtn = document.getElementById('btn-back-to-finances');
  if (backBtn) backBtn.classList.add('hidden');
  state.bills = [];
  state.cards = [];
  state.income = [];
  state.accounts = [];
  state.mortgageSchedule = [];
  state.canceledLog = [];
  state.citTransfers = [];
  state.cardRewards = [];
  state.actionItems = [];
  state.transactionsAudit = [];
  state.rateHistory = [];
  state.receipts = [];
  state.cardVault = [];
  state.vaultPassphrase = null;
  state.decryptedVault = [];
  state.revealedVaultRows.clear();
  state.vaultEditTarget = null;
  state.safeToSpendMonth = '';
  state.showQuickSpendForm = false;
  state.historyTarget = null;
  state.rewardsQuery = '';
  state.expandedBuckets.clear();

  [
    'projector-tbody',
    'safe-to-spend-card',
    'bills-buckets-container',
    'bills-tbody',
    'promo-cards-tbody',
    'other-cards-tbody',
    'mortgage-schedule-tbody',
    'canceled-tbody',
    'allocation-bar',
    'allocation-legend',
    'rewards-grid',
    'action-items-banner',
    'history-modal-body',
    'vault-cards-grid'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  });

  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('vacation-shell').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
  showToast('Signed out and cleared session.');
}

function openEditModal(type, index) {
  const modal = document.getElementById('edit-modal');
  const title = document.getElementById('edit-modal-title');
  const quickPay = document.getElementById('quick-pay-group');
  const autopayGroup = document.getElementById('field-autopay-group');
  const expGroup = document.getElementById('field-expires-group');
  const statusGroup = document.getElementById('field-status-group');
  const notesGroup = document.getElementById('field-notes-group');
  const amtLabel = document.getElementById('label-amount');

  document.getElementById('input-payment-made').value = '';

  if (type === 'bill') {
    const b = state.bills[index];
    state.editTarget = { type, item: b };
    title.textContent = 'Edit ' + b.provider;
    amtLabel.textContent = 'Per-Cycle Amount ($)';
    quickPay.classList.add('hidden');
    autopayGroup.classList.add('hidden');
    expGroup.classList.add('hidden');
    statusGroup.classList.remove('hidden');
    notesGroup.classList.remove('hidden');
    document.getElementById('input-amount').value = b.perCycleAmount;
    document.getElementById('input-status').value = b.status;
    document.getElementById('input-notes').value = b.notes;
  } else if (type === 'card') {
    const c = state.cards[index];
    state.editTarget = { type, item: c };
    title.textContent = 'Update ' + c.name;
    amtLabel.textContent = 'Current Balance ($)';
    quickPay.classList.remove('hidden');
    autopayGroup.classList.remove('hidden');
    expGroup.classList.toggle('hidden', !c.isZeroApr);
    statusGroup.classList.remove('hidden');
    notesGroup.classList.remove('hidden');
    document.getElementById('input-amount').value = c.currentBalance;
    document.getElementById('input-next-autopay').value = c.nextAutopayAmount;
    document.getElementById('input-due-day').value = c.dueDay || '';
    document.getElementById('input-expires').value = c.promoExpires || '';
    document.getElementById('input-status').value = c.status;
    document.getElementById('input-notes').value = c.notes;
  } else if (type === 'account') {
    const acct = state.accounts.find((a) => /primary/i.test(a.role) || /checking/i.test(a.type)) || state.accounts[0];
    if (!acct) return;
    state.editTarget = { type, item: acct };
    title.textContent = 'Update ' + acct.name;
    amtLabel.textContent = 'Current Live Balance ($)';
    quickPay.classList.add('hidden');
    autopayGroup.classList.add('hidden');
    expGroup.classList.add('hidden');
    statusGroup.classList.add('hidden');
    notesGroup.classList.add('hidden');
    document.getElementById('input-amount').value = acct.balance;
  }

  modal.classList.remove('hidden');
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.add('hidden');
  state.editTarget = null;
}

async function handleSaveEdit(e) {
  e.preventDefault();
  if (!state.editTarget) return;

  const saveBtn = document.getElementById('btn-save-edit');
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  const { type, item } = state.editTarget;
  const amount = parseFloat(document.getElementById('input-amount').value) || 0;
  const status = document.getElementById('input-status').value.trim();
  const notes = document.getElementById('input-notes').value.trim();

  try {
    let updates;
    if (type === 'bill') {
      updates = [{ range: `Bills!G${item.row}:I${item.row}`, values: [[amount, status, notes]] }];
    } else if (type === 'card') {
      const nextAutopay = parseFloat(document.getElementById('input-next-autopay').value) || 0;
      const dueDay = parseInt(document.getElementById('input-due-day').value, 10) || '';
      const expires = item.isZeroApr ? document.getElementById('input-expires').value.trim() : item.promoExpires;
      updates = [
        { range: `Credit_Cards!E${item.row}:G${item.row}`, values: [[amount, expires, dueDay]] },
        { range: `Credit_Cards!I${item.row}`, values: [[nextAutopay]] },
        { range: `Credit_Cards!L${item.row}:M${item.row}`, values: [[status, notes]] }
      ];
    } else if (type === 'account') {
      updates = [{ range: `Accounts!E${item.row}`, values: [[amount]] }];
    }

    await batchUpdateCells(state.config.SPREADSHEET_ID, state.accessToken, updates, handleSignOut);
    closeEditModal();
    await syncFromSheets();
    showToast('Saved to Google Sheets and refreshed projections.');
  } catch (err) {
    showToast(err.message || 'Failed to save changes.', true);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save to Google Sheets';
  }
}

function openHistoryModal(itemName, monthIdx = null) {
  if (!itemName) return;
  state.historyTarget = itemName;
  if (monthIdx !== null && monthIdx !== '' && Number.isFinite(Number(monthIdx))) {
    const m = parseInt(monthIdx, 10);
    if (m >= 0 && m <= 11) state.historySelectedMonth = m;
  }
  const logForm = document.getElementById('history-log-form');
  if (logForm) logForm.classList.add('hidden');
  renderHistoryModal(state, itemName);
  document.getElementById('history-modal').classList.remove('hidden');
  refreshIcons();
}

function closeHistoryModal() {
  document.getElementById('history-modal').classList.add('hidden');
  state.historyTarget = null;
}

async function handleSaveHistoryEntry(e) {
  e.preventDefault();
  if (!state.historyTarget) return;

  const saveBtn = document.getElementById('btn-save-log-history');
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  try {
    const itemName = state.historyTarget;
    const existing = getHistoryForItem(state.rateHistory, itemName);
    const isIncome = existing.some((x) => /income/i.test(x.itemType)) || /payroll|salary|income/i.test(itemName);
    const dateVal = document.getElementById('hist-input-date').value.trim();
    const amountVal = parseFloat(document.getElementById('hist-input-amount').value) || 0;
    const eventVal = document.getElementById('hist-input-event').value;
    const notesVal = document.getElementById('hist-input-notes').value.trim();

    const prev = existing.length ? existing[existing.length - 1].amount : amountVal;
    const delta = existing.length ? Number((amountVal - prev).toFixed(2)) : 0;
    const deltaPct = existing.length && prev > 0 ? (amountVal - prev) / prev : 0;

    await appendRow(
      state.config.SPREADSHEET_ID,
      state.accessToken,
      'Rate_History!A:I',
      [itemName, isIncome ? 'Income' : 'Bill', dateVal, amountVal, delta, deltaPct, eventVal, 'Manual Entry', notesVal],
      handleSignOut
    );
    document.getElementById('history-log-form').reset();
    document.getElementById('history-log-form').classList.add('hidden');
    await syncFromSheets();
    renderHistoryModal(state, itemName);
    refreshIcons();
    showToast(`Logged ${itemName} history entry to Google Sheets.`);
  } catch (err) {
    showToast(err.message || 'Failed to log history entry.', true);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save to Rate_History';
  }
}

async function handleSaveQuickSpend(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-save-quick-spend');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }
  try {
    const dt = document.getElementById('qs-date').value.trim();
    const merchant = document.getElementById('qs-merchant').value.trim();
    const amount = parseFloat(document.getElementById('qs-amount').value) || 0;
    const category = document.getElementById('qs-category').value;
    const card = document.getElementById('qs-card').value;
    await appendRow(
      state.config.SPREADSHEET_ID,
      state.accessToken,
      'Transactions_Audit!A:K',
      [dt, merchant, amount, card, category, '', '', '', 'Logged', 0, 'Quick-logged from Safe-to-Spend meter'],
      handleSignOut
    );
    state.showQuickSpendForm = false;
    state.safeToSpendMonth = dt.slice(0, 7);
    await syncFromSheets();
    showToast(`Logged ${merchant} ($${amount.toFixed(2)}) to your Safe-to-Spend tally.`);
  } catch (err) {
    showToast(err.message || 'Failed to log purchase.', true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Add to Tally';
    }
  }
}


function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('border-indigo-500', active);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('border-transparent', !active);
    btn.classList.toggle('text-slate-400', !active);
  });
  ['projector', 'bills', 'cards', 'rewards', 'vault', 'mortgage'].forEach((name) => {
    document.getElementById('panel-' + name).classList.toggle('hidden', name !== tabName);
  });
}

// Event Wiring
document.getElementById('btn-google-signin').addEventListener('click', handleSignIn);
document.getElementById('btn-signout').addEventListener('click', handleSignOut);
const openVacBtn = document.getElementById('btn-open-vacation');
if (openVacBtn) openVacBtn.addEventListener('click', openVacationArea);
const backFinBtn = document.getElementById('btn-back-to-finances');
if (backFinBtn) backFinBtn.addEventListener('click', closeVacationArea);
const vacSignoutBtn = document.getElementById('btn-vacation-signout');
if (vacSignoutBtn) vacSignoutBtn.addEventListener('click', handleSignOut);
const vacSyncBtn = document.getElementById('btn-vacation-sync');
if (vacSyncBtn) {
  vacSyncBtn.addEventListener('click', () => {
    postVacationAuth(true);
  });
}
const vacFrameEl = document.getElementById('vacation-frame');
if (vacFrameEl) {
  vacFrameEl.addEventListener('load', () => {
    if (state.vacationLoaded && state.accessToken) {
      postVacationAuth(true);
    }
  });
}
window.addEventListener('message', (e) => {
  if (e.origin !== window.location.origin) return;
  if (e.data && e.data.type === 'MYPFC_VACATION_READY') {
    postVacationAuth(true);
  } else if (e.data && e.data.type === 'MYPFC_VACATION_THEME') {
    const vacShell = document.getElementById('vacation-shell');
    if (vacShell) vacShell.classList.toggle('vacation-shell-light', e.data.theme === 'light');
  } else if (e.data && e.data.type === 'MYPFC_VACATION_AUTH_EXPIRED') {
    showToast('Session expired — please sign in again.', true);
    handleSignOut();
  }
});
document.getElementById('btn-sync').addEventListener('click', syncFromSheets);
document.getElementById('btn-close-edit').addEventListener('click', closeEditModal);
document.getElementById('btn-cancel-edit').addEventListener('click', closeEditModal);
document.getElementById('edit-form').addEventListener('submit', handleSaveEdit);
document.getElementById('btn-edit-checking-bal').addEventListener('click', () => openEditModal('account', 0));

document.getElementById('input-cushion').addEventListener('input', (e) => {
  state.cushion = Math.max(0, parseFloat(e.target.value) || 0);
  renderProjectorTab(state);
  renderCheckingHistoryPanel(state);
  refreshIcons();
});

document.querySelectorAll('.horizon-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.horizonDays = parseInt(btn.dataset.horizon, 10) || 45;
    renderProjectorTab(state);
  renderCheckingHistoryPanel(state);
    refreshIcons();
  });
});

document.getElementById('projector-tbody').addEventListener('change', (e) => {
  const cb = e.target.closest('[data-initiate-cit]');
  if (cb && cb.checked) {
    cb.disabled = true;
    handleInitiateCitTransfer(parseInt(cb.dataset.initiateCit, 10));
  }
});

document.getElementById('projector-tbody').addEventListener('click', (e) => {
  const histBtn = e.target.closest('[data-open-history]');
  if (histBtn) {
    openHistoryModal(histBtn.dataset.openHistory, histBtn.dataset.historyMonth);
    return;
  }
  const clearBtn = e.target.closest('[data-clear-cit]');
  if (clearBtn) {
    clearBtn.disabled = true;
    handleMarkCitCleared(parseInt(clearBtn.dataset.clearCit, 10));
  }
});

document.getElementById('btn-view-buckets').addEventListener('click', () => {
  state.billsViewMode = 'buckets';
  renderBillsView(state);
  refreshIcons();
});

document.getElementById('btn-view-list').addEventListener('click', () => {
  state.billsViewMode = 'list';
  renderBillsView(state);
  refreshIcons();
});

document.getElementById('btn-toggle-expand-all').addEventListener('click', () => {
  const buckets = groupBillsIntoBuckets(state.bills);
  const allExpanded = buckets.length > 0 && buckets.every((b) => state.expandedBuckets.has(b.id));
  if (allExpanded) state.expandedBuckets.clear();
  else buckets.forEach((b) => state.expandedBuckets.add(b.id));
  renderBillsView(state);
  refreshIcons();
});

document.getElementById('bills-buckets-container').addEventListener('click', (e) => {
  const histBtn = e.target.closest('[data-open-history]');
  if (histBtn) {
    e.stopPropagation();
    openHistoryModal(histBtn.dataset.openHistory);
    return;
  }
  const editBtn = e.target.closest('[data-edit-bill]');
  if (editBtn) {
    e.stopPropagation();
    openEditModal('bill', parseInt(editBtn.dataset.editBill, 10));
    return;
  }
  const toggleBtn = e.target.closest('[data-toggle-bucket]');
  if (toggleBtn) {
    const id = toggleBtn.dataset.toggleBucket;
    if (state.expandedBuckets.has(id)) state.expandedBuckets.delete(id);
    else state.expandedBuckets.add(id);
    renderBillsView(state);
    refreshIcons();
  }
});

document.getElementById('btn-apply-payment').addEventListener('click', () => {
  const payInput = document.getElementById('input-payment-made');
  const amtInput = document.getElementById('input-amount');
  const payment = parseFloat(payInput.value);
  const current = parseFloat(amtInput.value) || 0;
  if (!Number.isFinite(payment) || payment <= 0) {
    showToast('Enter a positive payment amount.', true);
    return;
  }
  amtInput.value = Math.max(0, current - payment).toFixed(2);
  payInput.value = '';
  showToast('Updated balance preview — click Save to write to Sheet.');
});

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('bills-tbody').addEventListener('click', (e) => {
  const histBtn = e.target.closest('[data-open-history]');
  if (histBtn) {
    openHistoryModal(histBtn.dataset.openHistory);
    return;
  }
  const btn = e.target.closest('[data-edit-bill]');
  if (btn) openEditModal('bill', parseInt(btn.dataset.editBill, 10));
});

document.getElementById('promo-cards-tbody').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-edit-card]');
  if (btn) openEditModal('card', parseInt(btn.dataset.editCard, 10));
});

document.getElementById('other-cards-tbody').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-edit-card]');
  if (btn) openEditModal('card', parseInt(btn.dataset.editCard, 10));
});

const rewardsSearchInput = document.getElementById('input-rewards-search');
if (rewardsSearchInput) {
  rewardsSearchInput.addEventListener('input', (e) => {
    state.rewardsQuery = e.target.value;
    renderRewardsTab(state);
    refreshIcons();
  });
}

document.querySelectorAll('.quick-cat-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.quickRewardCat = btn.dataset.quickCat || 'dining';
    renderRewardsTab(state);
    refreshIcons();
  });
});

const toggleAllRewardsBtn = document.getElementById('btn-toggle-all-rewards');
if (toggleAllRewardsBtn) {
  toggleAllRewardsBtn.addEventListener('click', () => {
    state.showAllRewards = !state.showAllRewards;
    renderRewardsTab(state);
    refreshIcons();
  });
}

document.getElementById('audit-card-pills').addEventListener('click', (e) => {
  const pill = e.target.closest('[data-audit-card]');
  if (pill) {
    state.selectedAuditCard = pill.dataset.auditCard;
    renderRewardsTab(state);
    refreshIcons();
  }
});

document.getElementById('action-items-banner').addEventListener('click', (e) => {
  if (e.target.closest('#btn-toggle-todos')) {
    state.showAllTodos = !state.showAllTodos;
    renderSyncDigestBanner(state);
  renderActionItemsBanner(state);
    refreshIcons();
    return;
  }
  const btn = e.target.closest('[data-todo-row]');
  if (btn) {
    btn.disabled = true;
    handleUpdateTodoStatus(parseInt(btn.dataset.todoRow, 10), btn.dataset.todoStatus);
  }
});

// History Modal Wiring
document.getElementById('btn-close-history').addEventListener('click', closeHistoryModal);
document.getElementById('history-modal').addEventListener('click', (e) => {
  if (e.target.id === 'history-modal') closeHistoryModal();
});
document.getElementById('btn-income-history').addEventListener('click', () => openHistoryModal(state.income[0]?.source || 'Primary Income'));
document.getElementById('btn-toggle-log-history').addEventListener('click', () => {
  const form = document.getElementById('history-log-form');
  form.classList.toggle('hidden');
  if (!form.classList.contains('hidden')) {
    document.getElementById('hist-input-date').value = new Date().toISOString().slice(0, 10);
  }
});
document.getElementById('btn-cancel-log-history').addEventListener('click', () => {
  document.getElementById('history-log-form').classList.add('hidden');
});
document.getElementById('history-log-form').addEventListener('submit', handleSaveHistoryEntry);
document.getElementById('history-modal-body').addEventListener('click', (e) => {
  const viewBtn = e.target.closest('[data-history-view]');
  if (viewBtn && state.historyTarget) {
    state.historyViewMode = viewBtn.dataset.historyView;
    renderHistoryModal(state, state.historyTarget);
    refreshIcons();
    return;
  }
  const monthBtn = e.target.closest('[data-history-month-pick]');
  if (monthBtn && state.historyTarget) {
    state.historySelectedMonth = parseInt(monthBtn.dataset.historyMonthPick, 10);
    renderHistoryModal(state, state.historyTarget);
    refreshIcons();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.getElementById('history-modal').classList.contains('hidden')) {
    closeHistoryModal();
  }
});

// Safe-to-Spend Card Wiring
document.getElementById('safe-to-spend-card').addEventListener('change', (e) => {
  if (e.target.id === 'sts-month-select') {
    state.safeToSpendMonth = e.target.value;
    state.stsCategoryFilter = 'all';
    renderSafeToSpendCard(state);
    refreshIcons();
  }
});

document.getElementById('safe-to-spend-card').addEventListener('click', (e) => {
  if (e.target.closest('#btn-toggle-quick-spend')) {
    state.showQuickSpendForm = !state.showQuickSpendForm;
    renderSafeToSpendCard(state);
    refreshIcons();
    return;
  }
  if (e.target.closest('#btn-cancel-quick-spend')) {
    state.showQuickSpendForm = false;
    renderSafeToSpendCard(state);
    refreshIcons();
    return;
  }
  if (e.target.closest('#btn-toggle-sts-txns')) {
    state.stsShowTxns = !(state.stsShowTxns !== false);
    renderSafeToSpendCard(state);
    refreshIcons();
    return;
  }
  const catBtn = e.target.closest('[data-sts-cat]');
  if (catBtn) {
    state.stsCategoryFilter = catBtn.dataset.stsCat || 'all';
    renderSafeToSpendCard(state);
    refreshIcons();
  }
});

document.getElementById('safe-to-spend-card').addEventListener('submit', (e) => {
  if (e.target.id === 'quick-spend-form') handleSaveQuickSpend(e);
});

// Cash Flow Historical Explorer Wiring
const showHistoryCheckbox = document.getElementById('toggle-show-history');
if (showHistoryCheckbox) {
  showHistoryCheckbox.addEventListener('change', (e) => {
    state.showCashFlowHistory = e.target.checked;
    renderCheckingHistoryPanel(state);
    refreshIcons();
  });
}

const checkingHistoryPanel = document.getElementById('checking-history-panel');
if (checkingHistoryPanel) {
  checkingHistoryPanel.addEventListener('click', (e) => {
    const yearBtn = e.target.closest('[data-history-year]');
    if (yearBtn) {
      state.historyLedgerYear = yearBtn.dataset.historyYear;
      renderCheckingHistoryPanel(state);
      refreshIcons();
      return;
    }
    const monthBtn = e.target.closest('[data-toggle-history-month]');
    if (monthBtn) {
      const mk = monthBtn.dataset.toggleHistoryMonth;
      if (state.expandedHistoryMonths.has(mk)) state.expandedHistoryMonths.delete(mk);
      else state.expandedHistoryMonths.add(mk);
      renderCheckingHistoryPanel(state);
      refreshIcons();
      return;
    }
    if (e.target.closest('#btn-history-expand-all')) {
      const grouped = groupCheckingHistory(state.checkingLedger, state.rateHistory, state.historyLedgerQuery);
      const activeYear = grouped.years.find((y) => y.year === state.historyLedgerYear) || grouped.years[0];
      if (activeYear) {
        const allOpen = activeYear.months.every((m) => state.expandedHistoryMonths.has(m.monthKey));
        activeYear.months.forEach((m) => {
          if (allOpen) state.expandedHistoryMonths.delete(m.monthKey);
          else state.expandedHistoryMonths.add(m.monthKey);
        });
        renderCheckingHistoryPanel(state);
        refreshIcons();
      }
    }
  });
  checkingHistoryPanel.addEventListener('input', (e) => {
    if (e.target.id === 'input-history-search') {
      state.historyLedgerQuery = e.target.value;
      renderCheckingHistoryPanel(state);
      refreshIcons();
      const inp = document.getElementById('input-history-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }
  });
}

async function handleMarkSyncDigestRead() {
  const digest = buildSyncDigest(state.syncLog);
  if (!digest.allUnreadRows.length) return;
  const now = new Date();
  const readAt =
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ` +
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const updates = [];
  digest.allUnreadRows.forEach((r) => {
    updates.push({ range: `Sync_Log!C${r}`, values: [['Read']] });
    updates.push({ range: `Sync_Log!H${r}`, values: [[readAt]] });
  });

  try {
    await batchUpdateCells(state.config.SPREADSHEET_ID, state.accessToken, updates, handleSignOut);
    state.syncLog.forEach((item) => {
      if (digest.allUnreadRows.includes(item.row)) {
        item.status = 'Read';
        item.readAt = readAt;
      }
    });
    state.showSyncHistory = false;
    renderSyncDigestBanner(state);
    refreshIcons();
    showToast('Sync digest marked as read. Next sync will start fresh.');
  } catch (err) {
    showToast(err.message || 'Failed to mark sync digest as read.', true);
  }
}

const syncDigestBanner = document.getElementById('sync-digest-banner');
if (syncDigestBanner) {
  syncDigestBanner.addEventListener('click', (e) => {
    if (e.target.closest('#btn-toggle-sync-history')) {
      state.showSyncHistory = !state.showSyncHistory;
      renderSyncDigestBanner(state);
      refreshIcons();
      return;
    }
    const markBtn = e.target.closest('#btn-mark-sync-read');
    if (markBtn) {
      markBtn.disabled = true;
      handleMarkSyncDigestRead();
    }
  });
}

refreshIcons();
