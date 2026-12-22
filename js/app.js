import { loadConfig } from './config.js?v=20261220a';
import {
  requestGoogleToken,
  verifyAuthorizedUser,
  revokeGoogleToken,
  saveAuthSession,
  loadAuthSession,
  clearAuthSession,
  getLastAuthEmail
} from './auth.js?v=20261218c';
import {
  fetchAllSheetData,
  fetchMomSheetData,
  fetchAnthonySheetData,
  markAnthonyWatchItem,
  promoteWatchItemToLinksArchive,
  batchUpdateCells,
  appendRow
} from './sheets.js?v=20261220a';
import {
  renderWatchLinksTab,
  destroyYouTubePlayer,
  markAnthonySyncSeen,
  getNextUnwatchedYouTubeItem,
  getFilteredYouTubeQueue
} from './watch-links.js?v=20261220a';
import { renderRetirementTab, computeRetirementModel, isLiveEtfHolding } from './retirement.js?v=20261220b';
import {
  groupBillsIntoBuckets,
  renderKpis,
  renderProjectorTab,
  renderCheckingHistoryPanel,
  groupCheckingHistory,
  renderSafeToSpendCard,
  renderBillsView,
  renderMortgageTab,
  renderActionItemsBanner,
  renderSyncDigestBanner,
  buildSyncDigest,
  renderRewardsTab,
  getHistoryForItem,
  renderHistoryModal,
  renderVaultTab,
  renderTabNotificationDots,
  refreshIcons
} from './ui.js?v=20261220b';
import { renderCardsOverviewAndTables } from './cards-view.js?v=20261218c';
import {
  renderMomTab,
  buildTaxExportDataset,
  downloadMomTaxCsv,
  openMomTaxPrintView
} from './mom.js?v=20261218c';
import { encryptVaultPayload, decryptVaultPayload, cleanDigits } from './vault.js?v=20261218c';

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
  editTarget: null,
  selectedCardActivityIdx: null,
  cardActivityPeriod: 'last10',
  momLoaded: false,
  momLoading: false,
  momError: '',
  momLastSynced: '',
  momSummary: [],
  momBillsLedger: [],
  momRentBreakdown: [],
  momVettingLog: [],
  momSubView: 'pending',
  momTaxYear: '',
  momTaxMedicalOnly: true,
  momLedgerProvider: 'all',
  momLedgerStatus: 'all',
  retirementPortfolio: [],
  retirementSweepAmount: null,
  retirementSweepMode: 'internal',
  retirementEditTarget: null,
  showCustomCitForm: false,
  anthonyLoaded: false,
  anthonyLoading: false,
  anthonyError: '',
  anthonyLastSynced: '',
  watchQueue: [],
  cleanedLinks: [],
  sharedLinks: [],
  anthonySyncLog: [],
  watchSubView: 'youtube',
  watchYtFilter: 'all',
  watchShowWatched: false,
  watchAutoAdvance: true,
  watchActiveVideoRow: null,
  watchSocialFilter: 'all',
  watchShowWatchedSocial: false,
  watchLinksSource: 'cleaned',
  watchLinksQuery: '',
  watchLinksCategory: 'all',
  watchLinksIntent: 'all',
  watchLinksStatus: 'all',
  watchLinksSort: 'mentions'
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
  renderCardsOverviewAndTables(state);
  renderMortgageTab(state);
  renderRewardsTab(state);
  renderVaultTab(state);
  renderRetirementTab(state);
  renderTabNotificationDots(state);
  if (state.activeTab === 'mom') renderMomTab(state);
  if (state.activeTab === 'watch') renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
  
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
    renderTabNotificationDots(state);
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
    if (!state.anthonyLoading && state.config.ANTHONY_SPREADSHEET_ID) {
      syncAnthonyFromSheets({ silent: true });
    }
  } catch (err) {
    showToast(err.message || 'Failed to sync from Google Sheets.', true);
  } finally {
    loader.classList.add('hidden');
  }
}

async function syncMomFromSheets() {
  if (!state.accessToken || !state.config.MOM_SPREADSHEET_ID) return;
  state.momLoading = true;
  state.momError = '';
  renderMomTab(state);
  refreshIcons();
  try {
    const parsed = await fetchMomSheetData(
      state.config.MOM_SPREADSHEET_ID,
      state.accessToken,
      handleSignOut
    );
    state.momSummary = parsed.momSummary;
    state.momBillsLedger = parsed.momBillsLedger;
    state.momRentBreakdown = parsed.momRentBreakdown;
    state.momVettingLog = parsed.momVettingLog;
    state.momLoaded = true;
    const now = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    state.momLastSynced = 'Synced ' + now;
    showToast("Synced Charlotte's standalone sheet (CAD).");
  } catch (err) {
    state.momError = err.message || "Failed to load Charlotte's Google Sheet.";
    showToast(state.momError, true);
  } finally {
    state.momLoading = false;
    renderMomTab(state);
    refreshIcons();
  }
}

function getWatchCallbacks() {
  return {
    onAutoMarkWatched: (item) => {
      handleMarkWatchItem(item.row, 'Watched', { advance: false, silent: false });
    },
    onAutoAdvance: (item) => {
      const next = getNextUnwatchedYouTubeItem(state, item.row);
      if (next) {
        state.watchActiveVideoRow = next.row;
        renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
        refreshIcons();
      }
    }
  };
}

