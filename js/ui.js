import { getAnthonyNotificationInfo } from './watch-links.js?v=20261220a';
import { BUCKET_DEFS } from './config.js?v=20261218c';
import { formatCardNumber, maskCardNumber } from './vault.js?v=20261218c';
import {
  monthlyEquivalent,
  computePromoMonthsLeft,
  computePromoMonthlyTarget,
  effectiveAutopayAmount,
  projectCashFlow,
  isSeasonalUtility,
  forecastSeasonalUtilityAmount
} from './projector.js?v=20261218c';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHref(url) {
  const s = String(url ?? '').trim();
  return /^https:\/\//i.test(s) ? escapeHtml(s) : '#';
}

export function formatCurrency(num, showSign = false) {
  const n = Number(num) || 0;
  const abs = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (n < 0) return '-$' + abs;
  if (showSign && n > 0) return '+$' + abs;
  return '$' + abs;
}

export function ordinalDay(day) {
  if (!day) return '—';
  const s = ['th', 'st', 'nd', 'rd'];
  const v = day % 100;
  return day + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function groupBillsIntoBuckets(bills) {
  const buckets = BUCKET_DEFS.map((def) => ({ ...def, items: [], monthlyTotal: 0 }));
  const otherBucket = {
    id: 'other',
    title: 'Other Bills',
    subtitle: 'Uncategorized recurring items',
    icon: 'layers',
    barColor: 'bg-slate-500',
    dotColor: 'bg-slate-400',
    iconBg: 'bg-slate-700/40 text-slate-300 border-slate-700',
    items: [],
    monthlyTotal: 0
  };

  bills.forEach((bill, idx) => {
    const moEq = monthlyEquivalent(bill.perCycleAmount, bill.cadence);
    const entry = { ...bill, originalIndex: idx, monthlyEq: moEq };
    const matched = buckets.find((b) => b.match(bill.category));
    const target = matched || otherBucket;
    target.items.push(entry);
    target.monthlyTotal += moEq;
  });

  const result = buckets.filter((b) => b.items.length > 0);
  if (otherBucket.items.length > 0) result.push(otherBucket);
  return result;
}

export function renderKpis(state) {
  const monthlyIncome = state.income.reduce(
    (sum, i) => sum + monthlyEquivalent(i.netAmount, i.cadence),
    0
  );
  const fundedSubAccounts = state.bills
    .filter((b) => /funding transfer/i.test(b.provider) && b.perCycleAmount > 0)
    .map((b) => b.provider.split(/\s+/)[0].toLowerCase());
  const monthlyOutflow = state.bills.reduce((sum, b) => {
    const acctLow = (b.account || '').toLowerCase();
    if (fundedSubAccounts.some((prefix) => prefix && acctLow.includes(prefix) && acctLow.includes('debit'))) return sum;
    return sum + monthlyEquivalent(b.perCycleAmount, b.cadence);
  }, 0);

  const margin = monthlyIncome - monthlyOutflow;

  const promoCards = state.cards.filter((c) => c.isZeroApr);
  const promoDebt = promoCards.reduce((sum, c) => sum + c.currentBalance, 0);
  const promoMonthlyTarget = promoCards.reduce((sum, c) => {
    const mos = computePromoMonthsLeft(c.promoExpires);
    return sum + computePromoMonthlyTarget(c.currentBalance, mos);
  }, 0);

  const monthlyCcAutopay = state.cards
    .filter((c) => c.hitsChecking)
    .reduce((sum, c) => sum + effectiveAutopayAmount(c), 0);

  // Update reference stats inside Bills tab (if present)
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt('kpi-income', formatCurrency(monthlyIncome));
  setTxt('kpi-margin', (margin >= 0 ? '+' : '') + formatCurrency(margin) + ' vs fixed');
  setTxt('kpi-outflow', formatCurrency(monthlyOutflow));
  setTxt('kpi-outflow-annual', formatCurrency(monthlyOutflow * 12) + ' / yr');
  setTxt('kpi-promo-debt', formatCurrency(promoDebt));
  setTxt('kpi-promo-monthly', formatCurrency(promoMonthlyTarget) + ' target / mo');
  setTxt('kpi-cc-autopay', formatCurrency(monthlyCcAutopay));

  // Render actionable "Right Now" Glance Strip at top of dashboard
  const glance = document.getElementById('dashboard-glance-strip');
  if (!glance) return;

  const primaryAcct = state.accounts.find((a) => /primary/i.test(a.role) || /checking/i.test(a.type)) || state.accounts[0];
  const checkingBal = primaryAcct ? primaryAcct.balance : 0;

  const proj = projectCashFlow({
    startingBalance: checkingBal,
    cushion: state.cushion,
    horizonDays: state.horizonDays,
    income: state.income,
    bills: state.bills,
    cards: state.cards,
    citTransfers: state.citTransfers,
    rateHistory: state.rateHistory
  });
  state._latestProj = proj;

  const sts = computeSafeToSpend(state, state.safeToSpendMonth);
  const stsOver = sts.remaining < 0;
  const stsWarn = !stsOver && sts.pctUsed >= 80;
  const stsBarColor = stsOver ? 'bg-rose-500' : stsWarn ? 'bg-amber-400' : 'bg-emerald-400';
  const stsTextColor = stsOver ? 'text-rose-300' : stsWarn ? 'text-amber-300' : 'text-emerald-300';
  const stsPct = Math.min(100, Math.max(0, sts.pctUsed));

  const needsCit = proj.recommendedCitTransfer > 0;
  const firstSug = proj.suggestions && proj.suggestions[0];
  const nextDebit = (proj.timeline || []).find((ev) => ev.kind !== 'cit_suggestion' && ev.amount < 0);

  const retTotal = (state.retirementPortfolio || []).reduce((s, h) => s + (h.currentBalance || h.shares * h.price || 0), 0);
  const { activeOpen } = classifyActionItems(state.actionItems);

  glance.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <!-- Hero 1: Schwab Checking & Runway -->
      <div class="relative overflow-hidden rounded-2xl p-4 border ${
        needsCit
          ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/35 border-amber-500/40'
          : 'bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 border-indigo-500/35'
      }">
        <div class="flex items-start justify-between gap-2">
          <button type="button" data-jump-tab="projector" class="text-left group focus:outline-none">
            <span class="text-[11px] uppercase tracking-wider font-semibold text-slate-400 group-hover:text-indigo-300 transition">Schwab Checking</span>
            <p class="text-2xl sm:text-3xl font-mono font-bold text-white tracking-tight mt-0.5">${formatCurrency(checkingBal)}</p>
          </button>
          <span class="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
            needsCit
              ? 'bg-amber-500/15 text-amber-200 border-amber-500/35'
              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
          }">
            <i data-lucide="${needsCit ? 'alert-triangle' : 'shield-check'}" class="w-3 h-3"></i>
            <span>${needsCit ? `Transfer ${formatCurrency(firstSug ? firstSug.totalNeeded : proj.recommendedCitTransfer)}` : `Safe ${state.horizonDays}d`}</span>
          </span>
        </div>
        <div class="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs">
          <span class="text-slate-400 truncate">
            ${
              needsCit && firstSug
                ? `Needed by <strong class="text-amber-200 font-mono">${escapeHtml(firstSug.date)}</strong>`
                : nextDebit
                  ? `Next: <span class="text-slate-200">${escapeHtml(nextDebit.label)}</span> (<span class="font-mono text-slate-300">${formatCurrency(Math.abs(nextDebit.amount))}</span>)`
                  : `Low: <span class="font-mono text-slate-200">${formatCurrency(proj.minBalance)}</span>`
            }
          </span>
          <button type="button" data-jump-tab="projector" class="shrink-0 text-indigo-300 hover:text-indigo-200 font-medium inline-flex items-center gap-0.5">
            <span>Timeline</span>
            <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- Hero 2: Monthly Safe-to-Spend Meter -->
      <div class="relative overflow-hidden rounded-2xl p-4 border ${
        stsOver
          ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950/35 border-rose-500/40'
          : 'bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 border-slate-800'
      }">
        <div class="flex items-start justify-between gap-2">
          <button type="button" data-jump-tab="bills" class="text-left group focus:outline-none">
            <span class="text-[11px] uppercase tracking-wider font-semibold text-slate-400 group-hover:text-emerald-300 transition">Safe-to-Spend · ${escapeHtml(sts.activeMonth || 'Month')}</span>
            <div class="flex items-baseline gap-2 mt-0.5">
              <p class="text-2xl sm:text-3xl font-mono font-bold ${stsTextColor} tracking-tight">${formatCurrency(sts.remaining)}</p>
              <span class="text-xs font-mono text-slate-400">left of ${formatCurrency(sts.monthlyCap)}</span>
            </div>
          </button>
          <button type="button" data-quick-log-spend="1" class="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition">
            <i data-lucide="plus" class="w-3 h-3"></i>
            <span>Log</span>
          </button>
        </div>
        <div class="mt-3 space-y-1.5">
          <div class="w-full h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
            <div class="${stsBarColor} h-full rounded-full transition-all" style="width:${stsPct.toFixed(1)}%"></div>
          </div>
          <div class="flex items-center justify-between text-[11px] text-slate-400 font-mono">
            <span>${formatCurrency(sts.spent)} spent (${sts.pctUsed.toFixed(0)}%)</span>
            <button type="button" data-jump-tab="bills" class="font-sans text-indigo-300 hover:text-indigo-200 font-medium inline-flex items-center gap-0.5">
              <span>Details</span>
              <i data-lucide="chevron-right" class="w-3 h-3"></i>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Compact Tappable Metric Pills -->
    <div class="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
      <button type="button" data-jump-tab="cards" class="shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs transition">
        <span class="w-2 h-2 rounded-full bg-amber-400"></span>
        <span class="text-slate-400">0% APR</span>
        <span class="font-mono font-semibold text-amber-300">${formatCurrency(promoDebt)}</span>
      </button>
      <button type="button" data-jump-tab="retirement" class="shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs transition">
        <span class="w-2 h-2 rounded-full bg-indigo-400"></span>
        <span class="text-slate-400">457(b)</span>
        <span class="font-mono font-semibold text-white">${retTotal > 0 ? formatCurrency(retTotal) : 'Set up'}</span>
      </button>
      <button type="button" data-jump-tab="cards" class="shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs transition">
        <span class="w-2 h-2 rounded-full bg-sky-400"></span>
        <span class="text-slate-400">CC Autopays</span>
        <span class="font-mono font-semibold text-slate-200">${formatCurrency(monthlyCcAutopay)}/mo</span>
      </button>
      ${
        activeOpen.length > 0
          ? `<button type="button" id="btn-glance-todos" class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs text-amber-200 font-semibold transition">
               <i data-lucide="bell-ring" class="w-3.5 h-3.5 text-amber-300"></i>
               <span>${activeOpen.length} To-Do${activeOpen.length === 1 ? '' : 's'}</span>
             </button>`
          : ''
      }
    </div>
  `;
}

export function renderTabNotificationDots(state) {
  const digest = buildSyncDigest(state.syncLog);
  const unreadText = digest.highlights.map((h) => h.text).join(' ').toLowerCase();
  const hasUnread = digest.unreadInWindow.length > 0;

  const proj = state._latestProj || null;
  const needsCit = proj ? proj.recommendedCitTransfer > 0 : false;
  const hasInFlight = proj ? (proj.timeline || []).some((e) => e.missingAch) : false;

  const urgentPromo = (state.cards || []).some((c) => {
    if (!c.isZeroApr) return false;
    const mos = computePromoMonthsLeft(c.promoExpires);
    return mos !== null && mos <= 2.5;
  });

  const horizons = (state.retirementPortfolio || []).find((h) => String(h.ticker).toUpperCase() === 'HORIZONS');
  const empowerBal = horizons ? (horizons.currentBalance || horizons.shares * horizons.price || 0) : 0;
  const empowerFloor = horizons && horizons.floorAmount > 0 ? horizons.floorAmount : 25000;
  const retireBelowFloor = empowerBal > 0 && empowerBal < empowerFloor;
  const retireSurplus = empowerBal >= (empowerFloor + 3000 + 1000);

  // Jan 15 annual check-in within 30 days
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let jan15 = new Date(now.getFullYear(), 0, 15);
  if (jan15 < today) jan15 = new Date(now.getFullYear() + 1, 0, 15);
  const checkInSoon = Math.round((jan15 - today) / 86400000) <= 30;

  const { activeOpen } = classifyActionItems(state.actionItems);

  const dots = {
    projector: needsCit || hasInFlight
      ? { show: true, cls: 'bg-amber-400' }
      : hasUnread && /schwab|checking|cit|cleared|ach|payroll|deposit/.test(unreadText)
        ? { show: true, cls: 'bg-sky-400' }
        : { show: false, cls: '' },
    cards: urgentPromo
      ? { show: true, cls: 'bg-rose-400' }
      : hasUnread && /chase|amex|citi|wells|synchrony|sam's|smile|statement|card|purchase|receipt|autopay/.test(unreadText)
        ? { show: true, cls: 'bg-sky-400' }
        : { show: false, cls: '' },
    bills: hasUnread && /edison|sce|socalgas|meternet|burrtec|at&t|hoa|mortgage|bill|renew|insurance|myq|sirius/.test(unreadText)
      ? { show: true, cls: 'bg-sky-400' }
      : { show: false, cls: '' },
    retirement: retireBelowFloor
      ? { show: true, cls: 'bg-rose-400' }
      : retireSurplus || checkInSoon
        ? { show: true, cls: 'bg-amber-400' }
        : { show: false, cls: '' },
    watch: (() => {
      const aInfo = getAnthonyNotificationInfo(state);
      if (aInfo.hasNewSync) return { show: true, cls: 'bg-rose-400' };
      if (aInfo.unwatchedTotal > 0) return { show: true, cls: 'bg-sky-400' };
      return { show: false, cls: '' };
    })(),
    more: (() => {
      const aInfo = getAnthonyNotificationInfo(state);
      if (aInfo.hasNewSync) return { show: true, cls: 'bg-rose-400' };
      if (activeOpen.length > 0) return { show: true, cls: 'bg-amber-400' };
      return { show: false, cls: '' };
    })()
  };

  Object.entries(dots).forEach(([tab, info]) => {
    document.querySelectorAll(`[data-tab-dot="${tab}"]`).forEach((el) => {
      const isMobileDot = Boolean(el.closest('#mobile-bottom-nav'));
      const posCls = isMobileDot ? 'absolute -top-0.5 -right-1 ' : '';
      if (info.show) {
        el.className = `${posCls}w-2 h-2 rounded-full ${info.cls} ring-2 ring-slate-900`;
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });
  });

  // Update Watch & Links badge inside More drawer
  const moreWatchBadge = document.getElementById('more-watch-badge');
  if (moreWatchBadge) {
    const aInfo = getAnthonyNotificationInfo(state);
    if (aInfo.hasNewSync) {
      moreWatchBadge.textContent = aInfo.unwatchedTotal > 0 ? `NEW · ${aInfo.unwatchedTotal}` : 'NEW';
      moreWatchBadge.className = 'shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-500/40';
    } else if (aInfo.unwatchedTotal > 0) {
      moreWatchBadge.textContent = `${aInfo.unwatchedTotal} unwatched`;
      moreWatchBadge.className = 'shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700';
    } else {
      moreWatchBadge.classList.add('hidden');
    }
  }

  // Update header Sync Updates bell badge
  const bellBadge = document.getElementById('header-sync-badge');
  if (bellBadge) {
    if (digest.unreadInWindow.length > 0) {
      bellBadge.textContent = String(digest.unreadInWindow.length);
      bellBadge.classList.remove('hidden');
    } else {
      bellBadge.classList.add('hidden');
    }
  }
}

export function renderProjectorTab(state) {
  const primaryAcct = state.accounts.find((a) => /primary/i.test(a.role) || /checking/i.test(a.type)) || state.accounts[0];
  const startingBalance = primaryAcct ? primaryAcct.balance : 0;

  document.getElementById('proj-checking-bal').textContent = formatCurrency(startingBalance);

  document.querySelectorAll('.horizon-btn').forEach((btn) => {
    const active = parseInt(btn.dataset.horizon, 10) === state.horizonDays;
    btn.className = active
      ? 'horizon-btn px-2.5 py-1 rounded-md font-medium bg-indigo-600 text-white transition'
      : 'horizon-btn px-2.5 py-1 rounded-md font-medium text-slate-400 hover:text-white transition';
  });

  const proj = projectCashFlow({
    startingBalance,
    cushion: state.cushion,
    horizonDays: state.horizonDays,
    income: state.income,
    bills: state.bills,
    cards: state.cards,
    citTransfers: state.citTransfers,
    rateHistory: state.rateHistory
  });

  // Store latest suggestions on state so click handlers can read exact amounts
  state._latestSuggestions = proj.suggestions;

  const banner = document.getElementById('cit-recommendation-banner');
  const customFormHtml = state.showCustomCitForm
    ? `
      <form id="custom-cit-form" class="w-full mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
        <div>
          <label for="custom-cit-date" class="block text-[11px] text-slate-400 mb-1">Transfer Date</label>
          <input id="custom-cit-date" type="date" value="${escapeHtml(localTodayIso())}" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-indigo-500" required />
        </div>
        <div>
          <label for="custom-cit-amount" class="block text-[11px] text-slate-400 mb-1">Amount ($)</label>
          <input id="custom-cit-amount" type="number" step="0.01" min="1" placeholder="e.g. 1500.00" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-indigo-500" required />
        </div>
        <div>
          <label for="custom-cit-note" class="block text-[11px] text-slate-400 mb-1">Note (optional)</label>
          <input id="custom-cit-note" type="text" placeholder="e.g. Rounded reserve transfer" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500" />
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-submit-custom-cit" type="submit" class="flex-1 px-3 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition">Log Transfer</button>
          <button id="btn-cancel-custom-cit" type="button" class="px-2.5 py-1.5 text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition">Cancel</button>
        </div>
      </form>`
    : '';

  if (proj.recommendedCitTransfer > 0) {
    const firstSug = proj.suggestions[0];
    banner.className = 'rounded-xl p-4 border bg-amber-950/40 border-amber-700/60 flex flex-wrap items-center justify-between gap-3';
    banner.innerHTML = `
      <div class="space-y-1 flex-1 min-w-[220px]">
        <div class="flex items-center gap-2 text-amber-300 font-semibold text-sm">
          <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
          <span>${firstSug ? `Next Pay-Period Transfer: ${formatCurrency(firstSug.totalNeeded)} before ${escapeHtml(firstSug.date)}` : `Transfer ${formatCurrency(proj.recommendedCitTransfer)} from Reserve Savings`}</span>
        </div>
        <p class="text-xs text-slate-300">
          ${firstSug
            ? `Covers ${formatCurrency(firstSug.shortfallNeeded)} shortfall + ${formatCurrency(firstSug.bufferNeeded)} cushion through your ${escapeHtml(firstSug.nextPaycheckDate)} paycheck. Edit or round the amount inline below.`
            : `Checking dips below your ${formatCurrency(state.cushion)} cushion on ${escapeHtml(proj.firstShortageDate)}.`}
        </p>
      </div>
      <div class="flex items-center gap-3">
        <button id="btn-toggle-custom-cit" type="button" class="text-xs font-medium bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700 px-2.5 py-1.5 rounded-lg transition">+ Custom</button>
        <div class="text-right text-xs text-slate-400 font-mono">
          <div>Inflows: <span class="text-emerald-300">${formatCurrency(proj.totalInflows, true)}</span></div>
          <div>Outflows: <span class="text-rose-300">-${formatCurrency(proj.totalOutflows)}</span></div>
        </div>
      </div>
      ${customFormHtml}
    `;
  } else {
    banner.className = 'rounded-xl p-4 border bg-emerald-950/40 border-emerald-700/60 flex flex-wrap items-center justify-between gap-3';
    banner.innerHTML = `
      <div class="space-y-1 flex-1 min-w-[220px]">
        <div class="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
          <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0"></i>
          <span>Covered Through Next ${state.horizonDays} Days</span>
        </div>
        <p class="text-xs text-slate-300">
          Projected lowest balance stays at <span class="font-mono text-white">${formatCurrency(proj.minBalance)}</span> (on ${escapeHtml(proj.minDate)}), safely above your ${formatCurrency(state.cushion)} cushion.
        </p>
      </div>
      <div class="flex items-center gap-3">
        <button id="btn-toggle-custom-cit" type="button" class="text-xs font-medium bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700 px-2.5 py-1.5 rounded-lg transition">+ Log CIT Transfer</button>
        <div class="text-right text-xs text-slate-400 font-mono">
          <div>Inflows: <span class="text-emerald-300">${formatCurrency(proj.totalInflows, true)}</span></div>
          <div>Outflows: <span class="text-rose-300">-${formatCurrency(proj.totalOutflows)}</span></div>
        </div>
      </div>
      ${customFormHtml}
    `;
  }

  const realEvents = proj.timeline.filter((e) => e.kind !== 'cit_suggestion');
  const actualCount = realEvents.filter((e) => !e.isEstimate).length;
  const estCount = realEvents.filter((e) => e.isEstimate).length;
  document.getElementById('proj-summary-counts').textContent =
    `${realEvents.length} events (${actualCount} actual · ${estCount} est) · ${proj.startDate} to ${proj.endDate}`;

  const tbody = document.getElementById('projector-tbody');
  if (!proj.timeline.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-8 text-center text-slate-400">No scheduled checking events found.</td></tr>';
    return;
  }

  let suggestionIdx = 0;
  tbody.innerHTML = proj.timeline
    .map((ev) => {
      // Inline Pivotal-Day CIT Transfer Action Row
      if (ev.kind === 'cit_suggestion') {
        const idx = suggestionIdx++;
        return `
          <tr class="bg-indigo-950/55 border-y border-indigo-500/40">
            <td colspan="5" class="py-3.5 px-4">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-start gap-2.5 min-w-0">
                  <div class="mt-0.5 w-6 h-6 rounded-md bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shrink-0">
                    <i data-lucide="arrow-down-circle" class="w-3.5 h-3.5 text-indigo-300"></i>
                  </div>
                  <div class="text-xs sm:text-sm">
                    <div class="font-semibold text-indigo-200">
                      Pivotal Day (${escapeHtml(ev.date)}) — Cover through ${escapeHtml(ev.nextPaycheckDate)} paycheck
                    </div>
                    <p class="text-xs text-slate-300 mt-0.5">
                      Transfer <span class="font-mono text-white font-semibold">${formatCurrency(ev.shortfallNeeded)}</span> shortfall + <span class="font-mono text-white font-semibold">${formatCurrency(ev.bufferNeeded)}</span> buffer = <span class="font-mono text-amber-300 font-bold">${formatCurrency(ev.totalNeeded)}</span> from Reserve Savings
                    </p>
                  </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 shrink-0">
                  <div class="inline-flex items-center bg-slate-950 border border-indigo-400/40 rounded-lg px-2 py-1">
                    <span class="text-xs text-slate-400 mr-1">$</span>
                    <input type="number" step="0.01" min="1" value="${ev.totalNeeded.toFixed(2)}" data-cit-amount-input="${idx}" class="w-24 bg-transparent text-xs font-mono font-semibold text-white focus:outline-none text-right" aria-label="CIT Transfer Amount" />
                  </div>
                  <div class="inline-flex items-center gap-1">
                    <button type="button" data-cit-round-idx="${idx}" data-cit-round-val="${(Math.ceil(ev.totalNeeded / 50) * 50).toFixed(2)}" class="text-[11px] font-mono px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-indigo-200 border border-indigo-500/30 transition" title="Round up to nearest $50">↑$50</button>
                    <button type="button" data-cit-round-idx="${idx}" data-cit-round-val="${(Math.ceil(ev.totalNeeded / 100) * 100).toFixed(2)}" class="text-[11px] font-mono px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-indigo-200 border border-indigo-500/30 transition" title="Round up to nearest $100">↑$100</button>
                  </div>
                  <button type="button" data-log-cit="${idx}" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition">
                    <i data-lucide="check" class="w-3.5 h-3.5"></i>
                    <span>Log Transfer</span>
                  </button>
                </div>
              </div>
            </td>
          </tr>
        `;
      }

      // Already-Initiated Reserve Transfer Row (with Mark Cleared toggle)
      if (ev.kind === 'cit_initiated') {
        return `
          <tr class="bg-emerald-950/35 hover:bg-emerald-950/50 transition">
            <td class="py-2.5 px-4 font-mono text-xs text-emerald-200 whitespace-nowrap">${escapeHtml(ev.date)}</td>
            <td class="py-2.5 px-4 text-emerald-200 font-medium">
              <div class="flex items-center gap-2 flex-wrap">
                <span>${escapeHtml(ev.label)}</span>
                <span class="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30" title="${escapeHtml(ev.certaintyDetail || 'Confirmed initiated transfer')}">Actual</span>
                <button data-clear-cit="${ev.transferRow}" type="button" class="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-800/60 hover:bg-emerald-700/70 text-emerald-100 border border-emerald-600/50 transition">Mark Cleared</button>
              </div>
            </td>
            <td class="py-2.5 px-4 hidden sm:table-cell">
              <span class="inline-flex px-2 py-0.5 rounded-md text-[11px] bg-emerald-900/60 text-emerald-200 border border-emerald-700/60">Initiated</span>
            </td>
            <td class="py-2.5 px-4 text-right font-mono text-emerald-300 font-semibold whitespace-nowrap">${formatCurrency(ev.amount, true)}</td>
            <td class="py-2.5 px-4 text-right font-mono text-white font-semibold whitespace-nowrap">${formatCurrency(ev.runningBalance)}</td>
          </tr>
        `;
      }

      const rowBg = ev.negative
        ? 'bg-rose-950/35 hover:bg-rose-950/50'
        : ev.belowCushion
          ? 'bg-amber-950/20 hover:bg-amber-950/35'
          : 'hover:bg-slate-800/40';
      const amtColor = ev.amount >= 0 ? 'text-emerald-300' : 'text-slate-200';
      const balColor = ev.negative ? 'text-rose-300 font-bold' : ev.belowCushion ? 'text-amber-300 font-semibold' : 'text-white font-medium';
      return `
        <tr class="${rowBg} transition">
          <td class="py-2.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">${escapeHtml(ev.date)}</td>
          <td class="py-2.5 px-4 text-white font-medium">
            <div class="flex items-center gap-2 flex-wrap">
              ${
                ev.billProvider
                  ? `<button type="button" data-open-history="${escapeHtml(ev.billProvider)}" data-history-month="${ev.targetMonthIdx ?? ''}" class="group inline-flex items-center gap-1.5 text-left text-white hover:text-sky-300 transition" title="View past bills &amp; same-month YoY history">
                       <span class="group-hover:underline underline-offset-2">${escapeHtml(ev.label)}</span>
                       <i data-lucide="history" class="w-3 h-3 text-slate-500 group-hover:text-sky-300 transition shrink-0"></i>
                     </button>`
                  : `<span>${escapeHtml(ev.label)}</span>`
              }
              ${ev.inFlightBadge ? `<span class="inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold ${ev.missingAch ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40' : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'}" title="${escapeHtml(ev.inFlightDetail)}">${escapeHtml(ev.inFlightBadge)}</span>` : ''}
              ${
                ev.certaintyBadge
                  ? (ev.billProvider
                      ? `<button type="button" data-open-history="${escapeHtml(ev.billProvider)}" data-history-month="${ev.targetMonthIdx ?? ''}" class="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium transition ${ev.isEstimate ? 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30' : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30'}" title="${escapeHtml(ev.certaintyDetail)}">${escapeHtml(ev.certaintyBadge)}</button>`
                      : `<span class="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium ${ev.isEstimate ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30' : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'}" title="${escapeHtml(ev.certaintyDetail)}">${escapeHtml(ev.certaintyBadge)}</span>`)
                  : ''
              }
            </div>
          </td>
          <td class="py-2.5 px-4 hidden sm:table-cell">
            <span class="inline-flex px-2 py-0.5 rounded-md text-[11px] bg-slate-800 text-slate-300 border border-slate-700">${escapeHtml(ev.category)}</span>
          </td>
          <td class="py-2.5 px-4 text-right font-mono ${amtColor} whitespace-nowrap">${formatCurrency(ev.amount, true)}</td>
          <td class="py-2.5 px-4 text-right font-mono ${balColor} whitespace-nowrap">${formatCurrency(ev.runningBalance)}</td>
        </tr>
      `;
    })
    .join('');
}

export function renderBillsView(state) {
  const buckets = groupBillsIntoBuckets(state.bills);
  const grandTotal = buckets.reduce((sum, b) => sum + b.monthlyTotal, 0);

  const barEl = document.getElementById('allocation-bar');
  const legendEl = document.getElementById('allocation-legend');
  if (grandTotal > 0) {
    barEl.innerHTML = buckets
      .map((b) => {
        const pct = (b.monthlyTotal / grandTotal) * 100;
        const width = Math.max(pct, 1.5).toFixed(2);
        return `<div class="${b.barColor} h-full transition-all" style="width:${width}%" title="${escapeHtml(b.title)}: ${formatCurrency(b.monthlyTotal)}/mo (${pct.toFixed(1)}%)"></div>`;
      })
      .join('');

    legendEl.innerHTML = buckets
      .map((b) => {
        const pct = ((b.monthlyTotal / grandTotal) * 100).toFixed(1);
        return `
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full ${b.dotColor}"></span>
            <span class="text-slate-300">${escapeHtml(b.title)}</span>
            <span class="font-mono text-slate-400">${pct}%</span>
          </span>
        `;
      })
      .join('');
  }

  const isBuckets = state.billsViewMode === 'buckets';
  document.getElementById('bills-buckets-container').classList.toggle('hidden', !isBuckets);
  document.getElementById('bills-flat-container').classList.toggle('hidden', isBuckets);
  document.getElementById('btn-toggle-expand-all').classList.toggle('hidden', !isBuckets);

  document.getElementById('btn-view-buckets').className = isBuckets
    ? 'px-2.5 py-1 rounded-md font-medium bg-indigo-600 text-white transition'
    : 'px-2.5 py-1 rounded-md font-medium text-slate-400 hover:text-white transition';
  document.getElementById('btn-view-list').className = !isBuckets
    ? 'px-2.5 py-1 rounded-md font-medium bg-indigo-600 text-white transition'
    : 'px-2.5 py-1 rounded-md font-medium text-slate-400 hover:text-white transition';

  const allExpanded = buckets.length > 0 && buckets.every((b) => state.expandedBuckets.has(b.id));
  document.getElementById('btn-toggle-expand-all').textContent = allExpanded ? 'Collapse all' : 'Expand all';

  document.getElementById('bills-buckets-container').innerHTML = buckets
    .map((b) => {
      const isOpen = state.expandedBuckets.has(b.id);
      const pct = grandTotal > 0 ? ((b.monthlyTotal / grandTotal) * 100).toFixed(1) : '0.0';
      const itemsHtml = isOpen
        ? `<div class="border-t border-slate-800/80 divide-y divide-slate-800/60 bg-slate-950/40 fade-in">
            ${b.items
              .map(
                (item) => `
              <div class="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/30 transition">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-sm font-medium text-white">${escapeHtml(item.provider)}</span>
                    ${item.hitsChecking ? '<span class="px-1.5 py-0.5 rounded text-[10px] bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">Direct ACH</span>' : ''}
                    <span class="inline-flex px-2 py-0.5 rounded-md text-[11px] bg-slate-800/90 text-slate-300 border border-slate-700/80">${escapeHtml(item.status || 'Active')}</span>
                  </div>
                  <p class="text-xs text-slate-400 mt-0.5 truncate">
                    ${escapeHtml(item.account || 'Direct')} · ${escapeHtml(item.cadence)} (${formatCurrency(item.perCycleAmount)})${item.dueDayOrAnchor ? ' · Due/Anchor: ' + escapeHtml(item.dueDayOrAnchor) : ''}
                  </p>
                </div>
                <div class="flex items-center gap-3 shrink-0">
                  <div class="text-right">
                    <div class="text-sm font-mono font-semibold text-white">${formatCurrency(item.monthlyEq)}</div>
                    <div class="text-[11px] text-slate-500">per mo</div>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button data-open-history="${escapeHtml(item.provider)}" type="button" class="inline-flex items-center gap-1 text-xs font-medium ${getHistoryForItem(state.rateHistory, item.provider).length ? 'text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border-sky-500/25' : 'text-slate-400 bg-slate-800/70 hover:bg-slate-700/70 border-slate-700/80'} border px-2.5 py-1.5 rounded-lg transition" title="View price &amp; rate history">
                      <i data-lucide="history" class="w-3.5 h-3.5"></i>
                      <span>History${getHistoryForItem(state.rateHistory, item.provider).length ? ` (${getHistoryForItem(state.rateHistory, item.provider).length})` : ''}</span>
                    </button>
                    <button data-edit-bill="${item.originalIndex}" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 px-2.5 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 transition">Edit</button>
                  </div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>`
        : '';

      return `
        <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden transition hover:border-slate-700">
          <button type="button" data-toggle-bucket="${escapeHtml(b.id)}" class="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left focus:outline-none">
            <div class="flex items-center gap-3.5 min-w-0">
              <div class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${b.iconBg}">
                <i data-lucide="${b.icon}" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h3 class="text-sm sm:text-base font-semibold text-white truncate">${escapeHtml(b.title)}</h3>
                  <span class="text-[11px] font-medium text-slate-400 bg-slate-800 px-2 py-0.5 rounded-full">${b.items.length}</span>
                </div>
                <p class="text-xs text-slate-400 truncate mt-0.5">${escapeHtml(b.subtitle)}</p>
              </div>
            </div>
            <div class="flex items-center gap-3 shrink-0">
              <div class="text-right">
                <div class="text-base sm:text-lg font-mono font-bold text-white">${formatCurrency(b.monthlyTotal)}</div>
                <div class="text-xs text-slate-400">${pct}% of outflow</div>
              </div>
              <i data-lucide="${isOpen ? 'chevron-up' : 'chevron-down'}" class="w-5 h-5 text-slate-400"></i>
            </div>
          </button>
          ${itemsHtml}
        </div>
      `;
    })
    .join('');

  document.getElementById('bills-tbody').innerHTML = state.bills
    .map((b, i) => {
      const moEq = monthlyEquivalent(b.perCycleAmount, b.cadence);
      return `
        <tr class="hover:bg-slate-800/40 transition">
          <td class="py-3 px-4">
            <div class="font-medium text-white">${escapeHtml(b.provider)}</div>
            <div class="text-xs text-slate-400">${escapeHtml(b.account)}</div>
          </td>
          <td class="py-3 px-4 text-slate-300 hidden md:table-cell">${escapeHtml(b.category)}</td>
          <td class="py-3 px-4 text-slate-400 hidden lg:table-cell">${escapeHtml(b.cadence)}${b.dueDayOrAnchor ? ' · ' + escapeHtml(b.dueDayOrAnchor) : ''}</td>
          <td class="py-3 px-4 text-right font-mono text-slate-200">${formatCurrency(b.perCycleAmount)}</td>
          <td class="py-3 px-4 text-right font-mono font-medium text-white">${formatCurrency(moEq)}</td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <div class="inline-flex items-center gap-1.5">
              <button data-open-history="${escapeHtml(b.provider)}" type="button" class="inline-flex items-center gap-1 text-xs font-medium ${getHistoryForItem(state.rateHistory, b.provider).length ? 'text-sky-300 hover:bg-sky-500/15' : 'text-slate-400 hover:bg-slate-800'} px-2 py-1 rounded-lg transition">
                <i data-lucide="history" class="w-3.5 h-3.5"></i>
                <span>History</span>
              </button>
              <button data-edit-bill="${i}" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 px-2.5 py-1 rounded-lg hover:bg-indigo-500/10 transition">Edit</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

export function renderCardsTables(state) {
  const indexed = state.cards.map((c, idx) => ({ ...c, originalIndex: idx }));
  const promo = indexed
    .filter((c) => c.isZeroApr)
    .sort((a, b) => (a.promoExpires || '9999').localeCompare(b.promoExpires || '9999'));
  const standard = indexed
    .filter((c) => !c.isZeroApr)
    .sort((a, b) => (a.dueDay || 99) - (b.dueDay || 99));

  document.getElementById('promo-cards-tbody').innerHTML = promo
    .map((c) => {
      const mos = computePromoMonthsLeft(c.promoExpires);
      const targetMo = computePromoMonthlyTarget(c.currentBalance, mos);
      const urgent = mos !== null && mos <= 2.5;
      const badgeClass = urgent
        ? 'bg-rose-950/70 text-rose-300 border-rose-800'
        : 'bg-slate-800 text-slate-300 border-slate-700';
      return `
        <tr class="hover:bg-slate-800/40 transition">
          <td class="py-3 px-4">
            <div class="font-medium text-white">${escapeHtml(c.name)}</div>
            <div class="text-xs text-slate-400">•••• ${escapeHtml(c.last4)} · Due ${ordinalDay(c.dueDay)} · ${escapeHtml(c.autopayRule)}</div>
          </td>
          <td class="py-3 px-4 text-right font-mono font-semibold text-white">${formatCurrency(c.currentBalance)}</td>
          <td class="py-3 px-4 text-slate-300 font-mono text-xs">${escapeHtml(c.promoExpires || '—')}</td>
          <td class="py-3 px-4 text-right">
            <span class="inline-flex px-2 py-0.5 rounded-md text-xs font-mono border ${badgeClass}">${mos !== null ? mos.toFixed(1) + ' mo' : '—'}</span>
          </td>
          <td class="py-3 px-4 text-right font-mono text-amber-300">${formatCurrency(targetMo)}</td>
          <td class="py-3 px-4 text-right font-mono text-slate-300 hidden sm:table-cell">${formatCurrency(effectiveAutopayAmount(c))}</td>
          <td class="py-3 px-4 text-right">
            <button data-edit-card="${c.originalIndex}" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 px-2.5 py-1 rounded-lg hover:bg-indigo-500/10 transition">Update</button>
          </td>
        </tr>
      `;
    })
    .join('');

  document.getElementById('other-cards-tbody').innerHTML = standard
    .map((c) => `
      <tr class="hover:bg-slate-800/40 transition">
        <td class="py-3 px-4">
          <div class="font-medium text-white">${escapeHtml(c.name)}</div>
          <div class="text-xs text-slate-400">•••• ${escapeHtml(c.last4)} · ${escapeHtml(c.issuer)}</div>
        </td>
        <td class="py-3 px-4 font-mono text-xs text-slate-200">${ordinalDay(c.dueDay)}</td>
        <td class="py-3 px-4 hidden md:table-cell text-xs text-slate-400">${escapeHtml(c.autopayRule)}</td>
        <td class="py-3 px-4 text-right font-mono text-slate-300">${formatCurrency(c.currentBalance)}</td>
        <td class="py-3 px-4 text-right font-mono font-semibold text-white">${formatCurrency(effectiveAutopayAmount(c))}</td>
        <td class="py-3 px-4 text-right">
          <button data-edit-card="${c.originalIndex}" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 px-2.5 py-1 rounded-lg hover:bg-indigo-500/10 transition">Update</button>
        </td>
      </tr>
    `)
    .join('');
}

export function renderMortgageTab(state) {
  document.getElementById('mortgage-schedule-tbody').innerHTML = state.mortgageSchedule
    .map(
      (s) => `
      <tr class="hover:bg-slate-800/40 transition">
        <td class="py-3 px-4 font-medium text-white">${escapeHtml(s.period)}</td>
        <td class="py-3 px-4 text-slate-300">${escapeHtml(s.timeline)}</td>
        <td class="py-3 px-4 font-mono text-indigo-300">${escapeHtml(s.rate)}</td>
        <td class="py-3 px-4 text-right font-mono text-slate-200">${escapeHtml(s.borrowerPI)}</td>
        <td class="py-3 px-4 text-right font-mono text-slate-400 hidden sm:table-cell">${escapeHtml(s.escrow)}</td>
        <td class="py-3 px-4 text-right font-mono font-semibold text-white">${escapeHtml(s.totalMonthly)}</td>
      </tr>
    `
    )
    .join('');

  const totalSaved = state.canceledLog.reduce((sum, c) => sum + c.monthlySavings, 0);
  document.getElementById('canceled-savings-badge').textContent =
    `${formatCurrency(totalSaved)}/mo (${formatCurrency(totalSaved * 12)}/yr) saved`;

  document.getElementById('canceled-tbody').innerHTML = state.canceledLog
    .map(
      (c) => `
      <tr class="hover:bg-slate-800/40 transition">
        <td class="py-3 px-4">
          <div class="font-medium text-white">${escapeHtml(c.item)}</div>
          <div class="text-xs text-slate-400">${escapeHtml(c.notes)}</div>
        </td>
        <td class="py-3 px-4 hidden sm:table-cell text-xs text-slate-300">${escapeHtml(c.status)}</td>
        <td class="py-3 px-4 text-right font-mono text-emerald-300">${formatCurrency(c.monthlySavings)}</td>
      </tr>
    `
    )
    .join('');
}

export function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

function localTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function classifyActionItems(items, todayIso = localTodayIso()) {
  const all = Array.isArray(items) ? items : [];
  const activeOpen = [];
  const scheduled = [];
  const done = [];

  all.forEach((a) => {
    if (/^done$/i.test(a.status)) {
      done.push(a);
    } else if (a.showOnDate && /^\d{4}-\d{2}-\d{2}$/.test(a.showOnDate) && a.showOnDate > todayIso) {
      scheduled.push(a);
    } else {
      activeOpen.push(a);
    }
  });

  const byDue = (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
  const byShow = (a, b) => (a.showOnDate || a.dueDate || '9999').localeCompare(b.showOnDate || b.dueDate || '9999');
  activeOpen.sort(byDue);
  scheduled.sort(byShow);
  done.sort(byDue);

  return { activeOpen, scheduled, done, orderedAll: [...activeOpen, ...scheduled, ...done] };
}

export function renderActionItemsBanner(state) {
  const box = document.getElementById('action-items-banner');
  if (!box) return;

  const { activeOpen, scheduled, done, orderedAll } = classifyActionItems(state.actionItems);

  if (!activeOpen.length && !scheduled.length && !state.showAllTodos) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }

  box.classList.remove('hidden');

  // Quiet single-line bar when zero reminders are currently active (only future scheduled items exist)
  if (!activeOpen.length && !state.showAllTodos) {
    const nextStart = scheduled[0]?.showOnDate ? ` · next opens ${escapeHtml(scheduled[0].showOnDate)}` : '';
    box.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs text-slate-400">
          <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-300">
            <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
          </span>
          <span class="text-slate-200 font-medium">No active reminders today</span>
          <span>(${scheduled.length} scheduled later${nextStart})</span>
        </div>
        <button id="btn-toggle-todos" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition">
          Show all (${orderedAll.length})
        </button>
      </div>
    `;
    return;
  }

  const visible = state.showAllTodos ? orderedAll : activeOpen;
  const todayIso = localTodayIso();

  const priorityBadge = (p) => {
    if (/high/i.test(p)) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    if (/medium/i.test(p)) return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
    return 'bg-slate-800 text-slate-300 border-slate-700';
  };

  box.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-300">
          <i data-lucide="bell-ring" class="w-3.5 h-3.5"></i>
        </span>
        <h2 class="text-xs sm:text-sm font-semibold text-white">Action Items &amp; Reminders</h2>
        <span class="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 font-medium">${activeOpen.length} active</span>
        ${scheduled.length > 0 ? `<span class="text-[11px] text-slate-400">${scheduled.length} scheduled later</span>` : ''}
      </div>
      ${
        scheduled.length > 0 || done.length > 0
          ? `<button id="btn-toggle-todos" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition">
               ${state.showAllTodos ? 'Hide future &amp; done' : `Show all (${orderedAll.length})`}
             </button>`
          : ''
      }
    </div>
    <div class="divide-y divide-slate-800/80">
      ${visible
        .map((item) => {
          const isDone = /^done$/i.test(item.status);
          const isFuture = !isDone && item.showOnDate && /^\d{4}-\d{2}-\d{2}$/.test(item.showOnDate) && item.showOnDate > todayIso;
          return `
            <div class="py-2.5 first:pt-1 last:pb-0 flex flex-wrap items-center justify-between gap-3 ${isDone ? 'opacity-55' : isFuture ? 'opacity-75' : ''}">
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border font-semibold ${priorityBadge(item.priority)}">${escapeHtml(item.priority || 'Task')}</span>
                  ${isFuture ? `<span class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">Starts ${escapeHtml(item.showOnDate)}</span>` : ''}
                  ${item.dueDate ? `<span class="text-[11px] font-mono text-slate-400">Due ${escapeHtml(item.dueDate)}</span>` : ''}
                  ${item.recurrence ? `<span class="text-[11px] text-slate-500">· ${escapeHtml(item.recurrence)}</span>` : ''}
                </div>
                <p class="text-xs sm:text-sm font-medium ${isDone ? 'line-through text-slate-400' : 'text-white'}">${escapeHtml(item.title)}</p>
                ${item.notes ? `<p class="text-[11px] text-slate-400">${escapeHtml(item.notes)}</p>` : ''}
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${
                  item.actionUrl && /^https?:\/\//i.test(item.actionUrl)
                    ? `<a href="${safeHref(item.actionUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition">
                         <span>${escapeHtml(item.actionLabel)}</span>
                         <i data-lucide="external-link" class="w-3 h-3"></i>
                       </a>`
                    : ''
                }
                ${
                  isDone
                    ? `<button data-todo-status="Open" data-todo-row="${item.row}" type="button" class="text-xs font-medium px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition">Reopen</button>`
                    : `<button data-todo-status="Done" data-todo-row="${item.row}" type="button" class="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 transition">
                         <i data-lucide="check" class="w-3.5 h-3.5"></i>
                         <span>Mark Done</span>
                       </button>`
                }
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

const QUICK_CAT_META = {
  dining: {
    fallback: 'Restaurants, cafes, coffee shops & fast food',
    match: (cat) => /dining|coffee|cafe/i.test(cat)
  },
  groceries: {
    fallback: 'Supermarkets & grocery stores',
    match: (cat) => /grocer|whole foods/i.test(cat)
  },
  gas: {
    fallback: 'Gas stations & fuel pumps',
    match: (cat) => /gas/i.test(cat)
  },
  online: {
    fallback: 'Online retail & e-commerce orders',
    match: (cat) => /online|amazon/i.test(cat)
  },
  other: {
    fallback: 'General retail, wholesale clubs, utilities & services',
    match: (cat) => /everything else|insurance|wholesale|drugstore|utilit|travel/i.test(cat)
  }
};

export function renderRewardsTab(state) {
  const spotlight = document.getElementById('rewards-spotlight');
  const grid = document.getElementById('rewards-grid');
  const allWrap = document.getElementById('rewards-all-wrapper');
  const toggleAllBtn = document.getElementById('btn-toggle-all-rewards');
  const capsStrip = document.getElementById('rewards-caps-strip');
  const pillsEl = document.getElementById('audit-card-pills');
  const detailEl = document.getElementById('audit-card-detail');
  const missedBadge = document.getElementById('audit-missed-badge');
  if (!spotlight) return;

  const activeQuick = state.quickRewardCat || 'dining';
  document.querySelectorAll('.quick-cat-btn').forEach((btn) => {
    const active = btn.dataset.quickCat === activeQuick;
    btn.className = active
      ? 'quick-cat-btn flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border bg-indigo-600 border-indigo-500 text-white shadow-sm transition' + (btn.dataset.quickCat === 'other' ? ' col-span-2 sm:col-span-1' : '')
      : 'quick-cat-btn flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white transition' + (btn.dataset.quickCat === 'other' ? ' col-span-2 sm:col-span-1' : '');
  });

  const meta = QUICK_CAT_META[activeQuick] || QUICK_CAT_META.dining;
  const matched = (state.cardRewards || []).filter((r) => meta.match(r.category));
  const primaryList = matched.slice(0, 2);

  spotlight.innerHTML = `
    <div class="text-xs text-slate-400 bg-slate-950/70 border border-slate-800/80 rounded-lg px-3.5 py-2">
      <span class="text-slate-300 font-medium">Examples:</span> ${escapeHtml((() => { const names = [...new Set((state.transactionsAudit || []).filter((t) => meta.match(t.category)).map((t) => t.merchant))].slice(0, 6); return names.length ? names.join(', ') : meta.fallback; })())}
    </div>
    <div class="grid grid-cols-1 ${primaryList.length > 1 ? 'md:grid-cols-2' : ''} gap-3">
      ${primaryList
        .map((item) => {
          const hasHack = item.giftCardHack && !/^n\/a$/i.test(item.giftCardHack) && !/^direct/i.test(item.giftCardHack);
          return `
            <article class="bg-slate-950/90 border border-indigo-500/30 rounded-xl p-4 space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="text-[11px] uppercase tracking-wider text-indigo-300/80 font-semibold">${escapeHtml(item.category)}</p>
                  <p class="text-base font-bold text-white mt-0.5">${escapeHtml(item.bestCard)}</p>
                </div>
                <span class="shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  ${escapeHtml(item.bestRate)}
                </span>
              </div>
              <div class="text-xs text-slate-400 space-y-1">
                <p><span class="text-slate-300 font-medium">Runner-up:</span> ${escapeHtml(item.runnerUpCard)} (${escapeHtml(item.runnerUpRate)})</p>
                ${item.capOrRule ? `<p><span class="text-slate-300 font-medium">Cap:</span> ${escapeHtml(item.capOrRule)}</p>` : ''}
              </div>
              ${
                hasHack
                  ? `<div class="bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2 text-xs text-amber-200">
                       <span class="font-semibold text-amber-300">Gift Card Hack:</span> ${escapeHtml(item.giftCardHack)}
                     </div>`
                  : ''
              }
              ${item.notes ? `<p class="text-[11px] text-slate-400 pt-1.5 border-t border-slate-800/80">${escapeHtml(item.notes)}</p>` : ''}
            </article>
          `;
        })
        .join('')}
    </div>
  `;

  if (allWrap && toggleAllBtn) {
    allWrap.classList.toggle('hidden', !state.showAllRewards);
    toggleAllBtn.textContent = state.showAllRewards ? 'Hide full list' : `Show all ${(state.cardRewards || []).length} categories`;
  }

  if (grid && state.showAllRewards) {
    const q = (state.rewardsQuery || '').trim().toLowerCase();
    const filtered = (state.cardRewards || []).filter((item) => {
      if (!q) return true;
      return [item.category, item.bestCard, item.bestRate, item.runnerUpCard, item.giftCardHack, item.notes]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    grid.innerHTML = filtered
      .map(
        (item) => `
          <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
            <div class="flex items-start justify-between gap-2">
              <p class="text-xs font-semibold text-white">${escapeHtml(item.category)}</p>
              <span class="text-[11px] font-semibold text-emerald-300">${escapeHtml(item.bestRate)}</span>
            </div>
            <p class="text-xs text-indigo-300 font-medium">${escapeHtml(item.bestCard)}</p>
            <p class="text-[11px] text-slate-400">Runner-up: ${escapeHtml(item.runnerUpCard)} (${escapeHtml(item.runnerUpRate)}) · ${escapeHtml(item.capOrRule)}</p>
          </div>
        `
      )
      .join('');
  }

  // Block 2: Goal & Cap Progress Bars
  const txns = state.transactionsAudit || [];
  const annualGoalCard = (state.cardRewards || []).find((r) => /hotel|travel/i.test(r.category))?.bestCard || '';
  const annualGoalSpend = annualGoalCard ? txns.filter((t) => t.cardUsed.toLowerCase().includes(annualGoalCard.split('(')[0].trim().toLowerCase())).reduce((s, t) => s + t.amount, 0) : 0;
  const freedomQ4Spend = txns
    .filter((t) => { const qCard = (state.cardRewards || []).find((r) => /5% \(q/i.test(r.bestRate))?.bestCard || ''; return qCard && t.cardUsed.toLowerCase().includes(qCard.split('(')[0].trim().toLowerCase()) && /dining|grocer/i.test(t.category); })
    .reduce((s, t) => s + t.amount, 0);

  if (capsStrip) {
    const bevyPct = Math.min(100, (annualGoalSpend / 15000) * 100);
    const freedomPct = Math.min(100, (freedomQ4Spend / 1500) * 100);
    capsStrip.innerHTML = `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-semibold text-white">Annual Spend Goal ($15k Target)</p>
          <span class="text-xs font-mono text-indigo-300">${formatCurrency(annualGoalSpend)} / $15,000</span>
        </div>
        <div class="h-2 rounded-full bg-slate-800 overflow-hidden">
          <div class="h-full bg-indigo-500 rounded-full" style="width:${Math.max(2, bevyPct)}%"></div>
        </div>
        <p class="text-[11px] text-slate-400">Partial 2026 window (Sep–Nov audit). Resets to full-year tracking Jan 1, 2027 ($1,250/mo pace).</p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-semibold text-white">Quarterly 5% Bonus Cap ($1,500)</p>
          <span class="text-xs font-mono text-emerald-300">${formatCurrency(freedomQ4Spend)} / $1,500</span>
        </div>
        <div class="h-2 rounded-full bg-slate-800 overflow-hidden">
          <div class="h-full bg-emerald-500 rounded-full" style="width:${Math.max(2, freedomPct)}%"></div>
        </div>
        <p class="text-[11px] text-slate-400">Q4 2026 Dining &amp; Grocery spend on Freedom (max $75 back). Activate by Dec 14 at chasebonus.com.</p>
      </div>
    `;
  }

  // Block 3: Per-Card Drill-Down
  if (!pillsEl || !detailEl) return;
  const totalMissed = txns.reduce((s, t) => s + t.estMissedValue, 0);
  if (missedBadge) {
    missedBadge.textContent = `Est. missed (90d): ${formatCurrency(totalMissed)} (~${formatCurrency(totalMissed * 4)}/yr)`;
  }

  const cardSet = new Set();
  txns.forEach((t) => {
    if (t.cardUsed) cardSet.add(t.cardUsed);
    if (t.bestCard) cardSet.add(t.bestCard);
  });
  const cardNames = Array.from(cardSet);
  if (!state.selectedAuditCard || !cardNames.includes(state.selectedAuditCard)) {
    state.selectedAuditCard = cardNames[0] || '';
  }

  pillsEl.innerHTML = cardNames
    .map((name) => {
      const active = name === state.selectedAuditCard;
      const moveCount = txns.filter((t) => t.bestCard === name && t.cardUsed !== name).length;
      return `
        <button data-audit-card="${escapeHtml(name)}" type="button" class="audit-card-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
          active
            ? 'bg-indigo-600 border-indigo-500 text-white'
            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
        }">
          <span>${escapeHtml(name)}</span>
          ${moveCount > 0 ? `<span class="text-[10px] px-1.5 py-0.2 rounded-full ${active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-300'}">+${moveCount}</span>` : ''}
        </button>
      `;
    })
    .join('');

  const sel = state.selectedAuditCard;
  const onThisCard = txns.filter((t) => t.cardUsed === sel);
  const shouldMoveHere = txns.filter((t) => t.bestCard === sel && t.cardUsed !== sel);
  const moveMissedTotal = shouldMoveHere.reduce((s, t) => s + t.estMissedValue, 0);

  const renderTxnRow = (t, isMoveList) => {
    const isTop = /^top/i.test(t.status);
    return `
      <tr class="hover:bg-slate-800/35 transition">
        <td class="py-2.5 px-3 font-mono text-xs text-slate-400 whitespace-nowrap">${escapeHtml(t.date)}</td>
        <td class="py-2.5 px-3">
          <p class="text-xs font-medium text-white">${escapeHtml(t.merchant)}</p>
          <p class="text-[11px] text-slate-400">${escapeHtml(t.category)}${isMoveList ? ` · Currently on ${escapeHtml(t.cardUsed)} (${escapeHtml(t.currentRate)})` : ''}</p>
        </td>
        <td class="py-2.5 px-3 text-right font-mono text-xs text-white whitespace-nowrap">${formatCurrency(t.amount)}</td>
        <td class="py-2.5 px-3 text-right whitespace-nowrap">
          ${
            isMoveList
              ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${escapeHtml(t.bestRate)} (+${formatCurrency(t.estMissedValue)})</span>`
              : isTop
              ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Top Rate (${escapeHtml(t.currentRate)})</span>`
              : `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-200 border border-amber-500/30">Use ${escapeHtml(t.bestCard.replace(/\s*\(.*/, ''))} (${escapeHtml(t.bestRate)})</span>`
          }
        </td>
      </tr>
    `;
  };

  detailEl.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-slate-950/70 border border-slate-800 rounded-xl overflow-hidden">
        <div class="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <h3 class="text-xs font-semibold text-white">Should Move to ${escapeHtml(sel)}</h3>
          <span class="text-[11px] text-emerald-300 font-medium">${shouldMoveHere.length} txns · +${formatCurrency(moveMissedTotal)}</span>
        </div>
        ${
          shouldMoveHere.length
            ? `<div class="overflow-x-auto max-h-80 overflow-y-auto"><table class="w-full text-left border-collapse"><tbody class="divide-y divide-slate-800/70">${shouldMoveHere.map((t) => renderTxnRow(t, true)).join('')}</tbody></table></div>`
            : `<p class="p-4 text-xs text-slate-400">No misrouted purchases from other cards belong on this card.</p>`
        }
      </div>

      <div class="bg-slate-950/70 border border-slate-800 rounded-xl overflow-hidden">
        <div class="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <h3 class="text-xs font-semibold text-white">Currently on ${escapeHtml(sel)}</h3>
          <span class="text-[11px] text-slate-400">${onThisCard.length} txns</span>
        </div>
        ${
          onThisCard.length
            ? `<div class="overflow-x-auto max-h-80 overflow-y-auto"><table class="w-full text-left border-collapse"><tbody class="divide-y divide-slate-800/70">${onThisCard.map((t) => renderTxnRow(t, false)).join('')}</tbody></table></div>`
            : `<p class="p-4 text-xs text-slate-400">No audited purchases logged on this card in the 90-day window.</p>`
        }
      </div>
    </div>
  `;
}

export function getHistoryForItem(rateHistory, itemName) {
  const target = String(itemName || '').trim().toLowerCase();
  if (!target || !Array.isArray(rateHistory)) return [];
  return rateHistory
    .filter((h) => h.itemName.toLowerCase() === target)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
}

function buildTrendSvg(entries, isIncome) {
  if (entries.length < 2) return '';
  const w = 560;
  const h = 150;
  const padL = 56;
  const padR = 18;
  const padT = 18;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const vals = entries.map((e) => e.amount);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = maxVal - minVal;
  const yMin = span > 0 ? Math.max(0, minVal - span * 0.15) : Math.max(0, minVal * 0.9);
  const yMax = span > 0 ? maxVal + span * 0.15 : (maxVal > 0 ? maxVal * 1.1 : 10);
  const ySpan = yMax - yMin || 1;

  const pts = entries.map((e, i) => {
    const x = padL + (i / (entries.length - 1)) * plotW;
    const y = padT + plotH - ((e.amount - yMin) / ySpan) * plotH;
    return { x, y, entry: e };
  });

  const linePoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    `M ${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ` +
    pts.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') +
    ` L ${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const strokeColor = isIncome ? '#34d399' : '#38bdf8';
  const fillColor = isIncome ? '#10b981' : '#0ea5e9';
  const midVal = (yMin + yMax) / 2;

  const xLabels = [0, Math.floor((entries.length - 1) / 2), entries.length - 1]
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .map((idx) => {
      const p = pts[idx];
      const anchor = idx === 0 ? 'start' : idx === entries.length - 1 ? 'end' : 'middle';
      return `<text x="${p.x.toFixed(1)}" y="${h - 6}" text-anchor="${anchor}" fill="#94a3b8" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${escapeHtml(entries[idx].effectiveDate.slice(0, 7))}</text>`;
    })
    .join('');

  const dots = pts
    .map(
      (p) => `
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${strokeColor}" stroke="#0f172a" stroke-width="2">
        <title>${escapeHtml(p.entry.effectiveDate)}: ${formatCurrency(p.entry.amount)} (${escapeHtml(p.entry.eventType)})</title>
      </circle>`
    )
    .join('');

  return `
    <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
      <svg viewBox="0 0 ${w} ${h}" class="w-full h-36 sm:h-40 overflow-visible" role="img" aria-label="Historical trend chart">
        <defs>
          <linearGradient id="histAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${fillColor}" stop-opacity="0.28" />
            <stop offset="100%" stop-color="${fillColor}" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#1e293b" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${(padT + plotH / 2).toFixed(1)}" x2="${w - padR}" y2="${(padT + plotH / 2).toFixed(1)}" stroke="#1e293b" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#334155" />
        <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" fill="#94a3b8" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${formatCurrency(yMax)}</text>
        <text x="${padL - 8}" y="${(padT + plotH / 2 + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${formatCurrency(midVal)}</text>
        <text x="${padL - 8}" y="${padT + plotH + 3}" text-anchor="end" fill="#94a3b8" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${formatCurrency(yMin)}</text>
        <path d="${areaPath}" fill="url(#histAreaGrad)" />
        <polyline fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${linePoints}" />
        ${dots}
        ${xLabels}
      </svg>
    </div>
  `;
}

const HIST_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function buildSameMonthSvg(monthEntries, isIncome, monthLabel) {
  if (!monthEntries.length) return '';
  const w = 560;
  const h = 148;
  const padL = 56;
  const padR = 20;
  const padT = 22;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const vals = monthEntries.map((e) => e.amount);
  const maxVal = Math.max(...vals, 1);
  const yMax = maxVal * 1.18;
  const midVal = yMax / 2;
  const barColor = isIncome ? '#10b981' : '#38bdf8';

  const count = monthEntries.length;
  const slotW = plotW / Math.max(count, 1);
  const barW = Math.min(56, Math.max(24, slotW * 0.48));

  const bars = monthEntries
    .map((e, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const barH = Math.max(4, (e.amount / yMax) * plotH);
      const x = cx - barW / 2;
      const y = padT + plotH - barH;
      const yr = e.effectiveDate.slice(0, 4);
      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${barColor}" fill-opacity="0.78">
            <title>${escapeHtml(monthLabel)} ${escapeHtml(yr)} (${escapeHtml(e.effectiveDate)}): ${formatCurrency(e.amount)}</title>
          </rect>
          <text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="#e2e8f0" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${formatCurrency(e.amount)}</text>
          <text x="${cx.toFixed(1)}" y="${h - 7}" text-anchor="middle" fill="#94a3b8" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${escapeHtml(monthLabel)} ${escapeHtml(yr)}</text>
        </g>`;
    })
    .join('');

  return `
    <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
      <svg viewBox="0 0 ${w} ${h}" class="w-full h-36 sm:h-40 overflow-visible" role="img" aria-label="Same-month year-over-year chart">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#1e293b" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${(padT + plotH / 2).toFixed(1)}" x2="${w - padR}" y2="${(padT + plotH / 2).toFixed(1)}" stroke="#1e293b" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#334155" />
        <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" fill="#94a3b8" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${formatCurrency(yMax)}</text>
        <text x="${padL - 8}" y="${(padT + plotH / 2 + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">${formatCurrency(midVal)}</text>
        <text x="${padL - 8}" y="${padT + plotH + 3}" text-anchor="end" fill="#94a3b8" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace">$0.00</text>
        ${bars}
      </svg>
    </div>
  `;
}

export function renderHistoryModal(state, itemName) {
  const titleEl = document.getElementById('history-modal-title');
  const subtitleEl = document.getElementById('history-modal-subtitle');
  const bodyEl = document.getElementById('history-modal-body');
  if (!titleEl || !bodyEl) return;

  const entries = getHistoryForItem(state.rateHistory, itemName);
  const isIncome = entries.some((e) => /income/i.test(e.itemType)) || /payroll|salary|income/i.test(itemName);
  const viewMode = state.historyViewMode === 'same_month' ? 'same_month' : 'chronological';

  titleEl.textContent = itemName + ' — History';
  subtitleEl.textContent = entries.length
    ? `${entries.length} verified ${entries.length === 1 ? 'record' : 'records'} from ${entries[0].effectiveDate} to ${entries[entries.length - 1].effectiveDate}`
    : 'No historical entries logged yet in the Rate_History tab.';

  if (!entries.length) {
    bodyEl.innerHTML = `
      <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-6 text-center space-y-2">
        <p class="text-sm text-slate-300">No historical rate changes or statements logged for <span class="text-white font-medium">${escapeHtml(itemName)}</span> yet.</p>
        <p class="text-xs text-slate-400">Click <span class="text-indigo-300 font-medium">+ Log Entry</span> above to record a baseline or rate change directly to your Google Sheet.</p>
      </div>
    `;
    return;
  }

  const first = entries[0];
  const latest = entries[entries.length - 1];
  const netDelta = latest.amount - first.amount;
  const netPct = first.amount > 0 ? (netDelta / first.amount) * 100 : 0;
  const avg = entries.reduce((s, e) => s + e.amount, 0) / entries.length;
  const minVal = Math.min(...entries.map((e) => e.amount));
  const maxVal = Math.max(...entries.map((e) => e.amount));

  const deltaColor = (d) => {
    if (Math.abs(d) < 0.005) return 'text-slate-400';
    if (isIncome) return d > 0 ? 'text-emerald-300' : 'text-amber-300';
    return d > 0 ? 'text-rose-300' : 'text-emerald-300';
  };

  const eventBadge = (ev) => {
    if (/billed|upcoming/i.test(ev)) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (/rate change/i.test(ev)) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    if (/renewal/i.test(ev)) return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    if (/paycheck/i.test(ev)) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    return 'bg-slate-800 text-slate-300 border-slate-700';
  };

  // Count records per calendar month (0..11) for Same-Month YoY mode
  const monthCounts = Array(12).fill(0);
  entries.forEach((e) => {
    const m = parseInt(e.effectiveDate.slice(5, 7), 10) - 1;
    if (m >= 0 && m < 12) monthCounts[m]++;
  });
  let selectedMonth = Number.isInteger(state.historySelectedMonth) ? state.historySelectedMonth : new Date().getMonth();
  if (selectedMonth < 0 || selectedMonth > 11) selectedMonth = new Date().getMonth();

  const sameMonthEntries = entries
    .filter((e) => parseInt(e.effectiveDate.slice(5, 7), 10) - 1 === selectedMonth)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));

  const renderSourceCell = (e) =>
    /^https?:\/\//i.test(e.sourceLink)
      ? `<a href="${safeHref(e.sourceLink)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200 underline underline-offset-2">Email<i data-lucide="external-link" class="w-3 h-3"></i></a>`
      : `<span class="text-[11px] text-slate-500">${escapeHtml(e.sourceLink || 'Manual')}</span>`;

  let chartAndTableHtml = '';

  if (viewMode === 'same_month') {
    const monthLabel = HIST_MONTHS[selectedMonth];
    const monthPillsHtml = HIST_MONTHS.map((mName, idx) => {
      const cnt = monthCounts[idx];
      const active = idx === selectedMonth;
      const cls = active
        ? 'bg-sky-600 text-white border-sky-500'
        : cnt > 0
          ? 'bg-slate-950 text-slate-200 border-slate-700 hover:border-sky-500/60 hover:text-white'
          : 'bg-slate-950/40 text-slate-500 border-slate-800/70 hover:text-slate-300';
      return `
        <button type="button" data-history-month-pick="${idx}" class="px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${cls}">
          ${mName}${cnt > 0 ? ` <span class="opacity-75 font-mono">(${cnt})</span>` : ''}
        </button>`;
    }).join('');

    const yoyRowsHtml = sameMonthEntries.length
      ? [...sameMonthEntries]
          .map((e, idx) => {
            const prevSame = idx > 0 ? sameMonthEntries[idx - 1] : null;
            const yoyDelta = prevSame ? e.amount - prevSame.amount : 0;
            const yoyPct = prevSame && prevSame.amount > 0 ? (yoyDelta / prevSame.amount) * 100 : 0;
            const yoyStr = prevSame
              ? `${formatCurrency(yoyDelta, true)} (${yoyPct > 0 ? '+' : ''}${yoyPct.toFixed(1)}%)`
              : 'Baseline yr';
            return { e, prevSame, yoyDelta, yoyStr };
          })
          .reverse()
          .map(
            ({ e, prevSame, yoyDelta, yoyStr }) => `
            <tr class="hover:bg-slate-800/40 transition">
              <td class="py-2.5 px-3 font-mono text-xs text-slate-300 whitespace-nowrap">${escapeHtml(e.effectiveDate)}</td>
              <td class="py-2.5 px-3">
                <span class="inline-flex px-2 py-0.5 rounded-md text-[10px] font-medium border ${eventBadge(e.eventType)} whitespace-nowrap">${escapeHtml(e.eventType)}</span>
                ${e.notes ? `<div class="text-[11px] text-slate-400 mt-0.5">${escapeHtml(e.notes)}</div>` : ''}
              </td>
              <td class="py-2.5 px-3 text-right font-mono text-xs font-semibold text-white whitespace-nowrap">${formatCurrency(e.amount)}</td>
              <td class="py-2.5 px-3 text-right font-mono text-xs ${prevSame ? deltaColor(yoyDelta) : 'text-slate-500'} whitespace-nowrap">${yoyStr}</td>
              <td class="py-2.5 px-3 text-right whitespace-nowrap">${renderSourceCell(e)}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="5" class="py-6 px-3 text-center text-xs text-slate-400">No ${escapeHtml(monthLabel)} bills recorded yet. As future ${escapeHtml(monthLabel)} statements arrive, they will stack here by year.</td></tr>`;

    const smAvg = sameMonthEntries.length
      ? sameMonthEntries.reduce((s, e) => s + e.amount, 0) / sameMonthEntries.length
      : 0;

    chartAndTableHtml = `
      <div class="space-y-3">
        <div class="flex flex-wrap items-center gap-1.5">${monthPillsHtml}</div>
        ${
          sameMonthEntries.length
            ? `<div class="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                 <span class="text-slate-300"><strong class="text-white">${escapeHtml(monthLabel)}</strong> across ${sameMonthEntries.length} ${sameMonthEntries.length === 1 ? 'year' : 'years'}</span>
                 <span class="font-mono text-sky-300">${escapeHtml(monthLabel)} Avg: ${formatCurrency(smAvg)}</span>
               </div>
               ${buildSameMonthSvg(sameMonthEntries, isIncome, monthLabel)}`
            : ''
        }
        <div class="bg-slate-950/50 border border-slate-800 rounded-xl overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-900/70">
                  <th class="py-2.5 px-3">Date</th>
                  <th class="py-2.5 px-3">Event &amp; Notes</th>
                  <th class="py-2.5 px-3 text-right">Amount</th>
                  <th class="py-2.5 px-3 text-right">YoY Change</th>
                  <th class="py-2.5 px-3 text-right">Source</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">${yoyRowsHtml}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } else {
    const rowsHtml = [...entries]
      .reverse()
      .map((e) => {
        const signPct = e.deltaPct > 0 ? `+${e.deltaPct.toFixed(1)}%` : `${e.deltaPct.toFixed(1)}%`;
        return `
          <tr class="hover:bg-slate-800/40 transition">
            <td class="py-2.5 px-3 font-mono text-xs text-slate-300 whitespace-nowrap">${escapeHtml(e.effectiveDate)}</td>
            <td class="py-2.5 px-3">
              <span class="inline-flex px-2 py-0.5 rounded-md text-[10px] font-medium border ${eventBadge(e.eventType)} whitespace-nowrap">${escapeHtml(e.eventType)}</span>
              ${e.notes ? `<div class="text-[11px] text-slate-400 mt-0.5">${escapeHtml(e.notes)}</div>` : ''}
            </td>
            <td class="py-2.5 px-3 text-right font-mono text-xs font-semibold text-white whitespace-nowrap">${formatCurrency(e.amount)}</td>
            <td class="py-2.5 px-3 text-right font-mono text-xs ${deltaColor(e.delta)} whitespace-nowrap">
              ${Math.abs(e.delta) < 0.005 ? '—' : `${formatCurrency(e.delta, true)} (${signPct})`}
            </td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">${renderSourceCell(e)}</td>
          </tr>
        `;
      })
      .join('');

    chartAndTableHtml = `
      ${buildTrendSvg(entries, isIncome)}
      <div class="bg-slate-950/50 border border-slate-800 rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-900/70">
                <th class="py-2.5 px-3">Date</th>
                <th class="py-2.5 px-3">Event &amp; Notes</th>
                <th class="py-2.5 px-3 text-right">Amount</th>
                <th class="py-2.5 px-3 text-right">Change</th>
                <th class="py-2.5 px-3 text-right">Source</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  bodyEl.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
      <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
        <div class="text-[11px] text-slate-400">Latest</div>
        <div class="text-base font-mono font-bold text-white mt-0.5">${formatCurrency(latest.amount)}</div>
        <div class="text-[10px] text-slate-500">${escapeHtml(latest.effectiveDate)}</div>
      </div>
      <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
        <div class="text-[11px] text-slate-400">First Recorded</div>
        <div class="text-base font-mono font-semibold text-slate-200 mt-0.5">${formatCurrency(first.amount)}</div>
        <div class="text-[10px] text-slate-500">${escapeHtml(first.effectiveDate)}</div>
      </div>
      <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
        <div class="text-[11px] text-slate-400">Net Change</div>
        <div class="text-base font-mono font-bold ${deltaColor(netDelta)} mt-0.5">${entries.length > 1 ? formatCurrency(netDelta, true) : '—'}</div>
        <div class="text-[10px] text-slate-500">${entries.length > 1 ? (netPct > 0 ? '+' : '') + netPct.toFixed(1) + '% overall' : 'Single record'}</div>
      </div>
      <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
        <div class="text-[11px] text-slate-400">Avg / Range</div>
        <div class="text-base font-mono font-semibold text-slate-200 mt-0.5">${formatCurrency(avg)}</div>
        <div class="text-[10px] text-slate-500">${formatCurrency(minVal)} – ${formatCurrency(maxVal)}</div>
      </div>
    </div>

    ${(() => {
      const matchedBill = (state.bills || []).find((b) => b.provider.toLowerCase() === itemName.toLowerCase());
      const billCat = matchedBill?.category || '';
      if (!isSeasonalUtility(itemName, billCat)) return '';
      const now = new Date();
      const cards = [0, 1, 2].map((offset) => {
        const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        const mName = d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
        const fc = forecastSeasonalUtilityAmount(itemName, d.getFullYear(), d.getMonth(), latest.amount, state.rateHistory, billCat);
        const isConfirmed = fc.isConfirmedBill;
        return `
          <div class="${isConfirmed ? 'bg-emerald-950/35 border-emerald-500/30' : 'bg-sky-950/35 border-sky-500/25'} border rounded-xl p-2.5">
            <div class="flex items-center justify-between gap-1">
              <span class="text-[11px] font-medium ${isConfirmed ? 'text-emerald-200' : 'text-sky-200'}">${escapeHtml(mName)}</span>
              <span class="text-[10px] font-mono ${isConfirmed ? 'text-emerald-300 font-semibold' : 'text-sky-300'}">${isConfirmed ? 'Billed' : '+' + (fc.padPct * 100).toFixed(0) + '% Est'}</span>
            </div>
            <div class="text-sm font-mono font-bold text-white mt-0.5">${formatCurrency(fc.amount)}</div>
            <div class="text-[10px] text-slate-400 mt-0.5 leading-tight">${escapeHtml(fc.detail)}</div>
          </div>`;
      }).join('');
      return `
        <div class="space-y-1.5">
          <div class="text-[11px] font-medium text-sky-300 flex items-center gap-1.5">
            <i data-lucide="calendar-clock" class="w-3.5 h-3.5"></i>
            <span>Upcoming Bills &amp; Seasonal Forecast (uses confirmed email bill first, else seasonal est)</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">${cards}</div>
        </div>`;
    })()}

    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
      <div class="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
        <button type="button" data-history-view="chronological" class="px-3 py-1.5 rounded-md font-medium transition ${viewMode === 'chronological' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">
          Chronological
        </button>
        <button type="button" data-history-view="same_month" class="px-3 py-1.5 rounded-md font-medium transition ${viewMode === 'same_month' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">
          Same Month (YoY)
        </button>
      </div>
      <span class="text-[11px] text-slate-400">
        ${viewMode === 'same_month' ? 'Compare the same calendar month across years' : 'All recorded bills &amp; payments in date order'}
      </span>
    </div>

    ${chartAndTableHtml}
  `;
}

const GENERIC_FIXED_RE = /\b(security|insurance|mortgage|electric|gas|water|trash|hoa|student loan|annual fee|membership fee|renewal fee|google one)\b/i;
const MAJOR_ONETIME_RE = /\b(govee|one-time|one time project|home project)\b/i;

export function computeSafeToSpend(state, monthKey) {
  const monthlyIncome = state.income.reduce(
    (sum, i) => sum + monthlyEquivalent(i.netAmount, i.cadence),
    0
  );
  const fundedSubAccounts = state.bills
    .filter((b) => /funding transfer/i.test(b.provider) && b.perCycleAmount > 0)
    .map((b) => b.provider.split(/\s+/)[0].toLowerCase());
  const monthlyOutflow = state.bills.reduce((sum, b) => {
    const acctLow = (b.account || '').toLowerCase();
    if (fundedSubAccounts.some((prefix) => prefix && acctLow.includes(prefix) && acctLow.includes('debit'))) return sum;
    return sum + monthlyEquivalent(b.perCycleAmount, b.cadence);
  }, 0);
  const zeroAprMins = state.cards
    .filter((c) => c.isZeroApr && c.hitsChecking)
    .reduce((sum, c) => sum + effectiveAutopayAmount(c), 0);

  const monthlyCap = Math.max(0, monthlyIncome - monthlyOutflow - zeroAprMins);

  // Merge Transactions_Audit + Receipts (dedup exact date+amount, merchant+amount within +/-5d, OR dining tip drift on same card within +/-5d)
  const parseDayMs = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
  };
  const normMerchant = (name) =>
    String(name || '')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\.com\b/g, '')
      .replace(/^the\s+/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const merchantsMatch = (a, b) => {
    const na = normMerchant(a);
    const nb = normMerchant(b);
    if (!na || !nb) return false;
    if (na === nb || na.includes(nb) || nb.includes(na)) return true;
    const tokA = na.split(' ').filter((w) => w.length >= 3);
    const tokB = nb.split(' ').filter((w) => w.length >= 3);
    return tokA.length > 0 && tokB.length > 0 && tokA[0] === tokB[0];
  };
  const extractLast4 = (card) => {
    const m = /(\d{4})/.exec(String(card || ''));
    return m ? m[1] : '';
  };
  const cardsCompatible = (a, b) => {
    const la = extractLast4(a);
    const lb = extractLast4(b);
    return !la || !lb || la === lb;
  };
  const isDiningCategory = (cat) =>
    /dining|restaurant|food|bar|cafe|pizza|grill|bakery/i.test(String(cat || ''));
  const DEDUP_WINDOW_MS = 5 * 86400000;

  const merged = [];
  (state.transactionsAudit || []).forEach((t) => {
    merged.push({
      date: t.date,
      merchant: t.merchant,
      amount: Number(t.amount),
      card: t.cardUsed,
      category: t.category || 'Other',
      itemsSummary: t.notes || '',
      source: 'Audit',
      sourceLink: '',
      eventTag: t.eventTag || '',
      _receiptMatched: false
    });
  });
  (state.receipts || []).forEach((r) => {
    const rAmt = Number(r.total);
    const rMs = parseDayMs(r.date);
    const existing =
      merged.find(
        (m) => !m._receiptMatched && m.date === r.date && Math.abs(m.amount - rAmt) < 0.005
      ) ||
      merged.find((m) => {
        if (m._receiptMatched || Math.abs(m.amount - rAmt) >= 0.005) return false;
        const mMs = parseDayMs(m.date);
        return (
          Number.isFinite(rMs) &&
          Number.isFinite(mMs) &&
          Math.abs(rMs - mMs) <= DEDUP_WINDOW_MS &&
          merchantsMatch(m.merchant, r.merchant)
        );
      }) ||
      merged.find((m) => {
        if (m._receiptMatched || !(rAmt > 0) || m.amount <= rAmt) return false;
        if (!isDiningCategory(m.category) && !isDiningCategory(r.category)) return false;
        if (!cardsCompatible(m.card, r.paymentMethod)) return false;
        const mMs = parseDayMs(m.date);
        return (
          Number.isFinite(rMs) &&
          Number.isFinite(mMs) &&
          Math.abs(rMs - mMs) <= DEDUP_WINDOW_MS &&
          merchantsMatch(m.merchant, r.merchant) &&
          m.amount <= rAmt * 1.35 + 0.01
        );
      });

    if (existing) {
      existing._receiptMatched = true;
      if (r.date) existing.date = r.date;
      if (r.itemsSummary) existing.itemsSummary = r.itemsSummary;
      if (r.sourceLink) existing.sourceLink = r.sourceLink;
      if (r.source) existing.source = r.source;
      if (r.eventTag && !existing.eventTag) existing.eventTag = r.eventTag;
    } else {
      merged.push({
        date: r.date,
        merchant: r.merchant,
        amount: rAmt,
        card: r.paymentMethod || 'Card',
        category: r.category || 'Other',
        itemsSummary: r.itemsSummary || '',
        source: r.source || 'Receipt',
        sourceLink: r.sourceLink || '',
        eventTag: r.eventTag || '',
        _receiptMatched: true
      });
    }
  });

  // Available months (always include current calendar month)
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthSet = new Set([currentMonth]);
  merged.forEach((m) => {
    if (/^\d{4}-\d{2}/.test(m.date)) monthSet.add(m.date.slice(0, 7));
  });
  const months = Array.from(monthSet).sort().reverse();
  const activeMonth = monthKey && monthSet.has(monthKey) ? monthKey : currentMonth;

  const inMonth = merged
    .filter((m) => m.date.startsWith(activeMonth))
    .sort((a, b) => b.date.localeCompare(a.date));

  const everyday = [];
  const excludedFixed = [];
  const billTokens = (state.bills || []).map((b) => b.provider.split(/[(\s]/)[0].toLowerCase()).filter((w) => w.length >= 3);
  inMonth.forEach((tx) => {
    const mLow = tx.merchant.toLowerCase();
    const tag = String(tx.eventTag || '').trim();
    if (GENERIC_FIXED_RE.test(tx.merchant) || billTokens.some((tok) => mLow.includes(tok))) {
      excludedFixed.push({ ...tx, excludeReason: 'Fixed / Annual' });
    } else if (tag) {
      excludedFixed.push({ ...tx, excludeReason: tag });
    } else if (MAJOR_ONETIME_RE.test(tx.merchant) || MAJOR_ONETIME_RE.test(tx.itemsSummary || '')) {
      excludedFixed.push({ ...tx, excludeReason: 'One-Time' });
    } else {
      everyday.push(tx);
    }
  });

  const spent = everyday.reduce((s, t) => s + t.amount, 0);
  const excludedTotal = excludedFixed.reduce((s, t) => s + t.amount, 0);
  const remaining = monthlyCap - spent;

  // Category breakdown
  const catMap = new Map();
  everyday.forEach((t) => {
    const c = t.category || 'Other';
    catMap.set(c, (catMap.get(c) || 0) + t.amount);
  });
  const topCategories = Array.from(catMap.entries())
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);

  // Card-billed fixed & sinking funds (excluding checking-funded debit & escrowed $0)
  const sinkingItems = state.bills
    .filter((b) => !b.hitsChecking && b.perCycleAmount > 0 && !/debit/i.test(b.account))
    .map((b) => ({
      provider: b.provider,
      cadence: b.cadence,
      perCycle: b.perCycleAmount,
      monthlyEq: monthlyEquivalent(b.perCycleAmount, b.cadence),
      account: b.account
    }));
  const sinkingMonthlyTotal = sinkingItems.reduce((s, x) => s + x.monthlyEq, 0);

  return {
    monthlyIncome,
    monthlyOutflow,
    zeroAprMins,
    monthlyCap,
    weeklyCap: (monthlyCap * 12) / 52,
    months,
    activeMonth,
    everyday,
    excludedFixed,
    spent,
    excludedTotal,
    remaining,
    pctUsed: monthlyCap > 0 ? (spent / monthlyCap) * 100 : 0,
    topCategories,
    sinkingItems,
    sinkingMonthlyTotal
  };
}

export function renderSafeToSpendCard(state) {
  const box = document.getElementById('safe-to-spend-card');
  if (!box) return;

  const sts = computeSafeToSpend(state, state.safeToSpendMonth);
  state.safeToSpendMonth = sts.activeMonth;

  const isOver = sts.remaining < 0;
  const isWarn = !isOver && sts.pctUsed >= 80;
  const barColor = isOver ? 'bg-rose-500' : isWarn ? 'bg-amber-400' : 'bg-emerald-400';
  const heroColor = isOver ? 'text-rose-300' : isWarn ? 'text-amber-300' : 'text-emerald-300';
  const clampedPct = Math.min(100, Math.max(0, sts.pctUsed));

  const monthOptions = sts.months
    .map((m) => `<option value="${escapeHtml(m)}" ${m === sts.activeMonth ? 'selected' : ''}>${escapeHtml(m)}</option>`)
    .join('');

  const catPills = sts.topCategories.length
    ? sts.topCategories
        .slice(0, 5)
        .map(
          (c) => `
          <span class="inline-flex items-center gap-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1">
            <span class="text-slate-300">${escapeHtml(c.name)}</span>
            <span class="font-mono font-semibold text-white">${formatCurrency(c.total)}</span>
          </span>`
        )
        .join('')
    : '<span class="text-xs text-slate-400">No everyday card purchases logged for this month yet — fresh slate!</span>';

  const sinkingHtml = sts.sinkingItems.length
    ? `
      <details class="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
        <summary class="cursor-pointer flex items-center justify-between text-xs font-medium text-slate-300 select-none">
          <span class="inline-flex items-center gap-1.5">
            <i data-lucide="piggy-bank" class="w-3.5 h-3.5 text-sky-400"></i>
            <span>Card-Billed Fixed &amp; Sinking Funds (auto-excluded from cap)</span>
          </span>
          <span class="font-mono text-sky-300">${formatCurrency(sts.sinkingMonthlyTotal)}/mo set aside</span>
        </summary>
        <div class="mt-2.5 pt-2.5 border-t border-slate-800/80 space-y-1.5 text-xs">
          ${sts.sinkingItems
            .map(
              (s) => `
            <div class="flex items-center justify-between gap-2 text-slate-300">
              <span class="truncate">${escapeHtml(s.provider)} <span class="text-slate-500">(${escapeHtml(s.cadence)} ${formatCurrency(s.perCycle)})</span></span>
              <span class="font-mono text-white shrink-0">${formatCurrency(s.monthlyEq)}/mo</span>
            </div>`
            )
            .join('')}
        </div>
      </details>`
    : '';

  const activeCat = state.stsCategoryFilter || 'all';
  const showTxns = state.stsShowTxns !== false;
  const filteredEveryday = activeCat === 'all'
    ? sts.everyday
    : sts.everyday.filter((t) => (t.category || 'Other') === activeCat);
  const filteredTotal = filteredEveryday.reduce((s, t) => s + t.amount, 0);

  const filterPillsHtml = sts.topCategories.length > 1
    ? `
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" data-sts-cat="all" class="px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
          activeCat === 'all'
            ? 'bg-indigo-600 border-indigo-500 text-white'
            : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'
        }">All (${sts.everyday.length})</button>
        ${sts.topCategories
          .map((c) => {
            const cnt = sts.everyday.filter((t) => (t.category || 'Other') === c.name).length;
            const isSel = activeCat === c.name;
            return `<button type="button" data-sts-cat="${escapeHtml(c.name)}" class="px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
              isSel
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'
            }">${escapeHtml(c.name)} (${cnt})</button>`;
          })
          .join('')}
      </div>`
    : '';

  const excludedHtml = sts.excludedFixed.length
    ? `
      <details class="mt-2 pt-2 border-t border-slate-800/70 text-xs">
        <summary class="cursor-pointer text-[11px] text-slate-400 hover:text-slate-200 select-none flex items-center justify-between">
          <span>Auto-excluded fixed, trip &amp; one-time charges (${sts.excludedFixed.length})</span>
          <span class="font-mono">${formatCurrency(sts.excludedTotal)} excluded</span>
        </summary>
        <div class="mt-1.5 space-y-1">
          ${sts.excludedFixed
            .map(
              (t) => `
            <div class="flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span class="truncate"><span class="font-mono text-slate-500 mr-1.5">${escapeHtml(t.date)}</span>${escapeHtml(t.merchant)}${t.excludeReason ? ` <span class="ml-1 px-1.5 py-0.5 rounded bg-slate-800/90 text-[10px] text-slate-300">${escapeHtml(t.excludeReason)}</span>` : ''}</span>
              <span class="font-mono shrink-0">${formatCurrency(t.amount)}</span>
            </div>`
            )
            .join('')}
        </div>
      </details>`
    : '';

  const recentListHtml = `
    <div class="bg-slate-950/65 border border-slate-800/80 rounded-xl p-3.5 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <i data-lucide="receipt" class="w-3.5 h-3.5 text-emerald-400"></i>
          <span class="text-xs font-semibold text-white">Transactions Eating Into Safe-to-Spend (${escapeHtml(sts.activeMonth)})</span>
          <span class="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">${filteredEveryday.length} · ${formatCurrency(filteredTotal)}</span>
        </div>
        ${
          sts.everyday.length
            ? `<button id="btn-toggle-sts-txns" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition">
                 ${showTxns ? 'Hide list' : 'Show list'}
               </button>`
            : ''
        }
      </div>
      ${
        sts.everyday.length && showTxns
          ? `
            ${filterPillsHtml}
            <div class="divide-y divide-slate-800/60 max-h-72 overflow-y-auto text-xs border-t border-slate-800/70 pt-1">
              ${filteredEveryday
                .map((t) => {
                  const capShare = sts.monthlyCap > 0 ? ((t.amount / sts.monthlyCap) * 100).toFixed(1) : '0.0';
                  const hasLink = /^https?:\/\//i.test(t.sourceLink || '');
                  return `
                    <div class="py-2 flex items-start justify-between gap-3 hover:bg-slate-900/50 rounded-lg px-1.5 transition">
                      <div class="min-w-0 space-y-0.5">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="font-mono text-[11px] text-slate-500">${escapeHtml(t.date)}</span>
                          <span class="text-white font-medium">${escapeHtml(t.merchant)}</span>
                          <span class="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700/80">${escapeHtml(t.category)}</span>
                          ${
                            hasLink
                              ? `<a href="${escapeHtml(t.sourceLink)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-0.5 text-[10px] text-indigo-400 hover:text-indigo-300 hover:underline"><span>${escapeHtml(t.source || 'Source')}</span><i data-lucide="external-link" class="w-2.5 h-2.5"></i></a>`
                              : ''
                          }
                        </div>
                        <p class="text-[11px] text-slate-400 truncate" title="${escapeHtml(t.itemsSummary || t.card)}">
                          ${escapeHtml(t.card)}${t.itemsSummary ? ' · ' + escapeHtml(t.itemsSummary) : ''}
                        </p>
                      </div>
                      <div class="text-right shrink-0">
                        <div class="font-mono font-semibold text-white">${formatCurrency(t.amount)}</div>
                        <div class="text-[10px] font-mono text-slate-400">${capShare}% of cap</div>
                      </div>
                    </div>`;
                })
                .join('')}
            </div>`
          : !sts.everyday.length
            ? '<p class="text-xs text-slate-400">No everyday card purchases logged for this month yet.</p>'
            : ''
      }
      ${excludedHtml}
    </div>`;

  const cardOptions = state.cards
    .filter((c) => !c.isZeroApr)
    .map((c) => `<option value="${escapeHtml(c.name)} (...${escapeHtml(c.last4)})">${escapeHtml(c.name)} (...${escapeHtml(c.last4)})</option>`)
    .join('');

  box.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div class="flex items-center gap-2">
          <i data-lucide="gauge" class="w-4 h-4 text-emerald-400"></i>
          <h2 class="text-sm font-semibold text-white">Monthly Safe-to-Spend Meter (All Everyday Cards)</h2>
        </div>
        <p class="text-xs text-slate-400 mt-0.5">
          ${formatCurrency(sts.monthlyIncome)} income − ${formatCurrency(sts.monthlyOutflow)} fixed bills − ${formatCurrency(sts.zeroAprMins)} 0% APR mins = <span class="text-white font-mono font-semibold">${formatCurrency(sts.monthlyCap)}/mo</span> (~${formatCurrency(sts.weeklyCap)}/wk)
        </p>
      </div>
      <div class="flex items-center gap-2">
        <select id="sts-month-select" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-indigo-500">
          ${monthOptions}
        </select>
        <button id="btn-toggle-quick-spend" type="button" class="inline-flex items-center gap-1 text-xs font-medium text-indigo-300 hover:text-white bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 px-2.5 py-1.5 rounded-lg transition">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Log Swipe</span>
        </button>
      </div>
    </div>

    <!-- Inline Quick-Log Swipe Form -->
    <form id="quick-spend-form" class="${state.showQuickSpendForm ? '' : 'hidden'} bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3">
      <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <div>
          <label for="qs-date" class="block text-[11px] text-slate-400 mb-1">Date</label>
          <input id="qs-date" type="date" value="${new Date().toISOString().slice(0, 10)}" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500" required />
        </div>
        <div>
          <label for="qs-merchant" class="block text-[11px] text-slate-400 mb-1">Merchant</label>
          <input id="qs-merchant" type="text" placeholder="e.g. Grocery store, Restaurant" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500" required />
        </div>
        <div>
          <label for="qs-amount" class="block text-[11px] text-slate-400 mb-1">Amount ($)</label>
          <input id="qs-amount" type="number" step="0.01" min="0.01" placeholder="0.00" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500" required />
        </div>
        <div>
          <label for="qs-category" class="block text-[11px] text-slate-400 mb-1">Category</label>
          <select id="qs-category" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500">
            <option value="Groceries">Groceries</option>
            <option value="Dining & Fast Food">Dining &amp; Fast Food</option>
            <option value="Gas">Gas</option>
            <option value="Online Retail">Online Retail</option>
            <option value="Whole Foods & Amazon">Whole Foods &amp; Amazon</option>
            <option value="Wholesale Clubs">Wholesale Clubs</option>
            <option value="Everything Else">Everything Else</option>
          </select>
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <select id="qs-card" class="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500">
          ${cardOptions || '<option value="Credit Card">Credit Card</option>'}
        </select>
        <div class="flex items-center gap-2">
          <button id="btn-cancel-quick-spend" type="button" class="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition">Cancel</button>
          <button id="btn-save-quick-spend" type="submit" class="px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition">Add to Tally</button>
        </div>
      </div>
    </form>

    <!-- Main Meter -->
    <div class="space-y-2">
      <div class="flex items-baseline justify-between gap-2">
        <div>
          <span class="text-2xl font-mono font-bold ${heroColor}">
            ${isOver ? 'Over by ' + formatCurrency(Math.abs(sts.remaining)) : formatCurrency(sts.remaining) + ' left'}
          </span>
          <span class="text-xs text-slate-400 ml-2">in ${escapeHtml(sts.activeMonth)}</span>
        </div>
        <div class="text-xs font-mono text-slate-300">
          ${formatCurrency(sts.spent)} / ${formatCurrency(sts.monthlyCap)} (${sts.pctUsed.toFixed(0)}%)
        </div>
      </div>
      <div class="h-3 w-full rounded-full bg-slate-800 overflow-hidden">
        <div class="${barColor} h-full rounded-full transition-all duration-300" style="width:${clampedPct.toFixed(1)}%"></div>
      </div>
      ${sts.excludedTotal > 0 ? `<p class="text-[11px] text-slate-400">Auto-excluded <span class="font-mono text-slate-300">${formatCurrency(sts.excludedTotal)}</span> in fixed/sinking-fund charges (${sts.excludedFixed.map((x) => escapeHtml(x.merchant)).join(', ')}) so they don't eat your everyday cap.</p>` : ''}
    </div>

    <div class="flex flex-wrap items-center gap-2">${catPills}</div>
    ${recentListHtml}
    ${sinkingHtml}
  `;
}

export function renderVaultTab(state) {
  const lockedBox = document.getElementById('vault-locked-view');
  const unlockedBox = document.getElementById('vault-unlocked-view');
  const grid = document.getElementById('vault-cards-grid');
  const statusBadge = document.getElementById('vault-status-badge');
  const lockBtn = document.getElementById('btn-lock-vault');
  const addBtn = document.getElementById('btn-add-vault-card');
  const cardSuggest = document.getElementById('vault-card-suggestions');
  if (!lockedBox || !unlockedBox) return;

  if (cardSuggest) {
    cardSuggest.innerHTML = (state.cards || [])
      .map((c) => `<option value="${escapeHtml(c.name)}"></option>`)
      .join('');
  }

  const isUnlocked = Boolean(state.vaultPassphrase);
  lockedBox.classList.toggle('hidden', isUnlocked);
  unlockedBox.classList.toggle('hidden', !isUnlocked);
  if (lockBtn) lockBtn.classList.toggle('hidden', !isUnlocked);
  if (addBtn) addBtn.classList.toggle('hidden', !isUnlocked);

  if (statusBadge) {
    statusBadge.className = isUnlocked
      ? 'inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
      : 'inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700';
    statusBadge.textContent = isUnlocked
      ? `Unlocked · ${(state.decryptedVault || []).length} ${(state.decryptedVault || []).length === 1 ? 'card' : 'cards'}`
      : `Locked · ${(state.cardVault || []).length} ${(state.cardVault || []).length === 1 ? 'card' : 'cards'} stored`;
  }

  const unlockSubtitle = document.getElementById('vault-unlock-subtitle');
  if (unlockSubtitle) {
    unlockSubtitle.textContent = (state.cardVault || []).length
      ? `Enter your Vault Passphrase to decrypt your ${state.cardVault.length} saved ${state.cardVault.length === 1 ? 'card' : 'cards'} locally in this browser.`
      : 'Create a Vault Passphrase (min 6 characters) to start encrypting and saving card checkout details to your private Sheet.';
  }

  if (!isUnlocked || !grid) return;

  const cards = state.decryptedVault || [];
  if (!cards.length) {
    grid.innerHTML = `
      <div class="md:col-span-2 bg-slate-950/60 border border-slate-800 rounded-xl p-6 text-center space-y-2">
        <p class="text-sm text-slate-200 font-medium">Your encrypted Card Vault is empty.</p>
        <p class="text-xs text-slate-400">Click <span class="text-indigo-300 font-medium">+ Add Card</span> above to store a card's number, expiration, CVC, and exact cardholder name (e.g., J. Doe). Everything is encrypted with AES-256-GCM before leaving your browser.</p>
      </div>`;
    return;
  }

  grid.innerHTML = cards
    .map((entry, idx) => {
      const revealed = state.revealedVaultRows.has(entry.row);
      const displayNum = revealed
        ? formatCardNumber(entry.cardNumber)
        : maskCardNumber(entry.cardNumber, entry.last4);
      const displayCvc = revealed ? escapeHtml(entry.cvc || '—') : '•••';
      const expStr = entry.expiration || '—';

      return `
        <article class="bg-slate-950/85 border border-slate-800 hover:border-slate-700 rounded-xl p-4 space-y-3 transition">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm font-semibold text-white truncate">${escapeHtml(entry.cardName)}</h3>
                ${entry.network ? `<span class="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-semibold">${escapeHtml(entry.network)}</span>` : ''}
              </div>
              <p class="text-[11px] text-slate-500 mt-0.5">Updated ${escapeHtml(entry.updatedAt || '—')}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-vault-reveal="${entry.row}" class="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition">
                <i data-lucide="${revealed ? 'eye-off' : 'eye'}" class="w-3 h-3"></i>
                <span>${revealed ? 'Hide' : 'Show'}</span>
              </button>
              <button type="button" data-vault-edit="${idx}" class="text-[11px] font-medium px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 transition">Edit</button>
            </div>
          </div>

          <div class="space-y-2 text-xs">
            <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800/80 rounded-lg px-3 py-2">
              <div class="min-w-0">
                <div class="text-[10px] uppercase tracking-wider text-slate-500">Card Number</div>
                <div class="font-mono text-sm text-white tracking-wide mt-0.5">${escapeHtml(displayNum)}</div>
              </div>
              <button type="button" data-vault-copy="${idx}" data-vault-field="cardNumber" class="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-md bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition">
                <i data-lucide="copy" class="w-3 h-3"></i>
                <span>Copy</span>
              </button>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800/80 rounded-lg px-3 py-2">
                <div>
                  <div class="text-[10px] uppercase tracking-wider text-slate-500">Expiration</div>
                  <div class="font-mono text-xs text-white mt-0.5">${escapeHtml(expStr)}</div>
                </div>
                <button type="button" data-vault-copy="${idx}" data-vault-field="expiration" class="shrink-0 p-1.5 rounded-md bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition" title="Copy Expiration">
                  <i data-lucide="copy" class="w-3 h-3"></i>
                </button>
              </div>
              <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800/80 rounded-lg px-3 py-2">
                <div>
                  <div class="text-[10px] uppercase tracking-wider text-slate-500">CVC / CID</div>
                  <div class="font-mono text-xs text-white mt-0.5">${displayCvc}</div>
                </div>
                <button type="button" data-vault-copy="${idx}" data-vault-field="cvc" class="shrink-0 p-1.5 rounded-md bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition" title="Copy CVC">
                  <i data-lucide="copy" class="w-3 h-3"></i>
                </button>
              </div>
            </div>

            <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800/80 rounded-lg px-3 py-2">
              <div class="min-w-0">
                <div class="text-[10px] uppercase tracking-wider text-slate-500">Exact Name on Card</div>
                <div class="font-medium text-white truncate mt-0.5">${escapeHtml(entry.nameOnCard || '—')}</div>
              </div>
              <button type="button" data-vault-copy="${idx}" data-vault-field="nameOnCard" class="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-md bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition">
                <i data-lucide="copy" class="w-3 h-3"></i>
                <span>Copy</span>
              </button>
            </div>

            ${
              entry.billingZip || entry.notes
                ? `<div class="text-[11px] text-slate-400 pt-1 flex flex-wrap items-center justify-between gap-2">
                     ${entry.billingZip ? `<span>ZIP: <span class="font-mono text-slate-200">${escapeHtml(entry.billingZip)}</span></span>` : ''}
                     ${entry.notes ? `<span class="truncate">${escapeHtml(entry.notes)}</span>` : ''}
                   </div>`
                : ''
            }
          </div>
        </article>`;
    })
    .join('');
}

// =============================================================================
// HISTORICAL CASH FLOW EXPLORER (YEAR -> MONTH SMOOTH ACCORDIONS)
// =============================================================================

const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function groupCheckingHistory(checkingLedger, rateHistory = [], query = '') {
  const q = String(query || '').trim().toLowerCase();
  const hasLedger = Array.isArray(checkingLedger) && checkingLedger.length > 0;

  let rows = [];
  if (hasLedger) {
    rows = checkingLedger.map((tx) => ({
      date: tx.date,
      type: tx.type || 'ACH',
      description: tx.description,
      inflow: tx.deposit > 0 ? tx.deposit : 0,
      outflow: tx.withdrawal > 0 ? tx.withdrawal : 0,
      runningBalance: tx.runningBalance
    }));
  } else if (Array.isArray(rateHistory) && rateHistory.length) {
    rows = rateHistory
      .filter((h) => /^\d{4}-\d{2}-\d{2}$/.test(h.effectiveDate))
      .map((h) => {
        const isInc = /income/i.test(h.itemType);
        return {
          date: h.effectiveDate,
          type: h.eventType || h.itemType,
          description: h.itemName + (h.notes ? ' — ' + h.notes : ''),
          inflow: isInc ? h.amount : 0,
          outflow: isInc ? 0 : h.amount,
          runningBalance: null
        };
      });
  }

  if (q) {
    rows = rows.filter(
      (r) =>
        r.description.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        r.date.includes(q)
    );
  }

  const yearMap = new Map();
  rows.forEach((r) => {
    const year = r.date.slice(0, 4);
    const monthKey = r.date.slice(0, 7);
    if (!yearMap.has(year)) {
      yearMap.set(year, { year, totalInflow: 0, totalOutflow: 0, count: 0, monthsMap: new Map() });
    }
    const yObj = yearMap.get(year);
    yObj.totalInflow += r.inflow;
    yObj.totalOutflow += r.outflow;
    yObj.count += 1;

    if (!yObj.monthsMap.has(monthKey)) {
      const mIdx = parseInt(monthKey.slice(5, 7), 10) - 1;
      yObj.monthsMap.set(monthKey, {
        monthKey,
        label: `${FULL_MONTH_NAMES[mIdx] || monthKey} ${year}`,
        totalInflow: 0,
        totalOutflow: 0,
        endingBalance: r.runningBalance,
        items: []
      });
    }
    const mObj = yObj.monthsMap.get(monthKey);
    mObj.totalInflow += r.inflow;
    mObj.totalOutflow += r.outflow;
    mObj.items.push(r);
  });

  const years = Array.from(yearMap.values())
    .sort((a, b) => b.year.localeCompare(a.year))
    .map((y) => {
      const months = Array.from(y.monthsMap.values())
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
        .map((m) => {
          m.items.sort((a, b) => b.date.localeCompare(a.date));
          // Ending balance = runningBalance of the latest (first) entry in that month
          if (m.items.length && m.items[0].runningBalance !== null) {
            m.endingBalance = m.items[0].runningBalance;
          }
          m.net = m.totalInflow - m.totalOutflow;
          return m;
        });
      return {
        year: y.year,
        totalInflow: y.totalInflow,
        totalOutflow: y.totalOutflow,
        net: y.totalInflow - y.totalOutflow,
        count: y.count,
        months
      };
    });

  return { hasLedger, years };
}

export function renderCheckingHistoryPanel(state) {
  const panel = document.getElementById('checking-history-panel');
  const toggle = document.getElementById('toggle-show-history');
  if (toggle) toggle.checked = Boolean(state.showCashFlowHistory);
  if (!panel) return;

  if (!state.showCashFlowHistory) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    return;
  }

  panel.classList.remove('hidden');
  const grouped = groupCheckingHistory(state.checkingLedger, state.rateHistory, state.historyLedgerQuery);

  if (!grouped.years.length) {
    panel.innerHTML = `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-5 text-center space-y-2 fade-in">
        <p class="text-sm font-medium text-white">No historical checking transactions matched</p>
        <p class="text-xs text-slate-400">${state.historyLedgerQuery ? 'Try clearing your search filter.' : 'Add rows to the Checking_Ledger tab to explore past months.'}</p>
      </div>`;
    return;
  }

  if (!state.historyLedgerYear || !grouped.years.some((y) => y.year === state.historyLedgerYear)) {
    state.historyLedgerYear = grouped.years[0].year;
  }

  const activeYear = grouped.years.find((y) => y.year === state.historyLedgerYear) || grouped.years[0];

  // Auto-expand the most recent past month (or latest month) on first open
  if (state.expandedHistoryMonths.size === 0 && activeYear.months.length > 0 && !state.historyLedgerQuery) {
    const todayYm = localTodayIso().slice(0, 7);
    const preferred = activeYear.months.find((m) => m.monthKey < todayYm) || activeYear.months[0];
    state.expandedHistoryMonths.add(preferred.monthKey);
  }

  const allOpen =
    activeYear.months.length > 0 &&
    activeYear.months.every((m) => state.expandedHistoryMonths.has(m.monthKey));

  const yearPillsHtml = grouped.years
    .map((y) => {
      const isSel = y.year === activeYear.year;
      return `
        <button type="button" data-history-year="${escapeHtml(y.year)}" class="px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
          isSel
            ? 'bg-indigo-600 border-indigo-500 text-white'
            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
        }">
          <span>${escapeHtml(y.year)}</span>
          <span class="ml-1 text-[10px] ${isSel ? 'text-indigo-200' : 'text-slate-500'}">(${y.months.length}m)</span>
        </button>`;
    })
    .join('');

  const netColor = activeYear.net >= 0 ? 'text-emerald-300' : 'text-rose-300';

  const monthsHtml = activeYear.months
    .map((m) => {
      const isOpen = Boolean(state.historyLedgerQuery) || state.expandedHistoryMonths.has(m.monthKey);
      const mNetColor = m.net >= 0 ? 'text-emerald-300' : 'text-rose-300';
      return `
        <div class="bg-slate-950/60 border border-slate-800/90 rounded-xl overflow-hidden transition hover:border-slate-700/80">
          <button type="button" data-toggle-history-month="${escapeHtml(m.monthKey)}" class="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left focus:outline-none">
            <div class="flex items-center gap-2.5 min-w-0">
              <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-indigo-300' : ''}"></i>
              <span class="text-sm font-semibold text-white">${escapeHtml(m.label)}</span>
              <span class="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">${m.items.length} txns</span>
            </div>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono">
              <span class="text-emerald-300">+${formatCurrency(m.totalInflow)}</span>
              <span class="text-slate-300">-${formatCurrency(m.totalOutflow)}</span>
              <span class="${mNetColor} font-semibold">Net ${formatCurrency(m.net, true)}</span>
              ${m.endingBalance !== null ? `<span class="text-slate-400 hidden md:inline">End ${formatCurrency(m.endingBalance)}</span>` : ''}
            </div>
          </button>
          <div class="accordion-body ${isOpen ? 'open' : ''}">
            <div class="accordion-inner">
              <div class="border-t border-slate-800/80 overflow-x-auto">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-500 bg-slate-900/60">
                      <th class="py-2 px-4">Date</th>
                      <th class="py-2 px-4">Description</th>
                      <th class="py-2 px-4 hidden sm:table-cell">Type</th>
                      <th class="py-2 px-4 text-right">Amount</th>
                      ${grouped.hasLedger ? '<th class="py-2 px-4 text-right">Balance</th>' : ''}
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-800/50">
                    ${m.items
                      .map((tx) => {
                        const isIn = tx.inflow > 0;
                        const amt = isIn ? tx.inflow : -tx.outflow;
                        return `
                          <tr class="hover:bg-slate-800/35 transition">
                            <td class="py-2 px-4 font-mono text-slate-400 whitespace-nowrap">${escapeHtml(tx.date)}</td>
                            <td class="py-2 px-4 text-slate-200 font-medium">${escapeHtml(tx.description)}</td>
                            <td class="py-2 px-4 hidden sm:table-cell">
                              <span class="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400 border border-slate-700/70">${escapeHtml(tx.type)}</span>
                            </td>
                            <td class="py-2 px-4 text-right font-mono whitespace-nowrap ${isIn ? 'text-emerald-300 font-semibold' : 'text-slate-200'}">${formatCurrency(amt, true)}</td>
                            ${grouped.hasLedger ? `<td class="py-2 px-4 text-right font-mono text-slate-400 whitespace-nowrap">${formatCurrency(tx.runningBalance)}</td>` : ''}
                          </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>`;
    })
    .join('');

  panel.innerHTML = `
    <div class="bg-slate-900 border border-indigo-500/30 rounded-xl p-4 sm:p-5 space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <i data-lucide="calendar-clock" class="w-4 h-4 text-indigo-400"></i>
            <h3 class="text-sm font-semibold text-white">Historical Cash Flow Explorer</h3>
            <span class="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">${grouped.hasLedger ? 'Posted Ledger' : 'Rate History'}</span>
          </div>
          <p class="text-xs text-slate-400 mt-0.5">Pick a year, then expand any month to inspect posted deposits, withdrawals, and ending balances.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1.5">${yearPillsHtml}</div>
          <button id="btn-history-expand-all" type="button" class="text-xs font-medium text-slate-300 hover:text-white bg-slate-950 hover:bg-slate-800 border border-slate-800 px-2.5 py-1.5 rounded-lg transition">
            ${allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 bg-slate-950/70 border border-slate-800/80 rounded-xl px-3.5 py-2.5">
        <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono">
          <span class="text-slate-400 font-sans font-medium">${escapeHtml(activeYear.year)} Total (${activeYear.count} txns):</span>
          <span class="text-emerald-300">In +${formatCurrency(activeYear.totalInflow)}</span>
          <span class="text-slate-300">Out -${formatCurrency(activeYear.totalOutflow)}</span>
          <span class="${netColor} font-semibold">Net ${formatCurrency(activeYear.net, true)}</span>
        </div>
        <div class="relative w-full sm:w-56">
          <input id="input-history-search" type="search" value="${escapeHtml(state.historyLedgerQuery || '')}" placeholder="Filter payee or date..." class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500" />
        </div>
      </div>

      <div class="space-y-2">${monthsHtml}</div>
    </div>`;
}

// =============================================================================
// ROLLED-UP SYNC DIGEST BANNER (UNREAD SYNCS UP TO 7 DAYS)
// =============================================================================

export function parseLocalTimestampMs(ts) {
  const s = String(ts || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2}))?/);
  if (!m) return NaN;
  const [, y, mo, d, hh = '0', mm = '0'] = m;
  return new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), 0, 0).getTime();
}

