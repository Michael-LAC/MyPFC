// =============================================================================
// FINANCIAL CALCULATIONS & PAY-PERIOD-AWARE CASH-FLOW PROJECTOR
// =============================================================================

export function monthlyEquivalent(amount, cadence) {
  const amt = Number(amount) || 0;
  const c = String(cadence || '').toLowerCase();
  if (c.includes('escrow')) return 0;
  if (c.includes('biweekly')) return (amt * 26) / 12;
  if (c.includes('weekly')) return (amt * 52) / 12;
  if (c.includes('quarter')) return amt / 3;
  if (c.includes('semi-annual') || c.includes('semiannual')) return amt / 6;
  if (c.includes('annual') || c.includes('year')) return amt / 12;
  if (c.includes('semi-monthly') || c.includes('semimonthly')) return amt * 2;
  return amt;
}

export function annualEquivalent(amount, cadence) {
  return monthlyEquivalent(amount, cadence) * 12;
}

export function computePromoMonthsLeft(expiresIso, bufferDays = 15) {
  if (!expiresIso || !/^\d{4}-\d{2}-\d{2}$/.test(expiresIso)) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = expiresIso.split('-').map(Number);
  const exp = new Date(y, m - 1, d);
  const diffDays = Math.round((exp - today) / 86400000);
  const adjusted = (diffDays - bufferDays) / 30;
  return Math.max(0, Math.round(adjusted * 10) / 10);
}

export function computePromoMonthlyTarget(balance, monthsLeft) {
  if (monthsLeft === null) return 0;
  if (monthsLeft <= 0) return balance;
  return balance / monthsLeft;
}

