import { SHEET_RANGES, MOM_SHEET_RANGES, ANTHONY_SHEET_RANGES } from './config.js?v=20261220a';

function parseNum(val) {
  const cleaned = String(val ?? '').replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseBool(val) {
  return String(val ?? '').trim().toUpperCase() === 'TRUE';
}

function parseSheetDate(val) {
  if (val === null || val === undefined || val === '') return '';
  // Google Sheets serial date number (days since 1899-12-30)
  if (typeof val === 'number' && val > 20000 && val < 100000) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(val) * 86400000;
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const s = String(val).trim();
  if (/^\d{5}$/.test(s)) {
    const n = parseInt(s, 10);
    if (n > 20000 && n < 100000) return parseSheetDate(n);
  }
  return s;
}

function formatRewardRate(val) {
  if (typeof val === 'number' && val > 0 && val <= 1) {
    return (val * 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1') + '%';
  }
  return String(val ?? '').trim();
}

function formatSheetRate(val) {
  if (typeof val === 'number' && val > 0 && val < 1) {
    return (val * 100).toFixed(3) + '%';
  }
  return String(val ?? '').trim();
}

function formatSheetMoneyOrText(val) {
  if (typeof val === 'number') {
    return '$' + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(val ?? '').trim();
}

async function sheetsFetch(url, token, options = {}, onUnauthorized = null) {
  if (!token) throw new Error('Not signed in.');

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  if (res.status === 401) {
    if (onUnauthorized) onUnauthorized();
    throw new Error('Session expired. Please sign in again.');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error('Google Sheets API error (' + res.status + '): ' + text.slice(0, 180));
  }
  return res.json();
}

export async function fetchAllSheetData(spreadsheetId, token, onUnauthorized) {
  const query = SHEET_RANGES.map((r) => 'ranges=' + encodeURIComponent(r)).join('&');
  const url =
    'https://sheets.googleapis.com/v4/spreadsheets/' +
    encodeURIComponent(spreadsheetId) +
    '/values:batchGet?' +
    query +
    '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';

  const data = await sheetsFetch(url, token, {}, onUnauthorized);
  const vr = data.valueRanges || [];

  return {
    bills: parseBills(vr[0]?.values || []),
    cards: parseCards(vr[1]?.values || []),
    income: parseIncome(vr[2]?.values || []),
    accounts: parseAccounts(vr[3]?.values || []),
    mortgageSchedule: parseMortgage(vr[4]?.values || []),
    canceledLog: parseCanceled(vr[5]?.values || []),
    citTransfers: parseCitTransfers(vr[6]?.values || []),
    cardRewards: parseCardRewards(vr[7]?.values || []),
    actionItems: parseActionItems(vr[8]?.values || []),
    transactionsAudit: parseTransactionsAudit(vr[9]?.values || []),
    rateHistory: parseRateHistory(vr[10]?.values || []),
    receipts: parseReceipts(vr[11]?.values || []),
    cardVault: parseCardVault(vr[12]?.values || []),
    checkingLedger: parseCheckingLedger(vr[13]?.values || []),
    syncLog: parseSyncLog(vr[14]?.values || []),
    retirementPortfolio: parseRetirementPortfolio(vr[15]?.values || [])
  };
}

export async function fetchMomSheetData(spreadsheetId, token, onUnauthorized) {
  const query = MOM_SHEET_RANGES.map((r) => 'ranges=' + encodeURIComponent(r)).join('&');
  const url =
    'https://sheets.googleapis.com/v4/spreadsheets/' +
    encodeURIComponent(spreadsheetId) +
    '/values:batchGet?' +
    query +
    '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';

  const data = await sheetsFetch(url, token, {}, onUnauthorized);
  const vr = data.valueRanges || [];

  return {
    momSummary: parseMomSummary(vr[0]?.values || []),
    momBillsLedger: parseMomBillsLedger(vr[1]?.values || []),
    momRentBreakdown: parseMomRentBreakdown(vr[2]?.values || []),
    momVettingLog: parseMomVettingLog(vr[3]?.values || [])
  };
}

export async function batchUpdateCells(spreadsheetId, token, updates, onUnauthorized) {
  const url =
    'https://sheets.googleapis.com/v4/spreadsheets/' +
    encodeURIComponent(spreadsheetId) +
    '/values:batchUpdate';

  await sheetsFetch(
    url,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updates
      })
    },
    onUnauthorized
  );
}