export function buildSyncDigest(syncLog, nowMs = Date.now(), maxAgeDays = 7) {
  const all = (Array.isArray(syncLog) ? syncLog : [])
    .map((entry) => ({ ...entry, ms: parseLocalTimestampMs(entry.timestamp) }))
    .filter((entry) => Number.isFinite(entry.ms))
    .sort((a, b) => b.ms - a.ms);

  const cutoffMs = nowMs - maxAgeDays * 86400000;
  const allUnread = all.filter((e) => !/^read$/i.test(e.status));
  const unreadInWindow = allUnread.filter((e) => e.ms >= cutoffMs);

  const rawHighlights = [];
  const seenText = new Set();
  unreadInWindow.forEach((e) => {
    const parts = String(e.highlights || '')
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);
    parts.forEach((txt) => {
      if (/^no new changes?$/i.test(txt)) return;
      const key = txt.toLowerCase();
      if (!seenText.has(key)) {
        seenText.add(key);
        rawHighlights.push({
          period: e.periodLabel || e.timestamp.slice(5, 16),
          text: txt
        });
      }
    });
  });

  const latest = unreadInWindow[0] || all[0] || null;
  const oldestUnread = unreadInWindow.length ? unreadInWindow[unreadInWindow.length - 1] : null;
  let rangeLabel = '';
  if (unreadInWindow.length === 1) {
    rangeLabel = latest.periodLabel || latest.timestamp;
  } else if (unreadInWindow.length > 1) {
    const startLbl = (oldestUnread.periodLabel || oldestUnread.timestamp.slice(5, 10)).split('·')[0].trim();
    const endLbl = (latest.periodLabel || latest.timestamp.slice(5, 10)).split('·')[0].trim();
    rangeLabel = startLbl === endLbl ? `${endLbl} (${unreadInWindow.length} syncs)` : `${startLbl} – ${endLbl} (${unreadInWindow.length} syncs)`;
  }

  return {
    all,
    unreadInWindow,
    allUnreadRows: allUnread.map((e) => e.row),
    highlights: rawHighlights,
    latest,
    rangeLabel,
    recentHistory: all.slice(0, 10)
  };
}