async function syncAnthonyFromSheets({ silent = false } = {}) {
  if (!state.accessToken || !state.config.ANTHONY_SPREADSHEET_ID) return;
  state.anthonyLoading = true;
  state.anthonyError = '';
  if (!silent && state.activeTab === 'watch') {
    renderWatchLinksTab(state, getWatchCallbacks());
    refreshIcons();
  }
  try {
    const parsed = await fetchAnthonySheetData(
      state.config.ANTHONY_SPREADSHEET_ID,
      state.accessToken,
      handleSignOut
    );
    state.watchQueue = parsed.watchQueue;
    state.cleanedLinks = parsed.cleanedLinks;
    state.sharedLinks = parsed.sharedLinks;
    state.anthonySyncLog = parsed.anthonySyncLog;
    state.anthonyLoaded = true;
    const now = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    state.anthonyLastSynced = 'Synced ' + now;
    if (state.activeTab === 'watch') {
      markAnthonySyncSeen(state);
      renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
    }
    renderTabNotificationDots(state);
    refreshIcons();
    if (!silent) showToast("Synced Anthony's Watch Queue & Shared Links.");
  } catch (err) {
    state.anthonyError = err.message || "Failed to load Anthony's Watch & Links Sheet.";
    if (!silent) showToast(state.anthonyError, true);
    if (state.activeTab === 'watch') {
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
    }
  } finally {
    state.anthonyLoading = false;
  }
}

async function handleMarkWatchItem(rowNumber, nextStatus, { advance = false, silent = false } = {}) {
  const item = (state.watchQueue || []).find((q) => q.row === rowNumber);
  if (!item) return;
  const isWatched = /^watched$/i.test(nextStatus);
  const todayIso = isWatched ? new Date().toISOString().slice(0, 10) : '';

  const prevStatus = item.watchedStatus;
  const prevIsWatched = item.isWatched;
  const prevDateWatched = item.dateWatched;

  item.watchedStatus = nextStatus;
  item.isWatched = isWatched;
  item.dateWatched = todayIso;

  if (advance && item.isYouTube) {
    const next = getNextUnwatchedYouTubeItem(state, rowNumber);
    state.watchActiveVideoRow = next ? next.row : null;
  }

  renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
  renderTabNotificationDots(state);
  refreshIcons();

  try {
    await markAnthonyWatchItem(
      state.config.ANTHONY_SPREADSHEET_ID,
      state.accessToken,
      rowNumber,
      nextStatus,
      todayIso,
      handleSignOut
    );
    if (!silent) {
      showToast(isWatched ? `Marked watched: ${item.title.slice(0, 42)}` : 'Marked as Unwatched.');
    }
  } catch (err) {
    item.watchedStatus = prevStatus;
    item.isWatched = prevIsWatched;
    item.dateWatched = prevDateWatched;
    renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
    renderTabNotificationDots(state);
    refreshIcons();
    showToast(err.message || 'Failed to update Watch Queue in Google Sheets.', true);
  }
}

async function handlePromoteWatchItem(rowNumber) {
  const item = (state.watchQueue || []).find((q) => q.row === rowNumber);
  if (!item) return;
  try {
    await promoteWatchItemToLinksArchive(
      state.config.ANTHONY_SPREADSHEET_ID,
      state.accessToken,
      item,
      handleSignOut
    );
    state.cleanedLinks.unshift({
      row: (state.cleanedLinks.length || 0) + 10,
      dateLogged: new Date().toISOString().slice(0, 10),
      actionable: 'Yes',
      category: 'Video / Inspiration',
      subTag: item.mediaType || item.platform || 'YouTube',
      intent: 'Inspo / Just Sharing',
      title: item.title,
      url: item.url,
      sender: 'Anthony',
      mentionCount: item.mentionCount || 1,
      status: 'Idea',
      currentPrice: '',
      targetPrice: '',
      notes: '',
      sourceTab: 'Cleaned Links Archive'
    });
    renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
    refreshIcons();
    showToast(`Promoted "${item.title.slice(0, 38)}" to Cleaned Links Archive.`);
  } catch (err) {
    showToast(err.message || 'Failed to promote item to Links Archive.', true);
  }
}

async function handleInitiateCitTransfer(suggestionIdx, customAmount = null) {
  const sug = state._latestSuggestions[suggestionIdx];
  if (!sug) return;

  const amount = customAmount && customAmount > 0 ? Number(customAmount.toFixed(2)) : Number(sug.totalNeeded.toFixed(2));
  const bufferUsed = Number(Math.max(0, amount - sug.shortfallNeeded).toFixed(2));
  const isCustom = Math.abs(amount - sug.totalNeeded) > 0.009;

  try {
    const note = isCustom
      ? `Custom/rounded transfer (suggested $${sug.totalNeeded.toFixed(2)}); covers through ${sug.nextPaycheckDate} paycheck`
      : `Covers through ${sug.nextPaycheckDate} paycheck (shortfall $${sug.shortfallNeeded.toFixed(2)} + buffer $${sug.bufferNeeded.toFixed(2)})`;
    await appendRow(
      state.config.SPREADSHEET_ID,
      state.accessToken,
      'CIT_Transfers!A:F',
      [sug.date, amount, sug.shortfallNeeded, bufferUsed, 'Initiated', note],
      handleSignOut
    );
    await syncFromSheets();
    showToast(`Logged $${amount.toFixed(2)} reserve transfer — timeline updated!`);
  } catch (err) {
    showToast(err.message || 'Failed to log CIT transfer.', true);
  }
}