export async function appendRow(spreadsheetId, token, range, rowValues, onUnauthorized) {
  const url =
    'https://sheets.googleapis.com/v4/spreadsheets/' +
    encodeURIComponent(spreadsheetId) +
    '/values/' +
    encodeURIComponent(range) +
    ':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS';

  await sheetsFetch(
    url,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [rowValues]
      })
    },
    onUnauthorized
  );
}

function parseBills(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      category: String(r[0] ?? '').trim(),
      provider: String(r[1] ?? '').trim(),
      account: String(r[2] ?? '').trim(),
      hitsChecking: parseBool(r[3]),
      cadence: String(r[4] ?? '').trim(),
      dueDayOrAnchor: parseSheetDate(r[5]),
      perCycleAmount: parseNum(r[6]),
      status: String(r[7] ?? '').trim(),
      notes: String(r[8] ?? '').trim(),
      lastDraftDate: parseSheetDate(r[9])
    }))
    .filter((b) => b.provider);
}

function parseCards(rows) {
  return rows
    .map((r, idx) => {
      const closeDayRaw = parseInt(r[13], 10);
      return {
        row: idx + 2,
        name: String(r[0] ?? '').trim(),
        last4: String(r[1] ?? '').trim(),
        issuer: String(r[2] ?? '').trim(),
        isZeroApr: parseBool(r[3]),
        currentBalance: parseNum(r[4]),
        promoExpires: parseSheetDate(r[5]),
        dueDay: parseInt(r[6], 10) || null,
        autopayRule: String(r[7] ?? '').trim(),
        nextAutopayAmount: parseNum(r[8]),
        lastDraftDate: parseSheetDate(r[9]),
        hitsChecking: parseBool(r[10]),
        status: String(r[11] ?? '').trim(),
        notes: String(r[12] ?? '').trim(),
        statementCloseDay: Number.isFinite(closeDayRaw) && closeDayRaw >= 1 && closeDayRaw <= 31 ? closeDayRaw : null,
        planMonthlyInstallment: parseNum(r[14])
      };
    })
    .filter((c) => c.name);
}

function parseIncome(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      source: String(r[0] ?? '').trim(),
      account: String(r[1] ?? '').trim(),
      cadence: String(r[2] ?? '').trim(),
      payDays: String(r[3] ?? '').trim(),
      netAmount: parseNum(r[4]),
      status: String(r[5] ?? '').trim(),
      notes: String(r[6] ?? '').trim()
    }))
    .filter((i) => i.source);
}

function parseAccounts(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      name: String(r[0] ?? '').trim(),
      institution: String(r[1] ?? '').trim(),
      last4: String(r[2] ?? '').trim(),
      type: String(r[3] ?? '').trim(),
      balance: parseNum(r[4]),
      role: String(r[5] ?? '').trim(),
      notes: String(r[6] ?? '').trim()
    }))
    .filter((a) => a.name);
}

function parseMortgage(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      period: String(r[0] ?? '').trim(),
      timeline: String(r[1] ?? '').trim(),
      rate: formatSheetRate(r[2]),
      borrowerPI: formatSheetMoneyOrText(r[3]),
      subsidy: formatSheetMoneyOrText(r[4]),
      escrow: formatSheetMoneyOrText(r[5]),
      totalMonthly: formatSheetMoneyOrText(r[6]),
      notes: String(r[7] ?? '').trim()
    }))
    .filter((m) => m.period);
}

function parseCanceled(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      item: String(r[0] ?? '').trim(),
      category: String(r[1] ?? '').trim(),
      monthlySavings: parseNum(r[2]),
      status: String(r[3] ?? '').trim(),
      date: parseSheetDate(r[4]),
      notes: String(r[5] ?? '').trim()
    }))
    .filter((c) => c.item);
}

function parseCitTransfers(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      date: parseSheetDate(r[0]),
      amount: parseNum(r[1]),
      shortfallCovered: parseNum(r[2]),
      bufferIncluded: parseNum(r[3]),
      status: String(r[4] ?? '').trim(),
      notes: String(r[5] ?? '').trim()
    }))
    .filter((t) => t.date && t.amount > 0);
}