export function renderSyncDigestBanner(state) {
  const box = document.getElementById('sync-digest-banner');
  const modalBody = document.getElementById('sync-digest-modal-body');
  const modalBadge = document.getElementById('sync-modal-range-badge');
  const modalMarkBtn = document.getElementById('btn-modal-mark-sync-read');

  const digest = buildSyncDigest(state.syncLog);

  // 1. Main screen: sleek 1-line pill ONLY when unread syncs exist (zero clutter when caught up!)
  if (box) {
    if (!digest.unreadInWindow.length) {
      box.classList.add('hidden');
      box.innerHTML = '';
    } else {
      const count = digest.highlights.length || digest.unreadInWindow.length;
      const label = digest.highlights.length
        ? `${count} new update${count === 1 ? '' : 's'}`
        : `${digest.unreadInWindow.length} sync check${digest.unreadInWindow.length === 1 ? '' : 's'} (all quiet)`;
      box.className = 'bg-slate-900 border border-sky-500/35 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 fade-in';
      box.classList.remove('hidden');
      box.innerHTML = `
        <button id="btn-open-sync-digest-pill" type="button" class="flex items-center gap-2.5 min-w-0 text-left flex-1 group">
          <span class="relative inline-flex items-center justify-center w-7 h-7 rounded-lg bg-sky-500/15 text-sky-300 shrink-0">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span class="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-sky-400"></span>
          </span>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-xs font-semibold text-white group-hover:text-sky-200 transition truncate">${escapeHtml(label)}</span>
              <span class="hidden sm:inline text-[11px] text-slate-400 truncate">· ${escapeHtml(digest.rangeLabel)}</span>
            </div>
            ${digest.highlights[0] ? `<p class="text-[11px] text-slate-400 truncate">${escapeHtml(digest.highlights[0].text)}</p>` : ''}
          </div>
        </button>
        <div class="flex items-center gap-1.5 shrink-0">
          <button id="btn-open-sync-digest" type="button" class="text-xs font-medium text-sky-300 hover:text-white bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 px-2.5 py-1 rounded-lg transition">View</button>
          <button id="btn-mark-sync-read" type="button" class="p-1.5 rounded-lg bg-slate-800 hover:bg-sky-600 text-slate-300 hover:text-white transition" title="Mark all as read">
            <i data-lucide="check-check" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      `;
    }
  }

  // 2. Sync Digest Modal body (full grouped details + recent history)
  if (modalBadge) {
    modalBadge.textContent = digest.unreadInWindow.length
      ? digest.rangeLabel
      : digest.latest
        ? `Caught up · ${digest.latest.periodLabel || digest.latest.timestamp}`
        : 'No syncs yet';
  }
  if (modalMarkBtn) {
    modalMarkBtn.classList.toggle('hidden', !digest.unreadInWindow.length);
  }
  if (!modalBody) return;

  if (!digest.all.length) {
    modalBody.innerHTML = '<p class="text-xs text-slate-400 py-4 text-center">No automated sync logs found yet.</p>';
    return;
  }

  const snapshotHtml =
    digest.latest?.cashFlowNote || digest.latest?.safeToSpendNote
      ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          ${
            digest.latest.cashFlowNote
              ? `<div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                   <p class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">Latest Cash Flow Note</p>
                   <p class="text-slate-200 leading-relaxed">${escapeHtml(digest.latest.cashFlowNote)}</p>
                 </div>`
              : ''
          }
          ${
            digest.latest.safeToSpendNote
              ? `<div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                   <p class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">Safe-to-Spend Note</p>
                   <p class="text-emerald-300 leading-relaxed">${escapeHtml(digest.latest.safeToSpendNote)}</p>
                 </div>`
              : ''
          }
        </div>`
      : '';

  const unreadSectionHtml = digest.unreadInWindow.length
    ? `
      <div class="space-y-2">
        <p class="text-[11px] uppercase tracking-wider font-semibold text-sky-300">Unread Highlights (${digest.highlights.length})</p>
        ${
          digest.highlights.length
            ? `<ul class="space-y-2 text-xs text-slate-200">
                ${digest.highlights
                  .map(
                    (h) => `
                  <li class="flex items-start gap-2 bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5">
                    <span class="shrink-0 mt-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700/80">${escapeHtml(h.period)}</span>
                    <span class="leading-relaxed">${escapeHtml(h.text)}</span>
                  </li>`
                  )
                  .join('')}
              </ul>`
            : `<p class="text-xs text-slate-300">All quiet across ${digest.unreadInWindow.length} recent syncs.</p>`
        }
      </div>`
    : `<div class="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/30 border border-emerald-800/50 rounded-xl p-3">
         <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0"></i>
         <span>You're all caught up on automated syncs.</span>
       </div>`;

  const historyHtml = `
    <div class="space-y-2 pt-2 border-t border-slate-800">
      <div class="flex items-center justify-between">
        <p class="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Recent Sync Log (${digest.recentHistory.length})</p>
        <button id="btn-toggle-sync-history" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition">
          ${state.showSyncHistory ? 'Hide log' : 'Show log'}
        </button>
      </div>
      ${
        state.showSyncHistory
          ? `<div class="divide-y divide-slate-800/70 max-h-60 overflow-y-auto text-xs">
              ${digest.recentHistory
                .map((e) => {
                  const isRead = /^read$/i.test(e.status);
                  return `
                    <div class="py-2 space-y-0.5">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                          <span class="font-mono text-[11px] text-slate-400">${escapeHtml(e.periodLabel || e.timestamp)}</span>
                          <span class="font-medium text-white">${escapeHtml(e.headline || 'Sync check')}</span>
                        </div>
                        <span class="text-[10px] px-1.5 py-0.5 rounded ${isRead ? 'bg-slate-800 text-slate-400' : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'}">${isRead ? 'Read' : 'Unread'}</span>
                      </div>
                      ${e.highlights ? `<p class="text-[11px] text-slate-400">${escapeHtml(e.highlights.replace(/\s*\|\s*/g, ' · '))}</p>` : ''}
                    </div>`;
                })
                .join('')}
            </div>`
          : ''
      }
    </div>`;

  modalBody.innerHTML = `${snapshotHtml}${unreadSectionHtml}${historyHtml}`;
}