async function handleLogCustomCitTransfer(dateStr, amountVal, noteVal) {
  const amount = Number((parseFloat(amountVal) || 0).toFixed(2));
  if (!(amount > 0)) {
    showToast('Enter a valid transfer amount.', true);
    return;
  }
  try {
    await appendRow(
      state.config.SPREADSHEET_ID,
      state.accessToken,
      'CIT_Transfers!A:F',
      [dateStr, amount, 0, amount, 'Initiated', noteVal || 'Custom CIT reserve transfer'],
      handleSignOut
    );
    state.showCustomCitForm = false;
    await syncFromSheets();
    showToast(`Logged custom $${amount.toFixed(2)} CIT transfer!`);
  } catch (err) {
    showToast(err.message || 'Failed to log custom CIT transfer.', true);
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
      frame.src = './vacation/index.html?v=20261218c';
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

async function activateAuthenticatedUser(token, user) {
  state.accessToken = token;
  state.userEmail = user.email;
  state.userRole = user.role;
  state.userDisplayName = user.displayName || user.email;

  if (user.role === 'vacation' || user.defaultArea === 'vacation') {
    openVacationArea();
    return;
  }

  try {
    sessionStorage.setItem('mypfc_vacation_auth', '1');
  } catch (_) {}

  const sheetUrl = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(state.config.SPREADSHEET_ID) + '/edit';
  const emailEl = document.getElementById('user-email-badge');
  if (emailEl) emailEl.textContent = user.email;
  const moreEmailEl = document.getElementById('more-sheet-email');
  if (moreEmailEl) moreEmailEl.textContent = user.email;
  const sheetEl = document.getElementById('link-open-sheet');
  if (sheetEl) sheetEl.href = sheetUrl;
  const moreSheetEl = document.getElementById('link-more-sheet');
  if (moreSheetEl) moreSheetEl.href = sheetUrl;

  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('vacation-shell').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  await syncFromSheets();
}

function updateLoginHintUi() {
  const lastEmail = getLastAuthEmail();
  const switchBtn = document.getElementById('btn-google-switch-account');
  if (switchBtn) {
    switchBtn.classList.toggle('hidden', !lastEmail);
  }
}

function handleSignIn(forceAccountPicker = false) {
  clearLoginError();
  const options = forceAccountPicker ? { prompt: 'select_account', hint: '' } : {};
  requestGoogleToken(
    state.config.CLIENT_ID,
    async (token, expiresIn) => {
      const btnLabel = document.getElementById('signin-btn-label');
      btnLabel.textContent = 'Verifying account...';
      try {
        const user = await verifyAuthorizedUser(token, state.config.AUTHORIZED_USERS || state.config.ALLOWED_EMAIL_HASH);
        saveAuthSession(token, expiresIn, user);
        btnLabel.textContent = 'Sign in with Google';
        await activateAuthenticatedUser(token, user);
      } catch (err) {
        clearAuthSession(false);
        showLoginError(err.message || 'Authentication failed.');
        btnLabel.textContent = 'Sign in with Google';
      }
    },
    (errMsg) => {
      showLoginError(errMsg);
    },
    options
  );
}

async function tryRestoreSavedSession() {
  updateLoginHintUi();
  const saved = loadAuthSession();
  if (!saved) return;
  const btnLabel = document.getElementById('signin-btn-label');
  if (btnLabel) btnLabel.textContent = 'Restoring session...';
  try {
    await activateAuthenticatedUser(saved.accessToken, saved.user);
  } catch (_) {
    clearAuthSession(false);
  } finally {
    if (btnLabel) btnLabel.textContent = 'Sign in with Google';
  }
}

function handleSignOut() {
  revokeGoogleToken(state.accessToken);
  clearAuthSession(false);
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
  state.selectedCardActivityIdx = null;
  state.cardActivityPeriod = 'last10';
  state.momLoaded = false;
  state.momLoading = false;
  state.momError = '';
  state.momLastSynced = '';
  state.momSummary = [];
  state.momBillsLedger = [];
  state.momRentBreakdown = [];
  state.momVettingLog = [];
  state.retirementPortfolio = [];
  state.retirementSweepAmount = null;
  state.retirementEditTarget = null;
  destroyYouTubePlayer();
  state.anthonyLoaded = false;
  state.anthonyLoading = false;
  state.anthonyError = '';
  state.anthonyLastSynced = '';
  state.watchQueue = [];
  state.cleanedLinks = [];
  state.sharedLinks = [];
  state.anthonySyncLog = [];
  state.watchActiveVideoRow = null;

  [
    'projector-tbody',
    'cards-summary-strip',
    'card-activity-panel',
    'mom-panel-root',
    'watch-panel-root',
    'retirement-panel-root',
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
  updateLoginHintUi();
  showToast('Signed out and cleared session.');
}

function openEditModal(type, index) {
  const modal = document.getElementById('edit-modal');
  const title = document.getElementById('edit-modal-title');
  const quickPay = document.getElementById('quick-pay-group');
  const autopayGroup = document.getElementById('field-autopay-group');
  const stmtPlanGroup = document.getElementById('field-statement-plan-group');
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
    if (stmtPlanGroup) stmtPlanGroup.classList.add('hidden');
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
    if (stmtPlanGroup) stmtPlanGroup.classList.remove('hidden');
    expGroup.classList.toggle('hidden', !c.isZeroApr);
    statusGroup.classList.remove('hidden');
    notesGroup.classList.remove('hidden');
    document.getElementById('input-amount').value = c.currentBalance;
    document.getElementById('input-next-autopay').value = c.nextAutopayAmount;
    document.getElementById('input-due-day').value = c.dueDay || '';
    const closeInp = document.getElementById('input-statement-close-day');
    if (closeInp) closeInp.value = c.statementCloseDay || '';
    const planInp = document.getElementById('input-plan-installment');
    if (planInp) planInp.value = c.planMonthlyInstallment || 0;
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
    if (stmtPlanGroup) stmtPlanGroup.classList.add('hidden');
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
      const closeDayVal = parseInt(document.getElementById('input-statement-close-day')?.value, 10);
      const statementCloseDay = Number.isFinite(closeDayVal) && closeDayVal >= 1 && closeDayVal <= 31 ? closeDayVal : '';
      const planInstallment = parseFloat(document.getElementById('input-plan-installment')?.value) || 0;
      const expires = item.isZeroApr ? document.getElementById('input-expires').value.trim() : item.promoExpires;
      updates = [
        { range: `Credit_Cards!E${item.row}:G${item.row}`, values: [[amount, expires, dueDay]] },
        { range: `Credit_Cards!I${item.row}`, values: [[nextAutopay]] },
        { range: `Credit_Cards!L${item.row}:O${item.row}`, values: [[status, notes, statementCloseDay, planInstallment]] }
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
  const prevTab = state.activeTab;
  state.activeTab = tabName;
  if (prevTab === 'watch' && tabName !== 'watch') {
    destroyYouTubePlayer();
  }
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    const isMom = btn.dataset.tab === 'mom';
    const isWatch = btn.dataset.tab === 'watch';
    btn.classList.toggle('border-teal-500', active && isMom);
    btn.classList.toggle('border-rose-500', active && isWatch);
    btn.classList.toggle('border-indigo-500', active && !isMom && !isWatch);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('border-transparent', !active);
    if (!isMom && !isWatch) btn.classList.toggle('text-slate-400', !active);
  });
  ['projector', 'bills', 'cards', 'rewards', 'vault', 'mortgage', 'retirement', 'mom', 'watch'].forEach((name) => {
    const el = document.getElementById('panel-' + name);
    if (el) el.classList.toggle('hidden', name !== tabName);
  });
  const secondaryTabs = new Set(['rewards', 'vault', 'mortgage', 'mom', 'watch']);
  document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
    const t = btn.dataset.mobileTab;
    const isActive = t ? t === tabName : secondaryTabs.has(tabName);
    btn.classList.toggle('text-indigo-400', isActive);
    btn.classList.toggle('text-slate-400', !isActive);
  });
  if (tabName === 'mom') {
    renderMomTab(state);
    refreshIcons();
    if (!state.momLoaded && !state.momLoading && state.accessToken) {
      syncMomFromSheets();
    }
  } else if (tabName === 'watch') {
    if (state.anthonyLoaded) {
      markAnthonySyncSeen(state);
      renderTabNotificationDots(state);
    }
    renderWatchLinksTab(state, getWatchCallbacks());
    refreshIcons();
    if (!state.anthonyLoaded && !state.anthonyLoading && state.accessToken) {
      syncAnthonyFromSheets({ silent: false });
    }
  }
}