function parseCardRewards(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      category: String(r[0] ?? '').trim(),
      bestCard: String(r[1] ?? '').trim(),
      bestRate: formatRewardRate(r[2]),
      runnerUpCard: String(r[3] ?? '').trim(),
      runnerUpRate: formatRewardRate(r[4]),
      capOrRule: String(r[5] ?? '').trim(),
      giftCardHack: String(r[6] ?? '').trim(),
      notes: String(r[7] ?? '').trim()
    }))
    .filter((x) => x.category && x.bestCard);
}

function parseActionItems(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      id: String(r[0] ?? '').trim(),
      title: String(r[1] ?? '').trim(),
      category: String(r[2] ?? '').trim(),
      dueDate: parseSheetDate(r[3]),
      priority: String(r[4] ?? '').trim(),
      actionUrl: String(r[5] ?? '').trim(),
      actionLabel: String(r[6] ?? '').trim() || 'Open Link',
      status: String(r[7] ?? '').trim() || 'Open',
      recurrence: String(r[8] ?? '').trim(),
      notes: String(r[9] ?? '').trim(),
      showOnDate: parseSheetDate(r[10])
    }))
    .filter((a) => a.title);
}

function parseTransactionsAudit(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      date: parseSheetDate(r[0]),
      merchant: String(r[1] ?? '').trim(),
      amount: parseNum(r[2]),
      cardUsed: String(r[3] ?? '').trim(),
      category: String(r[4] ?? '').trim(),
      currentRate: formatRewardRate(r[5]),
      bestCard: String(r[6] ?? '').trim(),
      bestRate: formatRewardRate(r[7]),
      status: String(r[8] ?? '').trim(),
      estMissedValue: parseNum(r[9]),
      notes: String(r[10] ?? '').trim(),
      eventTag: String(r[11] ?? '').trim()
    }))
    .filter((t) => t.date && t.merchant);
}

function parseSignedPct(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val * 100;
  }
  const cleaned = String(val ?? '').replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseRateHistory(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      itemName: String(r[0] ?? '').trim(),
      itemType: String(r[1] ?? '').trim() || 'Bill',
      effectiveDate: parseSheetDate(r[2]),
      amount: parseNum(r[3]),
      delta: parseNum(r[4]),
      deltaPct: parseSignedPct(r[5]),
      eventType: String(r[6] ?? '').trim() || 'Monthly Bill',
      sourceLink: String(r[7] ?? '').trim(),
      notes: String(r[8] ?? '').trim()
    }))
    .filter((h) => h.itemName && h.effectiveDate);
}

function parseReceipts(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      date: parseSheetDate(r[0]),
      merchant: String(r[1] ?? '').trim(),
      category: String(r[2] ?? '').trim() || 'Other',
      total: parseNum(r[3]),
      paymentMethod: String(r[4] ?? '').trim(),
      itemsSummary: String(r[5] ?? '').trim(),
      source: String(r[6] ?? '').trim(),
      sourceLink: String(r[7] ?? '').trim(),
      eventTag: String(r[8] ?? '').trim()
    }))
    .filter((rc) => rc.date && rc.merchant && rc.total > 0);
}

function parseCardVault(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      cardName: String(r[0] ?? '').trim(),
      last4: String(r[1] ?? '').trim(),
      network: String(r[2] ?? '').trim(),
      encryptedPayload: String(r[3] ?? '').trim(),
      updatedAt: parseSheetDate(r[4])
    }))
    .filter((v) => v.cardName && v.encryptedPayload);
}

function parseCheckingLedger(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      date: parseSheetDate(r[0]),
      type: String(r[1] ?? '').trim() || 'ACH',
      description: String(r[2] ?? '').trim(),
      withdrawal: parseNum(r[3]),
      deposit: parseNum(r[4]),
      runningBalance: parseNum(r[5])
    }))
    .filter((tx) => /^\d{4}-\d{2}-\d{2}$/.test(tx.date) && tx.description);
}

function parseSheetTimestamp(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 20000 && val < 100000) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(val * 86400000);
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `${y}-${mo}-${day} ${hh}:${mm}`;
  }
  return String(val).trim();
}

