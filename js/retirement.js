// Retirement Portfolio module — LA County Empower 457(b) + Charles Schwab PCRA
// 80/20 Core & Satellite strategy with Empower floor protection and Buy-Lagging-First sweep calculator.

const LIVE_ETF_TICKERS = new Set(['VTI', 'VXUS', 'QQQM', 'XAR', 'QTUM']);

const SAFE_SWEEP_BUFFER = 3000;
const MIN_SWEEP_THRESHOLD = 1000;

const BUCKET_META = [
  { key: 'U.S. Core', tier: 'Core', buyTicker: 'VTI', defaultTarget: 0.55, bandPct: 0.05, color: 'bg-indigo-500', text: 'text-indigo-300', badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  { key: 'International Core', tier: 'Core', buyTicker: 'VXUS', defaultTarget: 0.25, bandPct: 0.05, color: 'bg-sky-500', text: 'text-sky-300', badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  { key: 'AI / Nasdaq-100', tier: 'Satellite', buyTicker: 'QQQM', defaultTarget: 0.10, bandPct: 0.03, color: 'bg-emerald-500', text: 'text-emerald-300', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  { key: 'Space / Defense', tier: 'Satellite', buyTicker: 'XAR', defaultTarget: 0.05, bandPct: 0.025, color: 'bg-amber-500', text: 'text-amber-300', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { key: 'Quantum / Chips', tier: 'Satellite', buyTicker: 'QTUM', defaultTarget: 0.05, bandPct: 0.025, color: 'bg-fuchsia-500', text: 'text-fuchsia-300', badge: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30' }
];

function parseManualUpdatedLabel(notes) {
  const s = String(notes || '');
  const isoMatch = s.match(/updated\s*:?\s*(\d{4}-\d{2}-\d{2})/i);
  if (isoMatch) {
    const [, y, m, d] = isoMatch[1].match(/^(\d{4})-(\d{2})-(\d{2})$/) || [];
    if (m && d) {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `Updated ${months[parseInt(m, 10) - 1]} ${parseInt(d, 10)}`;
    }
  }
  const textMatch = s.match(/updated\s*:?\s*([A-Za-z]{3,9}\s+\d{1,2}(?:,?\s*\d{4})?)/i);
  if (textMatch) return `Updated ${textMatch[1].trim()}`;
  return 'Manual balance';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtUsd(num, showSign = false) {
  const n = Number(num) || 0;
  const abs = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (n < 0) return `-$${abs}`;
  return (showSign && n > 0 ? '+$' : '$') + abs;
}

function fmtPct(dec, showSign = false) {
  const pct = (Number(dec) || 0) * 100;
  const abs = Math.abs(pct).toFixed(1) + '%';
  if (pct < -0.05) return `-${abs}`;
  return (showSign && pct > 0.05 ? '+' : '') + abs;
}

function fmtShares(num) {
  const n = Number(num) || 0;
  if (n === 0) return '0';
  if (Math.abs(n - Math.round(n)) < 0.0001) return Math.round(n).toLocaleString('en-US');
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export function isLiveEtfHolding(h) {
  if (!h) return false;
  return LIVE_ETF_TICKERS.has(String(h.ticker || '').toUpperCase());
}

function daysUntilJan15() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let target = new Date(now.getFullYear(), 0, 15);
  if (target < today) {
    target = new Date(now.getFullYear() + 1, 0, 15);
  }
  const diffDays = Math.round((target - today) / 86400000);
  return { diffDays, targetYear: target.getFullYear() };
}

export function computeRetirementModel(holdings) {
  const rows = (holdings || []).map((h) => {
    const computed = (Number(h.shares) || 0) * (Number(h.price) || 0);
    const balance = h.currentBalance > 0 ? h.currentBalance : computed;
    return {
      ...h,
      balance,
      isLiveEtf: isLiveEtfHolding(h),
      isCash: /cash/i.test(h.tier) || String(h.ticker).toUpperCase() === 'CASH',
      isEmpower: /empower/i.test(h.account) || String(h.ticker).toUpperCase() === 'HORIZONS'
    };
  });

  const totalBalance = rows.reduce((s, r) => s + r.balance, 0);
  const empowerRows = rows.filter((r) => r.isEmpower);
  const empowerBalance = empowerRows.reduce((s, r) => s + r.balance, 0);
  const horizonsRow = rows.find((r) => String(r.ticker).toUpperCase() === 'HORIZONS') || empowerRows[0] || null;
  const empowerFloor = horizonsRow && horizonsRow.floorAmount > 0 ? horizonsRow.floorAmount : 25000;
  const safeSweepFloor = empowerFloor + SAFE_SWEEP_BUFFER;
  const transferrableSurplus = Math.max(0, empowerBalance - safeSweepFloor);
  const sweepReady = transferrableSurplus >= MIN_SWEEP_THRESHOLD;
  const horizonsUpdatedLabel = parseManualUpdatedLabel(horizonsRow?.notes);

  const pcraCash = rows.filter((r) => r.isCash).reduce((s, r) => s + r.balance, 0);
  const pcraInvested = rows.filter((r) => !r.isEmpower && !r.isCash).reduce((s, r) => s + r.balance, 0);
  const pcraTotal = pcraInvested + pcraCash;

  const coreBalance = rows.filter((r) => /core/i.test(r.tier)).reduce((s, r) => s + r.balance, 0);
  const satelliteBalance = rows.filter((r) => /satellite/i.test(r.tier)).reduce((s, r) => s + r.balance, 0);

  let floorStatus = 'empty';
  if (empowerBalance > 0) {
    if (empowerBalance < empowerFloor) floorStatus = 'breached';
    else if (empowerBalance < empowerFloor + 3000) floorStatus = 'caution';
    else floorStatus = 'healthy';
  }

  // Build 5 allocation buckets
  const buckets = BUCKET_META.map((meta) => {
    const bucketRows = rows.filter((r) => r.bucket.toLowerCase() === meta.key.toLowerCase());
    const balance = bucketRows.reduce((s, r) => s + r.balance, 0);
    const sumTarget = bucketRows.reduce((s, r) => s + (Number(r.targetPct) || 0), 0);
    const targetPct = sumTarget > 0 ? sumTarget : meta.defaultTarget;
    const currentPct = totalBalance > 0 ? balance / totalBalance : 0;
    const targetDollars = totalBalance * targetPct;
    const driftDollars = balance - targetDollars;
    const driftPct = currentPct - targetPct;
    const buyHolding = rows.find((r) => String(r.ticker).toUpperCase() === meta.buyTicker) || bucketRows[0] || null;
    return {
      ...meta,
      rows: bucketRows,
      balance,
      currentPct,
      targetPct,
      targetDollars,
      driftDollars,
      driftPct,
      inBand: Math.abs(driftPct) <= (meta.bandPct || 0.05),
      buyHolding,
      buyPrice: buyHolding ? buyHolding.price : 0
    };
  });

  const coreTargetPct = buckets.filter((b) => b.tier === 'Core').reduce((s, b) => s + b.targetPct, 0) || 0.8;
  const satelliteTargetPct = buckets.filter((b) => b.tier === 'Satellite').reduce((s, b) => s + b.targetPct, 0) || 0.2;

  return {
    rows,
    totalBalance,
    empowerBalance,
    empowerFloor,
    safeSweepFloor,
    minSweepThreshold: MIN_SWEEP_THRESHOLD,
    horizonsRow,
    horizonsUpdatedLabel,
    transferrableSurplus,
    sweepReady,
    floorStatus,
    pcraInvested,
    pcraCash,
    pcraTotal,
    coreBalance,
    satelliteBalance,
    corePct: totalBalance > 0 ? coreBalance / totalBalance : 0,
    satellitePct: totalBalance > 0 ? satelliteBalance / totalBalance : 0,
    cashPct: totalBalance > 0 ? pcraCash / totalBalance : 0,
    coreTargetPct,
    satelliteTargetPct,
    buckets,
    defaultSweepAmount: Number(((sweepReady ? transferrableSurplus : 0) + pcraCash).toFixed(2)),
    fullSafeSurplusPlusCash: Number((transferrableSurplus + pcraCash).toFixed(2))
  };
}

export function computeSweepPlan(model, sweepAmountRaw, mode = 'internal') {
  const sweepAmount = Math.max(0, Number(sweepAmountRaw) || 0);
  const isInternal = mode !== 'contribution';

  let cashUsed = 0;
  let empowerTransfer = 0;
  let postEmpowerBalance = model.empowerBalance;
  let floorBreachDollars = 0;
  let safeFloorBreachDollars = 0;
  let postTotal = model.totalBalance;

  if (isInternal) {
    cashUsed = Math.min(sweepAmount, model.pcraCash);
    empowerTransfer = Math.max(0, sweepAmount - cashUsed);
    postEmpowerBalance = model.empowerBalance - empowerTransfer;
    if (empowerTransfer > 0 && postEmpowerBalance < model.empowerFloor) {
      floorBreachDollars = Math.max(0, model.empowerFloor - postEmpowerBalance);
    }
    if (empowerTransfer > 0 && postEmpowerBalance < model.safeSweepFloor) {
      safeFloorBreachDollars = Math.max(0, model.safeSweepFloor - postEmpowerBalance);
    }
    // If the user enters more than total available Empower + Cash, treat the extra as external contribution
    const maxInternal = model.empowerBalance + model.pcraCash;
    if (sweepAmount > maxInternal) {
      postTotal = model.totalBalance + (sweepAmount - maxInternal);
    }
  } else {
    postTotal = model.totalBalance + sweepAmount;
  }

  // Compute starting bucket balances after removing any Empower transfer from U.S. Core
  const bucketStarts = model.buckets.map((b) => {
    const startBal =
      isInternal && b.key === 'U.S. Core'
        ? Math.max(0, b.balance - Math.min(empowerTransfer, model.empowerBalance))
        : b.balance;
    const targetBal = postTotal * b.targetPct;
    const deficit = Math.max(0, targetBal - startBal);
    return {
      bucket: b,
      startBal,
      targetBal,
      deficit
    };
  });

  const totalDeficit = bucketStarts.reduce((s, x) => s + x.deficit, 0);

  const allocations = bucketStarts.map((item) => {
    let buyDollars = 0;
    if (sweepAmount > 0 && postTotal > 0) {
      if (totalDeficit <= 0.01) {
        buyDollars = sweepAmount * item.bucket.targetPct;
      } else if (sweepAmount <= totalDeficit) {
        buyDollars = item.deficit > 0 ? sweepAmount * (item.deficit / totalDeficit) : 0;
      } else {
        const excess = sweepAmount - totalDeficit;
        buyDollars = item.deficit + excess * item.bucket.targetPct;
      }
    }
    const postBal = item.startBal + buyDollars;
    const postPct = postTotal > 0 ? postBal / postTotal : 0;
    const estShares = item.bucket.buyPrice > 0 ? buyDollars / item.bucket.buyPrice : 0;
    return {
      ...item,
      buyDollars,
      postBal,
      postPct,
      postDriftPct: postPct - item.bucket.targetPct,
      estShares
    };
  });

  return {
    mode: isInternal ? 'internal' : 'contribution',
    sweepAmount,
    cashUsed,
    empowerTransfer,
    postEmpowerBalance,
    floorBreachDollars,
    safeFloorBreachDollars,
    postTotal,
    allocations
  };
}

export function renderRetirementTab(state) {
  const root = document.getElementById('retirement-panel-root');
  if (!root) return;

  const holdings = state.retirementPortfolio || [];
  const model = computeRetirementModel(holdings);

  // Initialize sweep input once from default surplus + cash if untouched
  if (state.retirementSweepAmount === null || state.retirementSweepAmount === undefined) {
    state.retirementSweepAmount = model.defaultSweepAmount;
  }
  const sweepMode = state.retirementSweepMode || 'internal';
  const plan = computeSweepPlan(model, state.retirementSweepAmount, sweepMode);
  const { diffDays, targetYear } = daysUntilJan15();
  const checkInSoon = diffDays <= 30;

  // Floor status badge
  let floorBadgeHtml = '';
  let floorAlertHtml = '';
  if (model.floorStatus === 'breached') {
    const shortfall = model.empowerFloor - model.empowerBalance;
    floorBadgeHtml = `<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30">Below Floor</span>`;
    floorAlertHtml = `
      <div class="rounded-xl p-3.5 bg-rose-950/40 border border-rose-800/60 flex items-start gap-3">
        <i data-lucide="shield-alert" class="w-4 h-4 text-rose-400 shrink-0 mt-0.5"></i>
        <div class="text-xs text-rose-200 leading-relaxed">
          <span class="font-semibold text-rose-100">Empower Core Floor Protection Alert:</span>
          LA County Horizons Large Cap Equity is <span class="font-mono font-semibold">${fmtUsd(shortfall)}</span> below your mandatory <span class="font-mono font-semibold">${fmtUsd(model.empowerFloor)}</span> floor. Pause Empower-to-Schwab sweeps until payroll contributions rebuild the core balance.
        </div>
      </div>`;
  } else if (model.floorStatus === 'caution') {
    floorBadgeHtml = `<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">Near Floor</span>`;
    floorAlertHtml = `
      <div class="rounded-xl p-3.5 bg-amber-950/35 border border-amber-700/50 flex items-start gap-3">
        <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-400 shrink-0 mt-0.5"></i>
        <div class="text-xs text-amber-200 leading-relaxed">
          <span class="font-semibold text-amber-100">Near Empower Floor Buffer:</span>
          Your Empower Core balance (${fmtUsd(model.empowerBalance)}) is within your ${fmtUsd(model.safeSweepFloor)} Safe Sweep Floor ($3,000 buffer above the ${fmtUsd(model.empowerFloor)} plan floor). Hold sweeps until Empower Core exceeds ${fmtUsd(model.safeSweepFloor + model.minSweepThreshold)}.
        </div>
      </div>`;
  } else if (model.floorStatus === 'healthy') {
    floorBadgeHtml = `<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Floor Protected</span>`;
  } else {
    floorBadgeHtml = `<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">Awaiting Balances</span>`;
  }

  const onboardingHtml =
    model.totalBalance === 0
      ? `
      <div class="rounded-xl p-4 bg-indigo-950/35 border border-indigo-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-start gap-3">
          <i data-lucide="sparkles" class="w-4 h-4 text-indigo-400 shrink-0 mt-0.5"></i>
          <div class="text-xs text-slate-200 leading-relaxed">
            <span class="font-semibold text-white">Ready for your balances:</span>
            Live ETF prices are already pulling from <code class="text-indigo-300">GOOGLEFINANCE</code> in your <code class="text-indigo-300">Retirement_Portfolio</code> tab. Click <span class="font-semibold text-indigo-300">Edit</span> on any holding below to enter your Empower Horizons balance and Schwab PCRA share counts.
          </div>
        </div>
      </div>`
      : '';

  const coreBarW = model.totalBalance > 0 ? Math.max(0, Math.min(100, model.corePct * 100)) : 80;
  const satBarW = model.totalBalance > 0 ? Math.max(0, Math.min(100, model.satellitePct * 100)) : 20;
  const cashBarW = model.totalBalance > 0 ? Math.max(0, Math.min(100, model.cashPct * 100)) : 0;

  const bucketCardsHtml = model.buckets
    .map((b) => {
      const isUnder = b.driftDollars < -1;
      const isOver = b.driftDollars > 1;
      const bandLabel = `±${(b.bandPct * 100).toFixed(1).replace(/\.0$/, '')}%`;
      const driftBadge =
        model.totalBalance === 0
          ? `<span class="text-[11px] text-slate-500 font-mono">Target ${fmtPct(b.targetPct)}</span>`
          : b.inBand
            ? `<span class="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300/90" title="Within ${bandLabel} guardrail (${fmtUsd(b.driftDollars, true)})"><span class="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-semibold">In Band ✓</span><span class="font-mono text-slate-400">${fmtPct(b.driftPct, true)}</span></span>`
            : isUnder
              ? `<span class="text-[11px] font-mono font-semibold text-emerald-300">Buy ${fmtUsd(Math.abs(b.driftDollars))} (${fmtPct(b.driftPct, true)})</span>`
              : isOver
                ? `<span class="text-[11px] font-mono font-semibold text-amber-300">Over ${fmtUsd(b.driftDollars)} (${fmtPct(b.driftPct, true)})</span>`
                : `<span class="text-[11px] font-mono text-slate-400">On target</span>`;

      const tickersLabel = b.key === 'U.S. Core' ? 'HORIZONS + VTI' : b.buyTicker;
      return `
        <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-white truncate">${escapeHtml(b.key)}</span>
            <span class="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${b.badge}">${escapeHtml(b.tier)}</span>
          </div>
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-base font-mono font-bold text-white">${fmtUsd(b.balance)}</span>
            <span class="text-xs font-mono text-slate-400">${fmtPct(b.currentPct)} <span class="text-slate-600">/</span> ${fmtPct(b.targetPct)}</span>
          </div>
          <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div class="${b.color} h-full rounded-full transition-all" style="width: ${model.totalBalance > 0 ? Math.min(100, (b.currentPct / Math.max(b.targetPct, 0.01)) * 100) : 0}%"></div>
          </div>
          <div class="flex items-center justify-between gap-2 pt-0.5">
            <span class="text-[11px] font-mono text-slate-500">${escapeHtml(tickersLabel)}</span>
            ${driftBadge}
          </div>
        </div>`;
    })
    .join('');

  const positionsRowsHtml = model.rows
    .map((h, idx) => {
      const actualPct = model.totalBalance > 0 ? h.balance / model.totalBalance : 0;
      const tierBadge =
        h.tier === 'Core'
          ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
          : h.tier === 'Satellite'
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            : 'bg-slate-800 text-slate-300 border-slate-700';

      const targetText =
        h.ticker === 'HORIZONS'
          ? '55.0% (w/ VTI)'
          : h.ticker === 'VTI'
            ? 'w/ HORIZONS'
            : h.isCash
              ? '0.0% (Sweep)'
              : fmtPct(h.targetPct);

      const priceHtml = h.isLiveEtf
        ? `<div class="inline-flex items-center justify-end gap-1.5">
             <span class="font-mono text-slate-200">${h.price > 0 ? fmtUsd(h.price) : '--'}</span>
             <span class="text-[9px] font-semibold uppercase px-1 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30" title="Live GOOGLEFINANCE price">Live</span>
           </div>`
        : `<span class="font-mono text-slate-400">${h.price === 1 ? 'Balance' : fmtUsd(h.price)}</span>`;

      const sharesHtml =
        h.isLiveEtf || h.price !== 1
          ? `<span class="font-mono text-slate-200">${fmtShares(h.shares)}</span>`
          : `<span class="text-xs text-slate-500">—</span>`;

      return `
        <tr class="hover:bg-slate-800/40 transition">
          <td class="py-3 px-4">
            <div class="text-xs font-medium text-slate-300">${escapeHtml(h.account)}</div>
          </td>
          <td class="py-3 px-4">
            <div class="flex items-center gap-2">
              <span class="font-mono text-xs font-bold text-white bg-slate-800 border border-slate-700 px-1.5 py-0.5 rounded">${escapeHtml(h.ticker)}</span>
              <span class="text-xs text-slate-300 truncate max-w-[200px]" title="${escapeHtml(h.name)}">${escapeHtml(h.name)}</span>
            </div>
            ${h.notes ? `<div class="text-[11px] text-slate-500 mt-0.5 truncate max-w-[280px]" title="${escapeHtml(h.notes)}">${escapeHtml(h.notes)}</div>` : ''}
          </td>
          <td class="py-3 px-4 hidden md:table-cell">
            <div class="flex items-center gap-1.5">
              <span class="text-xs text-slate-300">${escapeHtml(h.bucket)}</span>
              <span class="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${tierBadge}">${escapeHtml(h.tier)}</span>
            </div>
          </td>
          <td class="py-3 px-4 text-right">${sharesHtml}</td>
          <td class="py-3 px-4 text-right hidden sm:table-cell">${priceHtml}</td>
          <td class="py-3 px-4 text-right font-mono font-semibold text-white">${fmtUsd(h.balance)}</td>
          <td class="py-3 px-4 text-right font-mono text-xs text-slate-300">${fmtPct(actualPct)}</td>
          <td class="py-3 px-4 text-right font-mono text-xs text-slate-400 hidden lg:table-cell">${escapeHtml(targetText)}</td>
          <td class="py-3 px-4 text-right">
            <button data-edit-retirement="${idx}" type="button" class="text-xs font-medium text-indigo-400 hover:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 px-2.5 py-1 rounded-lg transition">
              Edit
            </button>
          </td>
        </tr>`;
    })
    .join('');

  const floorBreachWarningHtml =
    plan.mode === 'internal' && plan.floorBreachDollars > 0.01
      ? `
      <div class="rounded-lg p-3 bg-rose-950/45 border border-rose-800/60 flex items-start gap-2.5 text-xs text-rose-200">
        <i data-lucide="shield-alert" class="w-4 h-4 text-rose-400 shrink-0 mt-0.5"></i>
        <div>
          <span class="font-semibold text-rose-100">Mandatory Floor Breach Warning:</span>
          Sweeping ${fmtUsd(plan.sweepAmount)} (${fmtUsd(plan.cashUsed)} PCRA cash + ${fmtUsd(plan.empowerTransfer)} from Empower) would drop Empower Horizons to <span class="font-mono font-semibold">${fmtUsd(Math.max(0, plan.postEmpowerBalance))}</span> — <span class="font-mono font-semibold">${fmtUsd(plan.floorBreachDollars)}</span> below your ${fmtUsd(model.empowerFloor)} plan floor. Cap internal sweeps to keep at least ${fmtUsd(model.safeSweepFloor)} in Empower Core.
        </div>
      </div>`
      : plan.mode === 'internal' && plan.safeFloorBreachDollars > 0.01
        ? `
      <div class="rounded-lg p-3 bg-amber-950/40 border border-amber-700/50 flex items-start gap-2.5 text-xs text-amber-200">
        <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-400 shrink-0 mt-0.5"></i>
        <div>
          <span class="font-semibold text-amber-100">Safe Sweep Buffer Warning:</span>
          This transfer would leave Empower Horizons at <span class="font-mono font-semibold">${fmtUsd(plan.postEmpowerBalance)}</span> — dipping <span class="font-mono font-semibold">${fmtUsd(plan.safeFloorBreachDollars)}</span> into your $3,000 afternoon-dip &amp; PCRA fee cushion (${fmtUsd(model.safeSweepFloor)} safe floor). Safe transferrable surplus is <span class="font-mono font-semibold">${fmtUsd(model.transferrableSurplus)}</span>.
        </div>
      </div>`
        : '';

  const sweepRowsHtml = plan.allocations
    .map((a) => {
      const hasBuy = a.buyDollars >= 0.01;
      const buyCell = hasBuy
        ? `<span class="font-mono font-bold text-emerald-300">${fmtUsd(a.buyDollars)}</span>`
        : `<span class="font-mono text-slate-500">$0.00</span>`;
      const sharesCell =
        hasBuy && a.bucket.buyPrice > 0
          ? `<span class="font-mono text-xs text-slate-200">~${a.estShares.toFixed(2)} sh</span>`
          : `<span class="text-xs text-slate-600">—</span>`;
      return `
        <tr class="${hasBuy ? 'bg-emerald-950/10' : ''} hover:bg-slate-800/40 transition">
          <td class="py-2.5 px-4">
            <div class="flex items-center gap-2">
              <span class="font-mono text-xs font-bold text-white bg-slate-800 border border-slate-700 px-1.5 py-0.5 rounded">${escapeHtml(a.bucket.buyTicker)}</span>
              <span class="text-xs text-slate-300">${escapeHtml(a.bucket.key)}</span>
            </div>
          </td>
          <td class="py-2.5 px-4 text-right font-mono text-xs text-slate-400 hidden sm:table-cell">${a.bucket.buyPrice > 0 ? fmtUsd(a.bucket.buyPrice) : '--'}</td>
          <td class="py-2.5 px-4 text-right font-mono text-xs text-slate-400">${fmtPct(a.bucket.currentPct)} → <span class="text-white font-semibold">${fmtPct(a.postPct)}</span></td>
          <td class="py-2.5 px-4 text-right font-mono text-xs text-slate-500 hidden md:table-cell">${fmtPct(a.bucket.targetPct)}</td>
          <td class="py-2.5 px-4 text-right">${buyCell}</td>
          <td class="py-2.5 px-4 text-right">${sharesCell}</td>
        </tr>`;
    })
    .join('');

  root.innerHTML = `
    <!-- Header Bar -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="text-base font-bold text-white">Retirement Portfolio · 457(b) &amp; Schwab PCRA</h2>
          <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">80/20 Core &amp; Satellite</span>
          <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">DRIP On</span>
        </div>
        <p class="text-xs text-slate-400 mt-0.5">Manual Empower → Schwab PCRA sweeps · Buy lagging buckets first · Live ETF prices via Google Sheets</p>
      </div>
      <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${
        checkInSoon
          ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
          : 'bg-slate-900 border-slate-800 text-slate-300'
      }">
        <i data-lucide="calendar-clock" class="w-3.5 h-3.5 ${checkInSoon ? 'text-amber-400' : 'text-indigo-400'}"></i>
        <span>Annual Check-In: <strong>Jan 15, ${targetYear}</strong> (${diffDays === 0 ? 'Today' : `${diffDays}d`})</span>
      </div>
    </div>

    ${onboardingHtml}
    ${floorAlertHtml}

    <!-- Account Split KPI Strip -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <p class="text-xs text-slate-400 font-medium">Total Consolidated 457(b)</p>
        <p class="text-xl sm:text-2xl font-mono font-bold text-white mt-1">${fmtUsd(model.totalBalance)}</p>
        <p class="text-xs text-slate-400 mt-0.5">Empower Core + Schwab PCRA</p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs text-slate-400 font-medium">Empower Core (HORIZONS)</p>
          ${floorBadgeHtml}
        </div>
        <p class="text-xl sm:text-2xl font-mono font-bold text-indigo-300 mt-1">${fmtUsd(model.empowerBalance)}</p>
        <div class="flex flex-wrap items-center justify-between gap-1.5 mt-1">
          <p class="text-[11px] text-slate-400">Plan: <span class="font-mono text-slate-300">${fmtUsd(model.empowerFloor)}</span> · Safe: <span class="font-mono text-slate-300">${fmtUsd(model.safeSweepFloor)}</span></p>
          <span class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700" title="HORIZONS is updated manually from Empower">${escapeHtml(model.horizonsUpdatedLabel)}</span>
        </div>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs text-slate-400 font-medium">Safe Sweep Surplus</p>
          ${model.sweepReady
            ? `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Sweep Ready</span>`
            : `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">Hold (&lt;$1k)</span>`}
        </div>
        <p class="text-xl sm:text-2xl font-mono font-bold ${model.sweepReady ? 'text-emerald-400' : 'text-slate-300'} mt-1">${fmtUsd(model.transferrableSurplus)}</p>
        <p class="text-[11px] text-slate-400 mt-0.5">${model.sweepReady ? `Above ${fmtUsd(model.safeSweepFloor)} safe floor · ready to sweep` : `Hold until ≥ $1,000 above ${fmtUsd(model.safeSweepFloor)} safe floor`}</p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <p class="text-xs text-slate-400 font-medium">Schwab PCRA Total</p>
        <p class="text-xl sm:text-2xl font-mono font-bold text-sky-300 mt-1">${fmtUsd(model.pcraTotal)}</p>
        <p class="text-xs text-slate-400 mt-0.5">Invested ${fmtUsd(model.pcraInvested)} · Cash ${fmtUsd(model.pcraCash)}</p>
      </div>
    </div>

    <!-- 80/20 Core vs Satellite Bar + 5-Bucket Drift -->
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-sm font-semibold text-white">80 / 20 Core vs. Satellite Allocation</h3>
          <p class="text-xs text-slate-400">U.S. Core combines Empower HORIZONS + Schwab VTI toward your 55% target.</p>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-xs font-mono">
          <span class="inline-flex items-center gap-1.5 text-indigo-300">
            <span class="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
            Core: <strong>${fmtPct(model.corePct)}</strong> <span class="text-slate-500">(Target ${fmtPct(model.coreTargetPct)})</span>
          </span>
          <span class="inline-flex items-center gap-1.5 text-emerald-300">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            Satellite: <strong>${fmtPct(model.satellitePct)}</strong> <span class="text-slate-500">(Target ${fmtPct(model.satelliteTargetPct)})</span>
          </span>
          ${
            model.pcraCash > 0
              ? `<span class="inline-flex items-center gap-1.5 text-slate-300">
                   <span class="w-2.5 h-2.5 rounded-full bg-slate-500"></span>
                   Cash: <strong>${fmtPct(model.cashPct)}</strong>
                 </span>`
              : ''
          }
        </div>
      </div>

      <div class="w-full h-3 bg-slate-950 border border-slate-800 rounded-full overflow-hidden flex">
        <div class="bg-indigo-500 h-full transition-all" style="width: ${coreBarW}%" title="Core ${fmtPct(model.corePct)}"></div>
        <div class="bg-emerald-500 h-full transition-all" style="width: ${satBarW}%" title="Satellite ${fmtPct(model.satellitePct)}"></div>
        ${cashBarW > 0 ? `<div class="bg-slate-500 h-full transition-all" style="width: ${cashBarW}%" title="Cash ${fmtPct(model.cashPct)}"></div>` : ''}
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        ${bucketCardsHtml}
      </div>
    </div>

    <!-- Buy-Lagging-First Sweep & Rebalance Calculator -->
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="text-sm font-semibold text-white">Buy-Lagging-First Sweep Calculator</h3>
          <p class="text-xs text-slate-400">Deploys your Empower surplus + PCRA cash into underweight ETFs first — no selling overweight positions.</p>
        </div>
        <div class="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
          <button data-sweep-mode="internal" type="button" class="px-2.5 py-1 rounded-md font-medium transition ${
            plan.mode === 'internal' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }">Internal Sweep</button>
          <button data-sweep-mode="contribution" type="button" class="px-2.5 py-1 rounded-md font-medium transition ${
            plan.mode === 'contribution' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }">New Contribution</button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <div class="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5">
          <label for="input-retirement-sweep" class="text-xs text-slate-400">Deploy $</label>
          <input id="input-retirement-sweep" type="number" step="100" min="0" value="${Number(state.retirementSweepAmount || 0)}" class="w-28 bg-transparent text-sm font-mono font-semibold text-white focus:outline-none text-right" />
        </div>
        <button id="btn-sweep-fill-all" type="button" class="text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 transition">
          Safe Surplus + Cash (${fmtUsd(model.fullSafeSurplusPlusCash)})
        </button>
        <button id="btn-sweep-fill-cash" type="button" class="text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg border border-slate-700 transition">
          PCRA Cash (${fmtUsd(model.pcraCash)})
        </button>
      </div>

      ${floorBreachWarningHtml}

      <div class="overflow-x-auto border border-slate-800 rounded-xl">
        <table class="w-full text-left border-collapse text-sm">
          <thead>
            <tr class="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-950/60">
              <th class="py-2.5 px-4">ETF / Bucket</th>
              <th class="py-2.5 px-4 text-right hidden sm:table-cell">Price</th>
              <th class="py-2.5 px-4 text-right">Current → Post-Buy</th>
              <th class="py-2.5 px-4 text-right hidden md:table-cell">Target</th>
              <th class="py-2.5 px-4 text-right">Recommended Buy</th>
              <th class="py-2.5 px-4 text-right">Est. Shares</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-800/70">
            ${sweepRowsHtml}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Holdings & Drift Table -->
    <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      <div class="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-sm font-semibold text-white">Holdings &amp; Live Valuations</h3>
          <p class="text-xs text-slate-400">Edits sync directly to your <code class="text-indigo-300">Retirement_Portfolio</code> tab without overwriting <code class="text-sky-300">GOOGLEFINANCE</code> formulas.</p>
        </div>
        <span class="text-xs font-mono text-slate-400">${model.rows.length} positions</span>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-sm">
          <thead>
            <tr class="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-900/60">
              <th class="py-3 px-4">Account</th>
              <th class="py-3 px-4">Holding</th>
              <th class="py-3 px-4 hidden md:table-cell">Bucket</th>
              <th class="py-3 px-4 text-right">Shares</th>
              <th class="py-3 px-4 text-right hidden sm:table-cell">Price</th>
              <th class="py-3 px-4 text-right">Balance</th>
              <th class="py-3 px-4 text-right">Actual %</th>
              <th class="py-3 px-4 text-right hidden lg:table-cell">Target</th>
              <th class="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-800/70">
            ${positionsRowsHtml || `<tr><td colspan="9" class="py-8 text-center text-xs text-slate-500">No rows found in Retirement_Portfolio tab.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