// Event Wiring
document.getElementById('btn-google-signin').addEventListener('click', () => handleSignIn(false));
const switchAcctBtn = document.getElementById('btn-google-switch-account');
if (switchAcctBtn) switchAcctBtn.addEventListener('click', () => handleSignIn(true));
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

const cardsPanelEl = document.getElementById('panel-cards');
if (cardsPanelEl) {
  cardsPanelEl.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-card]');
    if (editBtn) {
      e.stopPropagation();
      openEditModal('card', parseInt(editBtn.dataset.editCard, 10));
      return;
    }
    const periodBtn = e.target.closest('[data-card-period]');
    if (periodBtn) {
      state.cardActivityPeriod = periodBtn.dataset.cardPeriod || 'last10';
      renderCardsOverviewAndTables(state);
      refreshIcons();
      return;
    }
    const inspectEl = e.target.closest('[data-inspect-card]');
    if (inspectEl) {
      const idx = parseInt(inspectEl.dataset.inspectCard, 10);
      if (Number.isFinite(idx)) {
        state.selectedCardActivityIdx = idx;
        renderCardsOverviewAndTables(state);
        refreshIcons();
      }
    }
  });
}

// Charlotte (CAD) Isolated Tab Wiring
const momPanelRoot = document.getElementById('mom-panel-root');
if (momPanelRoot) {
  momPanelRoot.addEventListener('click', async (e) => {
    if (e.target.closest('#btn-mom-sync')) {
      syncMomFromSheets();
      return;
    }
    const subBtn = e.target.closest('[data-mom-subview]');
    if (subBtn) {
      state.momSubView = subBtn.dataset.momSubview || 'pending';
      renderMomTab(state);
      refreshIcons();
      return;
    }
    const yrBtn = e.target.closest('[data-mom-tax-year]');
    if (yrBtn) {
      state.momTaxYear = yrBtn.dataset.momTaxYear;
      renderMomTab(state);
      refreshIcons();
      return;
    }
    if (e.target.closest('#btn-mom-download-csv')) {
      const ds = buildTaxExportDataset(
        state.momBillsLedger,
        state.momTaxYear,
        state.momTaxMedicalOnly !== false
      );
      if (!ds.rows.length) {
        showToast('No paid entries to export for this tax year.', true);
        return;
      }
      downloadMomTaxCsv(ds);
      showToast(`Downloaded Charlotte_${ds.taxYear} CRA tax CSV (${ds.rows.length} payments).`);
      return;
    }
    if (e.target.closest('#btn-mom-print-tax')) {
      const ds = buildTaxExportDataset(
        state.momBillsLedger,
        state.momTaxYear,
        state.momTaxMedicalOnly !== false
      );
      const ok = openMomTaxPrintView(ds);
      if (!ok) showToast('Popup blocked — allow popups to open the print summary.', true);
      return;
    }
    const copyBtn = e.target.closest('[data-mom-copy]');
    if (copyBtn) {
      const val = copyBtn.dataset.momCopy || '';
      if (!val) return;
      try {
        await navigator.clipboard.writeText(val);
        showToast(`Copied: ${val}`);
      } catch (_) {
        showToast(`Copy blocked by browser: ${val}`, true);
      }
    }
  });

  momPanelRoot.addEventListener('change', (e) => {
    if (e.target.id === 'toggle-mom-medical-only') {
      state.momTaxMedicalOnly = e.target.checked;
      renderMomTab(state);
      refreshIcons();
      return;
    }
    if (e.target.id === 'select-mom-ledger-provider') {
      state.momLedgerProvider = e.target.value;
      renderMomTab(state);
      refreshIcons();
      return;
    }
    if (e.target.id === 'select-mom-ledger-status') {
      state.momLedgerStatus = e.target.value;
      renderMomTab(state);
      refreshIcons();
    }
  });
}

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
    renderTabNotificationDots(state);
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