function parseSyncLog(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      timestamp: parseSheetTimestamp(r[0]),
      periodLabel: String(r[1] ?? '').trim(),
      status: String(r[2] ?? '').trim() || 'Unread',
      headline: String(r[3] ?? '').trim(),
      highlights: String(r[4] ?? '').trim(),
      cashFlowNote: String(r[5] ?? '').trim(),
      safeToSpendNote: String(r[6] ?? '').trim(),
      readAt: parseSheetTimestamp(r[7])
    }))
    .filter((s) => s.timestamp && (s.headline || s.highlights));
}

// =============================================================================
// CHARLOTTE'S STANDALONE WORKBOOK PARSERS (ISOLATED CAD DATA)
// =============================================================================

function inferMomTaxCategory(provider, category, explicitVal) {
  const clean = String(explicitVal ?? '').trim();
  if (clean) return clean;
  const hay = `${provider} ${category}`.toLowerCase();
  if (hay.includes('pharmacy') || hay.includes('white')) return 'Medical — Pharmacy';
  if (hay.includes('home care') || hay.includes('saskatchewan health')) return 'Medical — Home Care';
  if (hay.includes('ambulance') || hay.includes('crestvue')) return 'Medical — Ambulance';
  if (hay.includes('rent') || hay.includes('franklin') || hay.includes('retirement')) return 'Retirement Residence';
  return 'Non-Deductible';
}

function parseMomSummary(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      provider: String(r[0] ?? '').trim(),
      category: String(r[1] ?? '').trim(),
      currency: String(r[2] ?? 'CAD').trim() || 'CAD',
      accountAndContact: String(r[3] ?? '').trim(),
      totalBilledCad: parseNum(r[4]),
      totalPaidCad: parseNum(r[5]),
      balanceDueCad: parseNum(r[6]),
      latestStatementDate: parseSheetDate(r[7]),
      paymentMethod: String(r[8] ?? '').trim(),
      statusNotes: String(r[9] ?? '').trim()
    }))
    .filter((p) => p.provider && p.provider.toUpperCase() !== 'TOTAL');
}

function parseMomBillsLedger(rows) {
  return rows
    .map((r, idx) => {
      const provider = String(r[0] ?? '').trim();
      const category = String(r[1] ?? '').trim();
      return {
        row: idx + 2,
        provider,
        category,
        accountOrRef: String(r[2] ?? '').trim(),
        billingPeriod: String(r[3] ?? '').trim(),
        statementDate: parseSheetDate(r[4]),
        billedCad: parseNum(r[5]),
        paymentDate: parseSheetDate(r[6]),
        paidCad: parseNum(r[7]),
        balanceCad: parseNum(r[8]),
        status: String(r[9] ?? '').trim(),
        notes: String(r[10] ?? '').trim(),
        source: String(r[11] ?? '').trim(),
        taxCategory: inferMomTaxCategory(provider, category, r[12])
      };
    })
    .filter((b) => b.provider && b.provider.toUpperCase() !== 'TOTAL');
}

function parseMomRentBreakdown(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      billingMonth: String(r[0] ?? '').trim(),
      statementDate: parseSheetDate(r[1]),
      baseRentCad: parseNum(r[2]),
      extraChargeCategory: String(r[3] ?? '').trim(),
      extraChargeDescription: String(r[4] ?? '').trim(),
      extraChargeCad: parseNum(r[5]),
      creditsAdjustmentsCad: parseNum(r[6]),
      salesTaxCad: parseNum(r[7]),
      totalBilledCad: parseNum(r[8]),
      paymentDate: parseSheetDate(r[9]),
      paidCad: parseNum(r[10]),
      balanceCad: parseNum(r[11]),
      status: String(r[12] ?? '').trim(),
      source: String(r[13] ?? '').trim()
    }))
    .filter((x) => x.billingMonth && x.billingMonth.toUpperCase() !== 'TOTAL');
}

function parseMomVettingLog(rows) {
  return rows
    .map((r, idx) => ({
      row: idx + 2,
      date: parseSheetDate(r[0]),
      senderName: String(r[1] ?? '').trim(),
      senderEmail: String(r[2] ?? '').trim(),
      subject: String(r[3] ?? '').trim(),
      riskLevel: String(r[4] ?? '').trim(),
      redFlags: String(r[5] ?? '').trim(),
      recommendedAction: String(r[6] ?? '').trim(),
      sourceLink: String(r[7] ?? '').trim()
    }))
    .filter((v) => v.date || v.subject);
}

