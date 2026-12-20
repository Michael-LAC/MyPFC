// Credit Cards Upgrade Module:
// - Expected Next Statement / Interest-Saving Balance computation
// - Statement-cycle window calculator (up to 1 month per cycle by Statement_Close_Day)
// - Interactive Card Activity Explorer (Last 10 Days default + Statement Period switcher)

import {
  computePromoMonthsLeft,
  computePromoMonthlyTarget,
  effectiveAutopayAmount
} from './projector.js?v=20261218c';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCurrency(num) {
  const n = Number(num) || 0;
  const abs = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return (n < 0 ? '-$' : '$') + abs;
}

function ordinalDay(day) {
  const n = parseInt(day, 10);
  if (!n) return '—';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return n + 'th';
  const mod10 = n % 10;
  if (mod10 === 1) return n + 'st';
  if (mod10 === 2) return n + 'nd';
  if (mod10 === 3) return n + 'rd';
  return n + 'th';
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoLocal(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function clampedDate(year, monthIndex, day) {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(Math.max(1, day), lastDay));
}

function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function shortDateLabel(iso) {
  const d = parseIsoLocal(iso);
  if (!d) return iso || '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function estimateCloseDayFromDueDay(dueDay) {
  const d = parseInt(dueDay, 10);
  if (!d || d < 1 || d > 31) return 1;
  // Credit card statements typically close ~25-27 days before due date (~4 days after prior due date)
  const est = d + 4;
  return est > 28 ? est - 28 : est;
}

export function getEffectiveCloseDay(card) {
  if (card && card.statementCloseDay >= 1 && card.statementCloseDay <= 31) {
    return { closeDay: card.statementCloseDay, isEstimated: false };
  }
  return { closeDay: estimateCloseDayFromDueDay(card?.dueDay), isEstimated: true };
}

/**
 * Generates non-overlapping statement periods (up to 1 month each) anchored to closeDay.
 * Index 0 = Current open cycle (day after last close -> next close).
 * Index 1 = Previous closed cycle, Index 2 = 2 cycles ago, etc.
 */
export function getCardStatementCycles(closeDay, count = 6, todayDate = new Date()) {
  const today = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  const y = today.getFullYear();
  const m = today.getMonth();

  const thisMonthClose = clampedDate(y, m, closeDay);
  // If today is on or before thisMonthClose, current cycle closes thisMonthClose;
  // otherwise current cycle closes next month's closeDay.
  let currentEndYear = y;
  let currentEndMonth = m;
  if (today > thisMonthClose) {
    currentEndMonth += 1;
    if (currentEndMonth > 11) {
      currentEndMonth = 0;
      currentEndYear += 1;
    }
  }

  const cycles = [];
  for (let i = 0; i < count; i++) {
    const endDate = clampedDate(currentEndYear, currentEndMonth - i, closeDay);
    const prevCloseDate = clampedDate(currentEndYear, currentEndMonth - i - 1, closeDay);
    const startDate = addDays(prevCloseDate, 1);

    const startIso = toIsoDate(startDate);
    const endIso = toIsoDate(endDate);
    const label =
      i === 0
        ? 'Current Cycle'
        : i === 1
        ? 'Last Cycle'
        : `${i} Cycles Ago`;

    cycles.push({
      id: `cycle-${i}`,
      index: i,
      label,
      rangeLabel: `${shortDateLabel(startIso)} – ${shortDateLabel(endIso)}`,
      startIso,
      endIso,
      prevCloseIso: toIsoDate(prevCloseDate),
      isCurrent: i === 0
    });
  }
  return cycles;
}

export function getLastNDaysWindow(days = 10, todayDate = new Date()) {
  const today = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  const start = addDays(today, -(days - 1));
  const startIso = toIsoDate(start);
  const endIso = toIsoDate(today);
  return {
    id: 'last10',
    label: `Last ${days} Days`,
    rangeLabel: `${shortDateLabel(startIso)} – ${shortDateLabel(endIso)}`,
    startIso,
    endIso
  };
}

export function matchTransactionsForCard(card, transactionsAudit) {
  if (!card) return [];
  const last4 = String(card.last4 || '').trim();
  const normName = String(card.name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  return (transactionsAudit || [])
    .filter((tx) => {
      const used = String(tx.cardUsed || '');
      if (last4 && last4.length >= 4 && used.includes(last4)) return true;
      if (normName) {
        const normUsed = used
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
        if (normUsed && (normUsed.includes(normName) || normName.includes(normUsed))) return true;
      }
      return false;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Computes Expected Next Statement / Interest-Saving Balance for a card.
 */
export function computeExpectedNextStatement(card, cardTxns, todayDate = new Date()) {
  const { closeDay, isEstimated } = getEffectiveCloseDay(card);
  const cycles = getCardStatementCycles(closeDay, 2, todayDate);
  const currentCycle = cycles[0];

  const currentCycleTxns = (cardTxns || []).filter(
    (t) => t.date >= currentCycle.startIso && t.date <= currentCycle.endIso
  );
  const currentCycleSpend = currentCycleTxns.reduce((s, t) => s + (t.amount || 0), 0);

  const isIsbRule = /interest\s*saving|plan|installment/i.test(card.autopayRule || '');
  const planInstallment = Number(card.planMonthlyInstallment) || 0;
  const confirmedAutopay = effectiveAutopayAmount(card);
  const currentBalance = Number(card.currentBalance) || 0;

  // Check if the previous statement's autopay already drafted after the last close date
  const alreadyDraftedSinceClose =
    Boolean(card.lastDraftDate) && card.lastDraftDate >= currentCycle.prevCloseIso;

  let expectedAmount = 0;
  let label = isIsbRule || planInstallment > 0 ? 'Est. Interest-Saving' : 'Est. Next Stmt';
  let basis = '';

  if (card.isZeroApr) {
    label = 'Next Min / Plan';
    expectedAmount = planInstallment > 0 ? planInstallment : confirmedAutopay;
    basis = planInstallment > 0 ? 'Monthly plan installment' : '0% APR promo minimum';
  } else if (planInstallment > 0) {
    expectedAmount = currentCycleSpend + planInstallment;
    basis = `${formatCurrency(currentCycleSpend)} cycle spend + ${formatCurrency(planInstallment)} plan`;
  } else {
    // Unbilled balance accrued since last statement close
    const unbilledFromBal = alreadyDraftedSinceClose
      ? currentBalance
      : Math.max(0, currentBalance - confirmedAutopay);
    // Use the higher of unbilled balance delta or logged cycle spend (handles timing lags cleanly)
    expectedAmount = Math.max(unbilledFromBal, currentCycleSpend);
    if (alreadyDraftedSinceClose) {
      basis = 'Current bal (prior stmt paid)';
    } else if (unbilledFromBal >= currentCycleSpend) {
      basis = confirmedAutopay > 0 ? 'Live bal minus pending autopay' : 'Live balance';
    } else {
      basis = `${currentCycleTxns.length} logged cycle purchase${currentCycleTxns.length === 1 ? '' : 's'}`;
    }
  }

  return {
    expectedAmount: Number(expectedAmount.toFixed(2)),
    label,
    basis,
    closeDay,
    isEstimatedClose: isEstimated,
    currentCycle,
    currentCycleSpend: Number(currentCycleSpend.toFixed(2)),
    currentCycleCount: currentCycleTxns.length,
    planInstallment,
    isIsbRule
  };
}

export function renderCardsOverviewAndTables(state) {
  const indexed = (state.cards || []).map((c, idx) => {
    const txns = matchTransactionsForCard(c, state.transactionsAudit);
    const est = computeExpectedNextStatement(c, txns);
    return { ...c, originalIndex: idx, _txns: txns, _est: est };
  });

  const promo = indexed
    .filter((c) => c.isZeroApr)
    .sort((a, b) => (a.promoExpires || '9999').localeCompare(b.promoExpires || '9999'));
  const standard = indexed
    .filter((c) => !c.isZeroApr)
    .sort((a, b) => (a.dueDay || 99) - (b.dueDay || 99));

  // Default selected card for the Activity Explorer if none picked yet
  if (
    (state.selectedCardActivityIdx === null || state.selectedCardActivityIdx === undefined) &&
    indexed.length > 0
  ) {
    const preferred = standard.find((c) => c.currentBalance > 0) || indexed[0];
    state.selectedCardActivityIdx = preferred.originalIndex;
  }

  // Top Summary Strip
  const summaryEl = document.getElementById('cards-summary-strip');
  if (summaryEl) {
    const totalBal = indexed.reduce((s, c) => s + c.currentBalance, 0);
    const totalAutopay = indexed.reduce((s, c) => s + effectiveAutopayAmount(c), 0);
    const totalEstNext = standard.reduce((s, c) => s + c._est.expectedAmount, 0);
    const totalPromoBal = promo.reduce((s, c) => s + c.currentBalance, 0);

    summaryEl.innerHTML = `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
        <p class="text-[11px] text-slate-400 font-medium">Total Card Balances</p>
        <p class="text-lg sm:text-xl font-mono font-bold text-white mt-0.5">${formatCurrency(totalBal)}</p>
        <p class="text-[11px] text-slate-500">${indexed.length} tracked cards (live Plaid)</p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
        <p class="text-[11px] text-slate-400 font-medium">Confirmed Next Autopays</p>
        <p class="text-lg sm:text-xl font-mono font-bold text-indigo-300 mt-0.5">${formatCurrency(totalAutopay)}</p>
        <p class="text-[11px] text-slate-500">Scheduled drafts from statements</p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
        <p class="text-[11px] text-slate-400 font-medium">Est. Next Stmt / ISB</p>
        <p class="text-lg sm:text-xl font-mono font-bold text-sky-300 mt-0.5">${formatCurrency(totalEstNext)}</p>
        <p class="text-[11px] text-slate-500">Accruing on standard cards</p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
        <p class="text-[11px] text-slate-400 font-medium">0% APR Promo Debt</p>
        <p class="text-lg sm:text-xl font-mono font-bold text-amber-300 mt-0.5">${formatCurrency(totalPromoBal)}</p>
        <p class="text-[11px] text-slate-500">${promo.length} promo balance${promo.length === 1 ? '' : 's'}</p>
      </div>
    `;
  }

  // 1. Standard Credit Cards Table
  const otherTbody = document.getElementById('other-cards-tbody');
  if (otherTbody) {
    otherTbody.innerHTML = standard
      .map((c) => {
        const isSelected = state.selectedCardActivityIdx === c.originalIndex;
        const closeLabel = `${c._est.isEstimatedClose ? '~' : ''}${ordinalDay(c._est.closeDay)}`;
        return `
          <tr data-inspect-card="${c.originalIndex}" class="cursor-pointer transition ${
            isSelected ? 'bg-indigo-500/10' : 'hover:bg-slate-800/40'
          }">
            <td class="py-3 px-4">
              <div class="flex items-center gap-2">
                <span class="font-medium text-white">${escapeHtml(c.name)}</span>
                ${
                  c._est.isIsbRule || c._est.planInstallment > 0
                    ? '<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">ISB</span>'
                    : ''
                }
              </div>
              <div class="text-xs text-slate-400">•••• ${escapeHtml(c.last4)} · ${escapeHtml(c.issuer)} · Closes ${closeLabel}</div>
            </td>
            <td class="py-3 px-4 font-mono text-xs text-slate-200 whitespace-nowrap">${ordinalDay(c.dueDay)}</td>
            <td class="py-3 px-4 text-right font-mono font-semibold text-white whitespace-nowrap">${formatCurrency(c.currentBalance)}</td>
            <td class="py-3 px-4 text-right font-mono text-indigo-300 whitespace-nowrap">
              <div>${formatCurrency(effectiveAutopayAmount(c))}</div>
              <div class="text-[10px] text-slate-500 font-sans">${escapeHtml(c.autopayRule || 'Autopay')}</div>
            </td>
            <td class="py-3 px-4 text-right font-mono text-sky-300 whitespace-nowrap">
              <div class="font-semibold">${formatCurrency(c._est.expectedAmount)}</div>
              <div class="text-[10px] text-slate-500 font-sans">${escapeHtml(c._est.label)}</div>
            </td>
            <td class="py-3 px-4 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1">
                <button data-inspect-card="${c.originalIndex}" type="button" class="text-xs font-medium ${
                  isSelected
                    ? 'bg-indigo-600 text-white'
                    : 'text-sky-300 hover:text-white bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25'
                } px-2.5 py-1 rounded-lg transition">Txns (${c._txns.length})</button>
                <button data-edit-card="${c.originalIndex}" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 px-2 py-1 rounded-lg hover:bg-indigo-500/10 transition">Update</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // 2. 0% APR Promo Table
  const promoTbody = document.getElementById('promo-cards-tbody');
  if (promoTbody) {
    promoTbody.innerHTML = promo
      .map((c) => {
        const mos = computePromoMonthsLeft(c.promoExpires);
        const targetMo = computePromoMonthlyTarget(c.currentBalance, mos);
        const urgent = mos !== null && mos <= 2.5;
        const badgeClass = urgent
          ? 'bg-rose-950/70 text-rose-300 border-rose-800'
          : 'bg-slate-800 text-slate-300 border-slate-700';
        const isSelected = state.selectedCardActivityIdx === c.originalIndex;
        return `
          <tr data-inspect-card="${c.originalIndex}" class="cursor-pointer transition ${
            isSelected ? 'bg-indigo-500/10' : 'hover:bg-slate-800/40'
          }">
            <td class="py-3 px-4">
              <div class="font-medium text-white">${escapeHtml(c.name)}</div>
              <div class="text-xs text-slate-400">•••• ${escapeHtml(c.last4)} · Due ${ordinalDay(c.dueDay)} · ${escapeHtml(c.autopayRule)}</div>
            </td>
            <td class="py-3 px-4 text-right font-mono font-semibold text-white whitespace-nowrap">${formatCurrency(c.currentBalance)}</td>
            <td class="py-3 px-4 text-slate-300 font-mono text-xs whitespace-nowrap">${escapeHtml(c.promoExpires || '—')}</td>
            <td class="py-3 px-4 text-right whitespace-nowrap">
              <span class="inline-flex px-2 py-0.5 rounded-md text-xs font-mono border ${badgeClass}">${mos !== null ? mos.toFixed(1) + ' mo' : '—'}</span>
            </td>
            <td class="py-3 px-4 text-right font-mono text-amber-300 whitespace-nowrap">${formatCurrency(targetMo)}</td>
            <td class="py-3 px-4 text-right font-mono text-slate-300 hidden sm:table-cell whitespace-nowrap">${formatCurrency(effectiveAutopayAmount(c))}</td>
            <td class="py-3 px-4 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1">
                <button data-inspect-card="${c.originalIndex}" type="button" class="text-xs font-medium ${
                  isSelected
                    ? 'bg-indigo-600 text-white'
                    : 'text-sky-300 hover:text-white bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25'
                } px-2 py-1 rounded-lg transition">Txns</button>
                <button data-edit-card="${c.originalIndex}" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 px-2 py-1 rounded-lg hover:bg-indigo-500/10 transition">Update</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // 3. Card Activity & Statement Cycle Explorer
  renderCardActivityExplorer(state, indexed);
}

function renderCardActivityExplorer(state, indexedCards) {
  const container = document.getElementById('card-activity-panel');
  if (!container) return;

  if (!indexedCards.length) {
    container.innerHTML = '';
    return;
  }

  const card =
    indexedCards.find((c) => c.originalIndex === state.selectedCardActivityIdx) || indexedCards[0];
  state.selectedCardActivityIdx = card.originalIndex;

  const periodId = state.cardActivityPeriod || 'last10';
  const last10 = getLastNDaysWindow(10);
  const cycles = getCardStatementCycles(card._est.closeDay, 6);

  const activeWindow =
    periodId === 'last10'
      ? last10
      : cycles.find((cy) => cy.id === periodId) || cycles[0];

  const txnsInWindow = card._txns.filter(
    (t) => t.date >= activeWindow.startIso && t.date <= activeWindow.endIso
  );
  const windowTotal = txnsInWindow.reduce((s, t) => s + (t.amount || 0), 0);

  const cardPills = indexedCards
    .map((c) => {
      const active = c.originalIndex === card.originalIndex;
      return `
        <button data-inspect-card="${c.originalIndex}" type="button" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
          active
            ? 'bg-indigo-600 text-white border-indigo-500'
            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
        }">
          <span>${escapeHtml(c.name)}</span>
          <span class="font-mono text-[11px] ${active ? 'text-indigo-100' : 'text-slate-500'}">••${escapeHtml(c.last4)}</span>
        </button>
      `;
    })
    .join('');

  const periodPills = [
    { id: 'last10', label: 'Last 10 Days', sub: last10.rangeLabel },
    ...cycles.slice(0, 4).map((cy) => ({ id: cy.id, label: cy.label, sub: cy.rangeLabel }))
  ]
    .map((p) => {
      const active = activeWindow.id === p.id;
      return `
        <button data-card-period="${p.id}" type="button" class="px-3 py-1.5 rounded-lg text-left border transition ${
          active
            ? 'bg-sky-600 text-white border-sky-500'
            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
        }">
          <div class="text-xs font-semibold leading-tight">${escapeHtml(p.label)}</div>
          <div class="text-[10px] ${active ? 'text-sky-100' : 'text-slate-500'}">${escapeHtml(p.sub)}</div>
        </button>
      `;
    })
    .join('');

  const txnRows = txnsInWindow
    .map((t) => {
      const switchFlag = /switch/i.test(t.status);
      return `
        <tr class="hover:bg-slate-800/40 transition">
          <td class="py-2.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">${escapeHtml(t.date)}</td>
          <td class="py-2.5 px-4">
            <div class="font-medium text-white text-xs sm:text-sm">${escapeHtml(t.merchant)}</div>
            <div class="text-[11px] text-slate-400">
              ${escapeHtml(t.category)}
              ${t.eventTag ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">${escapeHtml(t.eventTag)}</span>` : ''}
            </div>
          </td>
          <td class="py-2.5 px-4 hidden md:table-cell text-xs">
            ${
              switchFlag
                ? `<span class="text-amber-300">Earned ${escapeHtml(t.currentRate || '—')} · Best: ${escapeHtml(t.bestCard)} (${escapeHtml(t.bestRate)})</span>`
                : `<span class="text-emerald-300/90">${escapeHtml(t.currentRate || t.status || 'Optimal')}</span>`
            }
          </td>
          <td class="py-2.5 px-4 text-right font-mono font-semibold text-white whitespace-nowrap">${formatCurrency(t.amount)}</td>
        </tr>
      `;
    })
    .join('');

  const closeTag = card._est.isEstimatedClose
    ? `Est. close ${ordinalDay(card._est.closeDay)}`
    : `Closes ${ordinalDay(card._est.closeDay)}`;

  container.innerHTML = `
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-sm font-semibold text-white">Card Activity &amp; Statement Periods</h2>
          <p class="text-xs text-slate-400">Inspect any card's recent 10-day activity or step through full 1-month statement cycles.</p>
        </div>
        <button data-edit-card="${card.originalIndex}" type="button" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 px-3 py-1.5 rounded-lg transition">
          <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
          <span>Edit Close Day / Plan</span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">${cardPills}</div>

      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
        <div>
          <p class="text-[11px] text-slate-400">Current Balance</p>
          <p class="text-base font-mono font-bold text-white mt-0.5">${formatCurrency(card.currentBalance)}</p>
          <p class="text-[11px] text-slate-500">•••• ${escapeHtml(card.last4)} · ${escapeHtml(card.issuer)}</p>
        </div>
        <div>
          <p class="text-[11px] text-slate-400">Confirmed Next Autopay</p>
          <p class="text-base font-mono font-bold text-indigo-300 mt-0.5">${formatCurrency(effectiveAutopayAmount(card))}</p>
          <p class="text-[11px] text-slate-500">Due ${ordinalDay(card.dueDay)} · ${escapeHtml(card.autopayRule || 'Autopay')}</p>
        </div>
        <div>
          <p class="text-[11px] text-slate-400">${escapeHtml(card._est.label)}</p>
          <p class="text-base font-mono font-bold text-sky-300 mt-0.5">${formatCurrency(card._est.expectedAmount)}</p>
          <p class="text-[11px] text-slate-500">${escapeHtml(closeTag)} · ${escapeHtml(card._est.basis)}</p>
        </div>
        <div>
          <p class="text-[11px] text-slate-400">${escapeHtml(activeWindow.label)} Spend</p>
          <p class="text-base font-mono font-bold text-emerald-300 mt-0.5">${formatCurrency(windowTotal)}</p>
          <p class="text-[11px] text-slate-500">${txnsInWindow.length} purchase${txnsInWindow.length === 1 ? '' : 's'} (${escapeHtml(activeWindow.rangeLabel)})</p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">${periodPills}</div>

      <div class="border border-slate-800 rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm">
            <thead>
              <tr class="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-950/60">
                <th class="py-2.5 px-4">Date</th>
                <th class="py-2.5 px-4">Merchant / Category</th>
                <th class="py-2.5 px-4 hidden md:table-cell">Rewards</th>
                <th class="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              ${
                txnRows ||
                `<tr><td colspan="4" class="py-6 px-4 text-center text-xs text-slate-400">No posted purchases logged for ${escapeHtml(card.name)} during ${escapeHtml(activeWindow.rangeLabel)}.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}