// =============================================================================
// RETIREMENT PORTFOLIO TAB HANDLERS & SESSION AUTO-RESTORE
// =============================================================================

function openRetirementModal(idx) {
  const h = (state.retirementPortfolio || [])[idx];
  if (!h) return;
  state.retirementEditTarget = h;

  const isEtf = isLiveEtfHolding(h);
  const isHorizons = String(h.ticker).toUpperCase() === 'HORIZONS';

  document.getElementById('ret-modal-title').textContent = `Update ${h.ticker}`;
  document.getElementById('ret-modal-subtitle').textContent = `${h.account} · ${h.name}`;

  const sharesGroup = document.getElementById('ret-field-shares-group');
  const balGroup = document.getElementById('ret-field-balance-group');
  const floorGroup = document.getElementById('ret-field-floor-group');

  sharesGroup.classList.toggle('hidden', !isEtf);
  balGroup.classList.toggle('hidden', isEtf);
  floorGroup.classList.toggle('hidden', !isHorizons);

  if (isEtf) {
    document.getElementById('ret-input-shares').value = h.shares || 0;
    const priceHint = document.getElementById('ret-live-price-hint');
    priceHint.textContent = h.price > 0
      ? `Live GOOGLEFINANCE price: $${h.price.toFixed(2)}/sh (auto-calculated in Sheet)`
      : 'Live price pulls automatically via GOOGLEFINANCE in Google Sheets.';
  } else {
    document.getElementById('ret-input-balance').value = (h.currentBalance || 0).toFixed(2);
  }

  if (isHorizons) {
    document.getElementById('ret-input-floor').value = h.floorAmount || 25000;
  }

  document.getElementById('ret-input-notes').value = h.notes || '';
  document.getElementById('retirement-modal').classList.remove('hidden');
  refreshIcons();
}

function closeRetirementModal() {
  document.getElementById('retirement-modal').classList.add('hidden');
  state.retirementEditTarget = null;
}