function parseRetirementPortfolio(rows) {
  return rows
    .map((r, idx) => {
      const shares = parseNum(r[5]);
      const price = parseNum(r[6]);
      const rawBal = r[7] !== '' && r[7] !== undefined && r[7] !== null ? parseNum(r[7]) : shares * price;
      const rawTarget = parseNum(r[8]);
      const targetPct = rawTarget > 1 ? rawTarget / 100 : rawTarget;
      return {
        row: idx + 2,
        account: String(r[0] ?? '').trim(),
        ticker: String(r[1] ?? '').trim().toUpperCase(),
        name: String(r[2] ?? '').trim(),
        bucket: String(r[3] ?? '').trim(),
        tier: String(r[4] ?? '').trim(),
        shares,
        price,
        currentBalance: rawBal > 0 ? rawBal : shares * price,
        targetPct,
        floorAmount: parseNum(r[9]),
        notes: String(r[10] ?? '').trim()
      };
    })
    .filter((h) => h.ticker && h.ticker !== 'TOTAL');
}


// =============================================================================
// ANTHONY'S SHARED LINKS & WATCH QUEUE WORKBOOK PARSERS & WRITE-BACKS
// =============================================================================

export async function fetchAnthonySheetData(spreadsheetId, token, onUnauthorized) {
  const query = ANTHONY_SHEET_RANGES.map((r) => 'ranges=' + encodeURIComponent(r)).join('&');
  const url =
    'https://sheets.googleapis.com/v4/spreadsheets/' +
    encodeURIComponent(spreadsheetId) +
    '/values:batchGet?' +
    query +
    '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';

  const data = await sheetsFetch(url, token, {}, onUnauthorized);
  const vr = data.valueRanges || [];

  return {
    watchQueue: parseAnthonyWatchQueue(vr[0]?.values || []),
    cleanedLinks: parseAnthonyCleanedLinks(vr[1]?.values || []),
    sharedLinks: parseAnthonySharedLinks(vr[2]?.values || []),
    anthonySyncLog: parseAnthonySyncLog(vr[3]?.values || [])
  };
}

export async function markAnthonyWatchItem(spreadsheetId, token, rowNumber, watchedStatus, dateWatched, onUnauthorized) {
  const updates = [
    {
      range: `'Fun Watch Queue'!J${rowNumber}:K${rowNumber}`,
      values: [[watchedStatus, dateWatched || '']]
    }
  ];
  await batchUpdateCells(spreadsheetId, token, updates, onUnauthorized);
}

export async function promoteWatchItemToLinksArchive(spreadsheetId, token, item, onUnauthorized) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const rowValues = [
    todayIso,
    'Yes',
    'Video / Inspiration',
    item.mediaType || item.platform || 'YouTube',
    'Inspo / Just Sharing',
    item.title || 'Shared Video',
    item.url || '',
    'Anthony',
    item.mentionCount || 1,
    'Idea',
    '',
    ''
  ];
  await appendRow(
    spreadsheetId,
    token,
    "'Cleaned Links Archive'!B9:M",
    rowValues,
    onUnauthorized
  );
}

function findHeaderRowIndex(rows, matchFn) {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const r = rows[i] || [];
    const normalized = r.map((c) => String(c ?? '').trim().toLowerCase());
    if (matchFn(normalized)) return i;
  }
  return -1;
}

export function extractYouTubeVideoId(url) {
  const s = String(url ?? '').trim();
  if (!s) return '';
  const patterns = [
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/i,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/i,
    /[?&]v=([a-zA-Z0-9_-]{11})/i,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/i,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/i
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m && m[1]) return m[1];
  }
  return '';
}