export function effectiveAutopayAmount(card) {
  if (card.nextAutopayAmount > 0) return card.nextAutopayAmount;
  if (!card.isZeroApr && card.currentBalance > 0) return card.currentBalance;
  return 0;
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function lastDayOfMonth(year, monthIdx) {
  return new Date(year, monthIdx + 1, 0).getDate();
}

function addDays(date, days) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function parseIsoLocal(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}


const SEASONAL_UTILITY_RE = /electric|gas|water|power|energy|utility/i;
const NON_SEASONAL_UTIL_RE = /wireless|phone|mobile|internet|fiber|cable|trash|waste|refuse|security/i;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isSeasonalUtility(provider, category = '') {
  const p = String(provider || '');
  const c = String(category || '');
  if (NON_SEASONAL_UTIL_RE.test(p)) return false;
  if (SEASONAL_UTILITY_RE.test(p)) return true;
  return /utilit/i.test(c);
}

export function forecastSeasonalUtilityAmount(provider, targetYear, targetMonthIdx, fallbackAmount, rateHistory, category = '') {
  const fallback = Math.abs(Number(fallbackAmount) || 0);
  if (!isSeasonalUtility(provider, category) || !Array.isArray(rateHistory) || !rateHistory.length) {
    return { amount: fallback, isSeasonal: false, isConfirmedBill: false, padPct: 0, badge: '', detail: '' };
  }

  const targetName = String(provider || '').trim().toLowerCase();
  const entries = rateHistory
    .filter((h) => h.itemName && h.itemName.toLowerCase() === targetName && /^\d{4}-\d{2}-\d{2}/.test(h.effectiveDate) && h.amount > 0)
    .map((h) => {
      const [y, m] = h.effectiveDate.split('-').map(Number);
      return {
        year: y,
        monthIdx: m - 1,
        amount: Number(h.amount),
        date: h.effectiveDate,
        eventType: h.eventType || ''
      };
    });

  if (!entries.length) {
    return { amount: fallback, isSeasonal: false, isConfirmedBill: false, padPct: 0, badge: '', detail: '' };
  }

  const mLabel = MONTH_NAMES[targetMonthIdx] || '';

  // Priority 0: Confirmed actual bill already logged in Rate_History for this exact year + month
  const exactMonthEntries = entries
    .filter((e) => e.year === targetYear && e.monthIdx === targetMonthIdx)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (exactMonthEntries.length > 0) {
    const confirmed = exactMonthEntries[exactMonthEntries.length - 1];
    return {
      amount: confirmed.amount,
      isSeasonal: false,
      isConfirmedBill: true,
      padPct: 0,
      badge: 'Billed',
      detail: `Confirmed bill for ${mLabel} ${targetYear} ($${confirmed.amount.toFixed(2)} on ${confirmed.date}) — seasonal estimate skipped`
    };
  }

  // Group same-month prior-year entries (oldest -> newest)
  const sameMonth = entries
    .filter((e) => e.monthIdx === targetMonthIdx && e.year < targetYear)
    .sort((a, b) => a.year - b.year);

  // Case A: 2+ prior years for this exact calendar month -> compute YoY CAGR, floor at +5%, cap at +25%
  if (sameMonth.length >= 2) {
    const oldest = sameMonth[0];
    const latest = sameMonth[sameMonth.length - 1];
    const yearsSpan = Math.max(1, latest.year - oldest.year);
    const cagr = oldest.amount > 0 ? Math.pow(latest.amount / oldest.amount, 1 / yearsSpan) - 1 : 0;
    const padPct = Math.max(0.05, Math.min(0.25, cagr));
    const amount = Math.round(latest.amount * (1 + padPct) * 100) / 100;
    const pctStr = (padPct * 100).toFixed(0);
    return {
      amount,
      isSeasonal: true,
      isConfirmedBill: false,
      padPct,
      badge: `Seasonal YoY (+${pctStr}%)`,
      detail: `${mLabel} ${yearsSpan}y YoY trend (${(cagr * 100).toFixed(1)}%/yr): ${mLabel} ${latest.year} $${latest.amount.toFixed(2)} + ${pctStr}% pad`
    };
  }

  // Case B: Exactly 1 prior year for this calendar month -> prior-year same month + 5% conservative pad
  if (sameMonth.length === 1) {
    const prev = sameMonth[0];
    const padPct = 0.05;
    const amount = Math.round(prev.amount * (1 + padPct) * 100) / 100;
    return {
      amount,
      isSeasonal: true,
      isConfirmedBill: false,
      padPct,
      badge: 'Seasonal YoY (+5%)',
      detail: `${mLabel} ${prev.year} ($${prev.amount.toFixed(2)}) + 5% conservative pad`
    };
  }

  // Case C: Missing same-month history -> conservative shoulder-month blend (prev/next month) + 5% pad
  const prevMo = (targetMonthIdx + 11) % 12;
  const nextMo = (targetMonthIdx + 1) % 12;
  const shoulder = entries.filter((e) => e.monthIdx === prevMo || e.monthIdx === nextMo);
  if (shoulder.length > 0) {
    const avgShoulder = shoulder.reduce((s, e) => s + e.amount, 0) / shoulder.length;
    const base = Math.max(fallback, avgShoulder);
    const padPct = 0.05;
    const amount = Math.round(base * (1 + padPct) * 100) / 100;
    return {
      amount,
      isSeasonal: true,
      isConfirmedBill: false,
      padPct,
      badge: 'Seasonal Est (+5%)',
      detail: `No prior ${mLabel} data yet; shoulder-month est ($${base.toFixed(2)}) + 5% pad`
    };
  }

  // Fallback: latest bill + 5%
  const padPct = 0.05;
  const amount = Math.round(fallback * (1 + padPct) * 100) / 100;
  return {
    amount,
    isSeasonal: true,
    isConfirmedBill: false,
    padPct,
    badge: 'Seasonal Est (+5%)',
    detail: `Current bill ($${fallback.toFixed(2)}) + 5% conservative pad`
  };
}


const IN_FLIGHT_LOOKBACK_DAYS = 7;
const VERIFY_EARLY_GRACE_DAYS = 3;
const MISSING_ACH_ESCALATION_DAYS = 5;

function isVerifiedCleared(lastDraftIso, expectedDate) {
  const cleared = parseIsoLocal(lastDraftIso);
  if (!cleared) return false;
  const earliestValid = addDays(expectedDate, -VERIFY_EARLY_GRACE_DAYS);
  return cleared >= earliestValid;
}

function buildInFlightMeta(expectedDate, today) {
  const daysLate = Math.round((today - expectedDate) / 86400000);
  if (daysLate <= 0) return null;
  const mLabel = MONTH_NAMES[expectedDate.getMonth()] || '';
  const dueShort = `${mLabel} ${expectedDate.getDate()}`;
  const isMissing = daysLate >= MISSING_ACH_ESCALATION_DAYS;
  return {
    inFlight: true,
    missingAch: isMissing,
    daysLate,
    originalDueDate: toIsoDate(expectedDate),
    inFlightBadge: isMissing ? `Missing ACH (Due ${dueShort})` : `In-Flight (Due ${dueShort})`,
    inFlightDetail: isMissing
      ? `Expected ${toIsoDate(expectedDate)} (${daysLate} days ago) with no 1:1 verified checking debit yet — check payee autopay.`
      : `Expected ${toIsoDate(expectedDate)} (${daysLate}d ago); kept in projected balance until 1:1 verified cleared in checking.`
  };
}

export function projectCashFlow({
  startingBalance,
  cushion = 500,
  horizonDays = 45,
  income = [],
  bills = [],
  cards = [],
  citTransfers = [],
  rateHistory = [],
  todayOverride = null
}) {
  const now = todayOverride ? new Date(todayOverride) : new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = addDays(start, horizonDays);
  const events = [];

  // 1. Income landing in primary checking (start tomorrow so a same-day paycheck already in checking balance is never double-counted)
  const incomeStart = addDays(start, 1);
  income.forEach((inc) => {
    if (!inc.account || inc.netAmount <= 0) return;
    if (/will not|inactive/i.test(inc.status)) return;

    const cad = inc.cadence.toLowerCase();
    const tokens = inc.payDays.split(',').map((t) => t.trim().toUpperCase()).filter(Boolean);
    const isPayroll = /payroll|salary|paycheck/i.test(inc.source);

    for (let cursor = new Date(incomeStart); cursor <= end; cursor = addDays(cursor, 1)) {
      const dom = cursor.getDate();
      const eom = lastDayOfMonth(cursor.getFullYear(), cursor.getMonth());
      const matches = tokens.some((t) => (t === 'EOM' ? dom === eom : parseInt(t, 10) === dom));
      if (matches && (cad.includes('semi') || cad.includes('month'))) {
        const isVarInc = /variable|estimate/i.test(inc.status);
        events.push({
          kind: isPayroll ? 'payroll' : 'income',
          date: toIsoDate(cursor),
          label: inc.source,
          category: 'Income',
          amount: Math.abs(inc.netAmount),
          isEstimate: true,
          certaintyBadge: 'Estimate',
          certaintyDetail: isVarInc
            ? 'Variable monthly deposit estimate based on recent average.'
            : 'Projected average net deposit until direct deposit posts.'
        });
      }
    }
  });

  // 2. Initiated (pending) reserve transfers
  const pendingStart = addDays(start, -5);
  citTransfers.forEach((t) => {
    if (!/^initiated$/i.test(t.status)) return;
    const d = parseIsoLocal(t.date);
    if (!d || d < pendingStart || d > end) return;
    events.push({
      kind: 'cit_initiated',
      transferRow: t.row,
      date: t.date,
      label: 'Reserve Transfer (Initiated)',
      category: 'CIT Transfer',
      amount: Math.abs(t.amount),
      notes: t.notes,
      isEstimate: false,
      certaintyBadge: 'Actual',
      certaintyDetail: 'Confirmed initiated reserve transfer amount.'
    });
  });

  // 3. Direct Checking Bills (with 7-day 1:1 Verified In-Flight lookback)
  const lookbackStart = addDays(start, -IN_FLIGHT_LOOKBACK_DAYS);
  bills.forEach((b) => {
    if (!b.hitsChecking || b.perCycleAmount <= 0) return;
    if (/canceled|will not|inactive/i.test(b.status)) return;

    const cad = b.cadence.toLowerCase();
    const anchor = parseIsoLocal(b.dueDayOrAnchor);

    if ((cad.includes('biweekly') || cad.includes('weekly')) && anchor) {
      const step = cad.includes('biweekly') ? 14 : 7;
      let cur = new Date(anchor);
      while (cur > lookbackStart) cur = addDays(cur, -step);
      while (cur < lookbackStart) cur = addDays(cur, step);
      while (cur <= end) {
        if (cur <= start && isVerifiedCleared(b.lastDraftDate, cur)) {
          cur = addDays(cur, step);
          continue;
        }
        const meta = cur < start ? buildInFlightMeta(cur, start) : null;
        const isEstBill = /estimate|verify/i.test(b.status);
        events.push({
          kind: 'debit',
          date: cur < start ? toIsoDate(start) : toIsoDate(cur),
          label: b.provider,
          billProvider: b.provider,
          targetMonthIdx: cur.getMonth(),
          category: b.category || 'Bill',
          amount: -Math.abs(b.perCycleAmount),
          isEstimate: isEstBill,
          certaintyBadge: isEstBill ? 'Estimate' : 'Actual',
          certaintyDetail: isEstBill
            ? 'Estimated recurring bill amount — confirm statement when posted.'
            : 'Confirmed fixed/scheduled bill amount.',
          ...(meta || {})
        });
        cur = addDays(cur, step);
      }
    } else if (cad.includes('month')) {
      const dueDom = parseInt(b.dueDayOrAnchor, 10);
      if (!dueDom) return;
      for (let cursor = new Date(lookbackStart); cursor <= end; cursor = addDays(cursor, 1)) {
        const eom = lastDayOfMonth(cursor.getFullYear(), cursor.getMonth());
        if (cursor.getDate() === Math.min(dueDom, eom)) {
          if (cursor <= start && isVerifiedCleared(b.lastDraftDate, cursor)) {
            continue;
          }
          const fc = forecastSeasonalUtilityAmount(
            b.provider,
            cursor.getFullYear(),
            cursor.getMonth(),
            b.perCycleAmount,
            rateHistory,
            b.category
          );
          const meta = cursor < start ? buildInFlightMeta(cursor, start) : null;
          const isEstBill = fc.isSeasonal || /estimate|verify/i.test(b.status);
          const certaintyBadge = fc.isConfirmedBill
            ? 'Actual · Billed'
            : fc.isSeasonal
              ? `Est · ${fc.badge.replace(/^Seasonal\s*/i, '')}`
              : isEstBill
                ? 'Estimate'
                : 'Actual';
          const certaintyDetail = fc.isConfirmedBill
            ? fc.detail
            : fc.isSeasonal
              ? fc.detail
              : isEstBill
                ? 'Estimated monthly bill amount — confirm statement when posted.'
                : 'Confirmed fixed/scheduled monthly bill.';
          events.push({
            kind: 'debit',
            date: cursor < start ? toIsoDate(start) : toIsoDate(cursor),
            label: b.provider,
            billProvider: b.provider,
            targetMonthIdx: cursor.getMonth(),
            category: b.category || 'Bill',
            amount: -Math.abs(fc.amount),
            isEstimate: isEstBill,
            certaintyBadge,
            certaintyDetail,
            seasonalBadge: fc.isSeasonal ? fc.badge : '',
            seasonalDetail: fc.isSeasonal ? fc.detail : '',
            confirmedBillBadge: fc.isConfirmedBill ? fc.badge : '',
            confirmedBillDetail: fc.isConfirmedBill ? fc.detail : '',
            ...(meta || {})
          });
        }
      }
    }
  });

  // 4. Credit Card Autopays hitting Primary Checking (with 7-day 1:1 Verified In-Flight lookback)
  cards.forEach((c) => {
    if (!c.hitsChecking || !c.dueDay) return;
    const payAmt = effectiveAutopayAmount(c);
    if (payAmt <= 0) return;

    let cardCycleCount = 0;
    for (let cursor = new Date(lookbackStart); cursor <= end; cursor = addDays(cursor, 1)) {
      const eom = lastDayOfMonth(cursor.getFullYear(), cursor.getMonth());
      if (cursor.getDate() === Math.min(c.dueDay, eom)) {
        if (cursor <= start && isVerifiedCleared(c.lastDraftDate, cursor)) {
          continue;
        }
        cardCycleCount += 1;
        const isConfirmedNext = cardCycleCount === 1 && c.nextAutopayAmount > 0;
        const meta = cursor < start ? buildInFlightMeta(cursor, start) : null;
        events.push({
          kind: 'debit',
          date: cursor < start ? toIsoDate(start) : toIsoDate(cursor),
          label: `${c.name} (•••• ${c.last4})`,
          category: c.isZeroApr ? '0% Card Autopay' : 'Card Autopay',
          amount: -Math.abs(payAmt),
          isEstimate: !isConfirmedNext,
          certaintyBadge: isConfirmedNext ? 'Actual' : 'Estimate',
          certaintyDetail: isConfirmedNext
            ? `Confirmed next statement autopay ($${payAmt.toFixed(2)}).`
            : cardCycleCount > 1
              ? 'Projected future billing cycle — statement has not closed yet.'
              : 'Estimated from current balance — next statement autopay not yet confirmed.',
          ...(meta || {})
        });
      }
    }
  });

  // Sort chronologically; on same date put Payroll/CIT/Income first, then In-Flight unverified drafts, then regular debits
  events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    const rank = (ev) => (ev.amount >= 0 ? 0 : ev.inFlight ? 1 : 2);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.inFlight && b.inFlight && a.originalDueDate !== b.originalDueDate) {
      return a.originalDueDate.localeCompare(b.originalDueDate);
    }
    return b.amount - a.amount;
  });

  // Walk base running balance to detect per-pay-period shortages & pivotal days
  let running = Number(startingBalance) || 0;
  let totalInflows = 0;
  let totalOutflows = 0;

  const baseTimeline = events.map((ev) => {
    if (ev.amount >= 0) totalInflows += ev.amount;
    else totalOutflows += Math.abs(ev.amount);
    running += ev.amount;
    return {
      ...ev,
      runningBalance: running,
      belowCushion: running < cushion,
      negative: running < 0
    };
  });

  // Segment into pay periods (boundaries at each payroll deposit)
  // Find pivotal first-dip index in each period and compute exact shortfall + buffer needed through next paycheck
  const suggestionsByIndex = new Map();
  let periodStartIdx = 0;

  for (let i = 0; i <= baseTimeline.length; i++) {
    const isBoundary = i === baseTimeline.length || (i > periodStartIdx && baseTimeline[i].kind === 'payroll');
    if (!isBoundary) continue;

    const slice = baseTimeline.slice(periodStartIdx, i);
    const nextPaycheckDate = i < baseTimeline.length ? baseTimeline[i].date : toIsoDate(end);

    let firstDipRel = -1;
    let periodMin = Infinity;
    let periodMinDate = null;

    slice.forEach((ev, relIdx) => {
      if (ev.runningBalance < periodMin) {
        periodMin = ev.runningBalance;
        periodMinDate = ev.date;
      }
      if (firstDipRel === -1 && ev.runningBalance < cushion) {
        firstDipRel = relIdx;
      }
    });

    if (firstDipRel !== -1 && periodMin < cushion) {
      const totalNeeded = Math.ceil((cushion - periodMin) * 100) / 100;
      const shortfallNeeded = Math.max(0, Math.ceil((0 - periodMin) * 100) / 100);
      const bufferNeeded = Math.max(0, Math.round((totalNeeded - shortfallNeeded) * 100) / 100);
      const pivotalAbsIdx = periodStartIdx + firstDipRel;

      suggestionsByIndex.set(pivotalAbsIdx, {
        kind: 'cit_suggestion',
        date: baseTimeline[pivotalAbsIdx].date,
        nextPaycheckDate,
        periodMinDate,
        periodMin,
        shortfallNeeded,
        bufferNeeded,
        totalNeeded
      });
    }

    periodStartIdx = i;
  }

  // Merge inline suggestion callout rows directly before each pivotal event
  const timelineWithSuggestions = [];
  baseTimeline.forEach((ev, idx) => {
    if (suggestionsByIndex.has(idx)) {
      timelineWithSuggestions.push(suggestionsByIndex.get(idx));
    }
    timelineWithSuggestions.push(ev);
  });

  // Overall window metrics
  let minBalance = Number(startingBalance) || 0;
  let minDate = toIsoDate(start);
  let firstShortageDate = null;
  baseTimeline.forEach((ev) => {
    if (ev.runningBalance < minBalance) {
      minBalance = ev.runningBalance;
      minDate = ev.date;
    }
    if (ev.belowCushion && !firstShortageDate) firstShortageDate = ev.date;
  });

  const recommendedCitTransfer = Math.max(0, Math.ceil((cushion - minBalance) * 100) / 100);
  const suggestions = Array.from(suggestionsByIndex.values());

  return {
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
    startingBalance: Number(startingBalance) || 0,
    endingBalance: running,
    minBalance,
    minDate,
    firstShortageDate,
    totalInflows,
    totalOutflows,
    recommendedCitTransfer,
    suggestions,
    timeline: timelineWithSuggestions
  };
}