async function handleSaveRetirementEdit(e) {
  e.preventDefault();
  const h = state.retirementEditTarget;
  if (!h) return;

  const btn = document.getElementById('btn-save-ret-edit');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const isEtf = isLiveEtfHolding(h);
    const isHorizons = String(h.ticker).toUpperCase() === 'HORIZONS';
    const notes = document.getElementById('ret-input-notes').value.trim();
    const updates = [];

    if (isEtf) {
      const shares = Math.max(0, parseFloat(document.getElementById('ret-input-shares').value) || 0);
      // Only update F (Shares) and K (Notes) so GOOGLEFINANCE in G and =F*G in H stay untouched
      updates.push({ range: `Retirement_Portfolio!F${h.row}`, values: [[shares]] });
      updates.push({ range: `Retirement_Portfolio!K${h.row}`, values: [[notes]] });
    } else {
      const bal = Math.max(0, parseFloat(document.getElementById('ret-input-balance').value) || 0);
      updates.push({ range: `Retirement_Portfolio!F${h.row}:G${h.row}`, values: [[bal, 1]] });
      if (isHorizons) {
        const floor = Math.max(0, parseFloat(document.getElementById('ret-input-floor').value) || 25000);
        const todayIso = new Date().toISOString().slice(0, 10);
        const cleanedNotes = notes.replace(/\s*\[Updated\s+[^\]]+\]/gi, '').trim();
        const stampedNotes = cleanedNotes ? `${cleanedNotes} [Updated ${todayIso}]` : `[Updated ${todayIso}]`;
        updates.push({ range: `Retirement_Portfolio!J${h.row}:K${h.row}`, values: [[floor, stampedNotes]] });
      } else {
        updates.push({ range: `Retirement_Portfolio!K${h.row}`, values: [[notes]] });
      }
    }

    await batchUpdateCells(state.config.SPREADSHEET_ID, state.accessToken, updates, handleSignOut);
    closeRetirementModal();
    state.retirementSweepAmount = null;
    await syncFromSheets();
    showToast(`Updated ${h.ticker} in Retirement_Portfolio.`);
  } catch (err) {
    showToast(err.message || 'Failed to update retirement holding.', true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save to Google Sheets';
  }
}

const retRoot = document.getElementById('retirement-panel-root');
if (retRoot) {
  retRoot.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-retirement]');
    if (editBtn) {
      openRetirementModal(parseInt(editBtn.dataset.editRetirement, 10));
      return;
    }
    const modeBtn = e.target.closest('[data-sweep-mode]');
    if (modeBtn) {
      state.retirementSweepMode = modeBtn.dataset.sweepMode;
      renderRetirementTab(state);
      refreshIcons();
      return;
    }
    if (e.target.closest('#btn-sweep-fill-all')) {
      const m = computeRetirementModel(state.retirementPortfolio);
      state.retirementSweepAmount = m.fullSafeSurplusPlusCash;
      renderRetirementTab(state);
      refreshIcons();
      return;
    }
    if (e.target.closest('#btn-sweep-fill-cash')) {
      const m = computeRetirementModel(state.retirementPortfolio);
      state.retirementSweepAmount = Number(m.pcraCash.toFixed(2));
      renderRetirementTab(state);
      refreshIcons();
    }
  });

  retRoot.addEventListener('input', (e) => {
    if (e.target.id === 'input-retirement-sweep') {
      state.retirementSweepAmount = Math.max(0, parseFloat(e.target.value) || 0);
      renderRetirementTab(state);
      refreshIcons();
      const inp = document.getElementById('input-retirement-sweep');
      if (inp) {
        inp.focus();
        const len = String(inp.value).length;
        try { inp.setSelectionRange(len, len); } catch (_) {}
      }
    }
  });
}

const btnCloseRet = document.getElementById('btn-close-ret-modal');
if (btnCloseRet) btnCloseRet.addEventListener('click', closeRetirementModal);
const btnCancelRet = document.getElementById('btn-cancel-ret-modal');
if (btnCancelRet) btnCancelRet.addEventListener('click', closeRetirementModal);
const retForm = document.getElementById('retirement-edit-form');
if (retForm) retForm.addEventListener('submit', handleSaveRetirementEdit);

// Restore active OAuth session (~60 min TTL) automatically on reload / reopen
tryRestoreSavedSession();

// =============================================================================
// REDESIGNED MOBILE NAV, MORE SHEET, SYNC MODAL, GLANCE STRIP & CUSTOM CIT WIRING
// =============================================================================

function openSyncDigestModal() {
  renderSyncDigestBanner(state);
  const modal = document.getElementById('sync-digest-modal');
  if (modal) modal.classList.remove('hidden');
  refreshIcons();
}

function closeSyncDigestModal() {
  const modal = document.getElementById('sync-digest-modal');
  if (modal) modal.classList.add('hidden');
}

function openMoreSheet() {
  const modal = document.getElementById('more-sheet-modal');
  if (modal) modal.classList.remove('hidden');
  refreshIcons();
}

function closeMoreSheet() {
  const modal = document.getElementById('more-sheet-modal');
  if (modal) modal.classList.add('hidden');
}