function parseAnthonyWatchQueue(rows) {
  const headerIdx = findHeaderRowIndex(rows, (cols) =>
    cols.includes('date sent') && (cols.includes('platform') || cols.includes('link / url'))
  );
  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 8;
  const items = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const platform = String(r[1] ?? '').trim();
    const mediaType = String(r[2] ?? '').trim();
    const title = String(r[3] ?? '').trim();
    const url = String(r[5] ?? '').trim();
    if (!title && !url) continue;
    const rawVid = String(r[6] ?? '').trim();
    const videoId = /^[a-zA-Z0-9_-]{11}$/.test(rawVid) ? rawVid : extractYouTubeVideoId(url);
    const watchedStatus = String(r[8] ?? '').trim() || 'Unwatched';
    const isYouTube = /youtube/i.test(platform) || Boolean(videoId);
    const isShort = /short/i.test(mediaType) || /youtube\.com\/shorts\//i.test(url);
    items.push({
      row: i + 1, // 1-based Google Sheets row (range starts at B1)
      dateSent: parseSheetDate(r[0]),
      platform: platform || (isYouTube ? 'YouTube' : 'Other'),
      mediaType: mediaType || (isShort ? 'Short' : 'Video'),
      title: title || url,
      channel: String(r[4] ?? '').trim(),
      url,
      videoId,
      mentionCount: parseNum(r[7]) || 1,
      watchedStatus,
      isWatched: /^watched$/i.test(watchedStatus),
      dateWatched: parseSheetDate(r[9]),
      replyContext: String(r[10] ?? '').trim(),
      batch: String(r[11] ?? '').trim(),
      isYouTube,
      isShort
    });
  }
  return items;
}

function parseAnthonyCleanedLinks(rows) {
  const headerIdx = findHeaderRowIndex(rows, (cols) =>
    cols.includes('date logged') && cols.includes('actionable')
  );
  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 9;
  const items = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const title = String(r[5] ?? '').trim();
    const url = String(r[6] ?? '').trim();
    if (!title && !url) continue;
    items.push({
      row: i + 1,
      dateLogged: parseSheetDate(r[0]),
      actionable: String(r[1] ?? '').trim(),
      category: String(r[2] ?? '').trim() || 'Uncategorized',
      subTag: String(r[3] ?? '').trim(),
      intent: String(r[4] ?? '').trim() || 'Inspo / Just Sharing',
      title: title || url,
      url,
      sender: String(r[7] ?? '').trim() || 'Anthony',
      mentionCount: parseNum(r[8]) || 1,
      status: String(r[9] ?? '').trim() || 'Idea',
      currentPrice: formatSheetMoneyOrText(r[10]),
      targetPrice: formatSheetMoneyOrText(r[11]),
      notes: '',
      sourceTab: 'Cleaned Links Archive'
    });
  }
  return items;
}

function parseAnthonySharedLinks(rows) {
  const headerIdx = findHeaderRowIndex(rows, (cols) =>
    cols.includes('date logged') && cols.includes('category') && !cols.includes('actionable')
  );
  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 4;
  const items = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const title = String(r[4] ?? '').trim();
    const url = String(r[5] ?? '').trim();
    if (!title && !url) continue;
    items.push({
      row: i + 1,
      dateLogged: parseSheetDate(r[0]),
      actionable: 'Yes',
      category: String(r[1] ?? '').trim() || 'Uncategorized',
      subTag: String(r[2] ?? '').trim(),
      intent: String(r[3] ?? '').trim() || 'Inspo / Just Sharing',
      title: title || url,
      url,
      sender: String(r[6] ?? '').trim() || 'Anthony',
      mentionCount: parseNum(r[7]) || 1,
      status: String(r[8] ?? '').trim() || 'Idea',
      currentPrice: formatSheetMoneyOrText(r[9]),
      targetPrice: formatSheetMoneyOrText(r[10]),
      notes: String(r[11] ?? '').trim(),
      sourceTab: 'Shared Links Index'
    });
  }
  return items;
}

function parseAnthonySyncLog(rows) {
  const headerIdx = findHeaderRowIndex(rows, (cols) =>
    cols.includes('sync timestamp')
  );
  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 5;
  const items = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const timestamp = parseSheetTimestamp(r[0]);
    if (!timestamp) continue;
    items.push({
      row: i + 1,
      timestamp,
      windowCovered: String(r[1] ?? '').trim(),
      newLinksFound: parseNum(r[2]),
      duplicatesSkipped: parseNum(r[3]),
      actionableAdded: parseNum(r[4]),
      watchQueueAdded: parseNum(r[5]),
      status: String(r[6] ?? '').trim(),
      notes: String(r[7] ?? '').trim()
    });
  }
  return items;
}