// Mobile bottom nav clicks
document.querySelectorAll('[data-mobile-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchTab(btn.dataset.mobileTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

const btnOpenMore = document.getElementById('btn-open-more-sheet');
if (btnOpenMore) btnOpenMore.addEventListener('click', openMoreSheet);
const btnCloseMore = document.getElementById('btn-close-more-sheet');
if (btnCloseMore) btnCloseMore.addEventListener('click', closeMoreSheet);
const moreSheetModal = document.getElementById('more-sheet-modal');
if (moreSheetModal) {
  moreSheetModal.addEventListener('click', (e) => {
    if (e.target === moreSheetModal) closeMoreSheet();
    const tabBtn = e.target.closest('[data-more-tab]');
    if (tabBtn) {
      closeMoreSheet();
      switchTab(tabBtn.dataset.moreTab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}

const btnMoreVac = document.getElementById('btn-more-vacation');
if (btnMoreVac) {
  btnMoreVac.addEventListener('click', () => {
    closeMoreSheet();
    openVacationArea();
  });
}
const btnMoreSignout = document.getElementById('btn-more-signout');
if (btnMoreSignout) {
  btnMoreSignout.addEventListener('click', () => {
    closeMoreSheet();
    handleSignOut();
  });
}

// Sync Updates Modal triggers
const btnHeaderSyncModal = document.getElementById('btn-open-sync-modal');
if (btnHeaderSyncModal) btnHeaderSyncModal.addEventListener('click', openSyncDigestModal);
const btnCloseSyncModal = document.getElementById('btn-close-sync-modal');
if (btnCloseSyncModal) btnCloseSyncModal.addEventListener('click', closeSyncDigestModal);
const btnModalMarkRead = document.getElementById('btn-modal-mark-sync-read');
if (btnModalMarkRead) {
  btnModalMarkRead.addEventListener('click', async () => {
    btnModalMarkRead.disabled = true;
    await handleMarkSyncDigestRead();
    btnModalMarkRead.disabled = false;
  });
}
const syncModalEl = document.getElementById('sync-digest-modal');
if (syncModalEl) {
  syncModalEl.addEventListener('click', (e) => {
    if (e.target === syncModalEl) {
      closeSyncDigestModal();
      return;
    }
    if (e.target.closest('#btn-toggle-sync-history')) {
      state.showSyncHistory = !state.showSyncHistory;
      renderSyncDigestBanner(state);
      refreshIcons();
    }
  });
}

// 1-line Sync Digest pill opens modal
const syncBannerEl = document.getElementById('sync-digest-banner');
if (syncBannerEl) {
  syncBannerEl.addEventListener('click', (e) => {
    if (e.target.closest('#btn-open-sync-digest') || e.target.closest('#btn-open-sync-digest-pill')) {
      openSyncDigestModal();
    }
  });
}

// Glance Strip interactive navigation & quick spend
const glanceStrip = document.getElementById('dashboard-glance-strip');
if (glanceStrip) {
  glanceStrip.addEventListener('click', (e) => {
    const jumpBtn = e.target.closest('[data-jump-tab]');
    if (jumpBtn) {
      switchTab(jumpBtn.dataset.jumpTab);
      return;
    }
    if (e.target.closest('[data-quick-log-spend]')) {
      state.showQuickSpendForm = true;
      switchTab('bills');
      renderSafeToSpendCard(state);
      refreshIcons();
      return;
    }
    if (e.target.closest('#btn-glance-todos')) {
      const box = document.getElementById('action-items-banner');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

// Customizable / Rounded CIT Transfer controls (inline timeline + custom banner form)
const projTbodyEl = document.getElementById('projector-tbody');
if (projTbodyEl) {
  projTbodyEl.addEventListener('click', (e) => {
    const roundBtn = e.target.closest('[data-cit-round-idx]');
    if (roundBtn) {
      const idx = roundBtn.dataset.citRoundIdx;
      const val = roundBtn.dataset.citRoundVal;
      const inp = projTbodyEl.querySelector(`[data-cit-amount-input="${idx}"]`);
      if (inp) inp.value = val;
      return;
    }
    const logBtn = e.target.closest('[data-log-cit]');
    if (logBtn) {
      const idx = parseInt(logBtn.dataset.logCit, 10);
      const inp = projTbodyEl.querySelector(`[data-cit-amount-input="${idx}"]`);
      const customAmt = inp ? parseFloat(inp.value) : null;
      logBtn.disabled = true;
      handleInitiateCitTransfer(idx, customAmt).finally(() => {
        logBtn.disabled = false;
      });
    }
  });
}

const citBannerEl = document.getElementById('cit-recommendation-banner');
if (citBannerEl) {
  citBannerEl.addEventListener('click', (e) => {
    if (e.target.closest('#btn-toggle-custom-cit')) {
      state.showCustomCitForm = !state.showCustomCitForm;
      renderProjectorTab(state);
      refreshIcons();
      return;
    }
    if (e.target.closest('#btn-cancel-custom-cit')) {
      state.showCustomCitForm = false;
      renderProjectorTab(state);
      refreshIcons();
    }
  });
  citBannerEl.addEventListener('submit', (e) => {
    if (e.target.id === 'custom-cit-form') {
      e.preventDefault();
      const dt = document.getElementById('custom-cit-date')?.value || '';
      const amt = document.getElementById('custom-cit-amount')?.value || '';
      const note = document.getElementById('custom-cit-note')?.value.trim() || '';
      const subBtn = document.getElementById('btn-submit-custom-cit');
      if (subBtn) subBtn.disabled = true;
      handleLogCustomCitTransfer(dt, amt, note).finally(() => {
        if (subBtn) subBtn.disabled = false;
      });
    }
  });
}


// =============================================================================
// WATCH & LINKS TAB WIRING (ANTHONY'S SHARED VIDEOS & GIFT IDEAS)
// =============================================================================

const watchPanelRoot = document.getElementById('watch-panel-root');
if (watchPanelRoot) {
  watchPanelRoot.addEventListener('click', (e) => {
    if (e.target.closest('#btn-anthony-sync')) {
      syncAnthonyFromSheets({ silent: false });
      return;
    }

    const subBtn = e.target.closest('[data-watch-subview]');
    if (subBtn) {
      const nextSub = subBtn.dataset.watchSubview || 'youtube';
      if (state.watchSubView === 'youtube' && nextSub !== 'youtube') {
        destroyYouTubePlayer();
      }
      state.watchSubView = nextSub;
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }

    const ytFilterBtn = e.target.closest('[data-watch-yt-filter]');
    if (ytFilterBtn) {
      state.watchYtFilter = ytFilterBtn.dataset.watchYtFilter || 'all';
      const list = getFilteredYouTubeQueue(state);
      if (!list.some((x) => x.row === state.watchActiveVideoRow)) {
        state.watchActiveVideoRow = list[0]?.row || null;
      }
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }

    const openAndMarkBtn = e.target.closest('[data-watch-open-and-mark]');
    if (openAndMarkBtn) {
      const row = parseInt(openAndMarkBtn.dataset.watchOpenAndMark, 10);
      const url = openAndMarkBtn.dataset.watchUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      const item = (state.watchQueue || []).find((q) => q.row === row);
      if (item && !item.isWatched) {
        handleMarkWatchItem(row, 'Watched', { advance: item.isYouTube && state.watchAutoAdvance });
      }
      return;
    }

    const markNextBtn = e.target.closest('[data-watch-mark-and-next]');
    if (markNextBtn) {
      const row = parseInt(markNextBtn.dataset.watchMarkAndNext, 10);
      handleMarkWatchItem(row, 'Watched', { advance: true });
      return;
    }

    const markBtn = e.target.closest('[data-watch-mark-row]');
    if (markBtn) {
      e.stopPropagation();
      const row = parseInt(markBtn.dataset.watchMarkRow, 10);
      const nextStatus = markBtn.dataset.watchNextStatus || 'Watched';
      const isCurrent = row === state.watchActiveVideoRow && /^watched$/i.test(nextStatus) && !state.watchShowWatched;
      handleMarkWatchItem(row, nextStatus, { advance: isCurrent });
      return;
    }

    if (e.target.closest('[data-watch-skip]')) {
      const list = getFilteredYouTubeQueue(state);
      if (list.length > 1) {
        const idx = list.findIndex((q) => q.row === state.watchActiveVideoRow);
        const nextItem = list[(idx + 1) % list.length];
        if (nextItem) {
          state.watchActiveVideoRow = nextItem.row;
          renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
          refreshIcons();
        }
      }
      return;
    }

    const promoteBtn = e.target.closest('[data-watch-promote]');
    if (promoteBtn && !promoteBtn.disabled) {
      promoteBtn.disabled = true;
      handlePromoteWatchItem(parseInt(promoteBtn.dataset.watchPromote, 10));
      return;
    }

    const selectRowEl = e.target.closest('[data-watch-select-row]');
    if (selectRowEl) {
      const row = parseInt(selectRowEl.dataset.watchSelectRow, 10);
      if (Number.isFinite(row)) {
        state.watchActiveVideoRow = row;
        renderWatchLinksTab(state, getWatchCallbacks(), { preservePlayer: true });
        refreshIcons();
      }
      return;
    }

    const socFilterBtn = e.target.closest('[data-watch-social-filter]');
    if (socFilterBtn) {
      state.watchSocialFilter = socFilterBtn.dataset.watchSocialFilter || 'all';
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }

    const linksSourceBtn = e.target.closest('[data-watch-links-source]');
    if (linksSourceBtn) {
      state.watchLinksSource = linksSourceBtn.dataset.watchLinksSource || 'cleaned';
      state.watchLinksCategory = 'all';
      state.watchLinksIntent = 'all';
      state.watchLinksStatus = 'all';
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }

    const linksSortBtn = e.target.closest('[data-watch-links-sort]');
    if (linksSortBtn) {
      state.watchLinksSort = linksSortBtn.dataset.watchLinksSort || 'mentions';
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
    }
  });

  watchPanelRoot.addEventListener('change', (e) => {
    if (e.target.id === 'toggle-watch-autoadvance') {
      state.watchAutoAdvance = e.target.checked;
      return;
    }
    if (e.target.id === 'toggle-watch-show-watched') {
      state.watchShowWatched = e.target.checked;
      const list = getFilteredYouTubeQueue(state);
      if (!list.some((x) => x.row === state.watchActiveVideoRow)) {
        state.watchActiveVideoRow = list[0]?.row || null;
      }
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }
    if (e.target.id === 'toggle-watch-show-watched-social') {
      state.watchShowWatchedSocial = e.target.checked;
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }
    if (e.target.id === 'select-watch-links-cat') {
      state.watchLinksCategory = e.target.value;
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }
    if (e.target.id === 'select-watch-links-intent') {
      state.watchLinksIntent = e.target.value;
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      return;
    }
    if (e.target.id === 'select-watch-links-status') {
      state.watchLinksStatus = e.target.value;
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
    }
  });

  watchPanelRoot.addEventListener('input', (e) => {
    if (e.target.id === 'input-watch-links-search') {
      state.watchLinksQuery = e.target.value;
      renderWatchLinksTab(state, getWatchCallbacks());
      refreshIcons();
      const inp = document.getElementById('input-watch-links-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }
  });
}
