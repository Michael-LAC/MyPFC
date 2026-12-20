// Isolated module for Charlotte's (Mom's) CAD Finances & CRA Tax-Season Export.
// Reads exclusively from state.mom* (populated from MOM_SPREADSHEET_ID) and never
// touches Michael's personal USD bills, cards, checking balance, or Safe-to-Spend.

export function formatCad(num, showSign = false) {
  const n = Number(num) || 0;
  const abs = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (n < 0) return `-CA$${abs}`;
  return (showSign && n > 0 ? '+CA$' : 'CA$') + abs;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isMedicalTaxCategory(cat) {
  return /^medical/i.test(String(cat || '').trim());
}

export function getAvailableTaxYears(ledger) {
  const years = new Set();
  for (const row of ledger || []) {
    if (row.paidCad > 0 && /^\d{4}-\d{2}-\d{2}$/.test(row.paymentDate)) {
      years.add(row.paymentDate.slice(0, 4));
    }
  }
  const sorted = [...years].sort((a, b) => b.localeCompare(a));
  if (!sorted.length) {
    sorted.push(String(new Date().getFullYear()));
  }
  return sorted;
}

export function buildTaxExportDataset(ledger, taxYear, medicalOnly = true, selectedCategories = null) {
  const rows = (ledger || [])
    .filter((row) => {
      if (!(row.paidCad > 0)) return false;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.paymentDate)) return false;
      if (taxYear && row.paymentDate.slice(0, 4) !== String(taxYear)) return false;
      if (medicalOnly && !isMedicalTaxCategory(row.taxCategory)) return false;
      if (selectedCategories && selectedCategories.size > 0 && !selectedCategories.has(row.taxCategory)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));

  const undatedPaidCount = (ledger || []).filter(
    (row) => row.paidCad > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(row.paymentDate)
  ).length;

  const byCategoryMap = new Map();
  let grandTotalCad = 0;
  let medicalTotalCad = 0;

  for (const r of rows) {
    const cat = r.taxCategory || 'Non-Deductible';
    if (!byCategoryMap.has(cat)) {
      byCategoryMap.set(cat, { taxCategory: cat, count: 0, totalCad: 0, isMedical: isMedicalTaxCategory(cat) });
    }
    const bucket = byCategoryMap.get(cat);
    bucket.count += 1;
    bucket.totalCad += r.paidCad;
    grandTotalCad += r.paidCad;
    if (bucket.isMedical) medicalTotalCad += r.paidCad;
  }

  const byCategory = [...byCategoryMap.values()].sort((a, b) => b.totalCad - a.totalCad);

  return {
    taxYear: String(taxYear || ''),
    rows,
    byCategory,
    grandTotalCad,
    medicalTotalCad,
    undatedPaidCount
  };
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function buildTaxCsv(dataset) {
  const headers = [
    'Tax_Year',
    'Payment_Date',
    'Provider',
    'Tax_Category',
    'Account_Or_Ref',
    'Billing_Period',
    'Statement_Date',
    'Paid_CAD',
    'Status',
    'Notes',
    'Source'
  ];

  const lines = [headers.join(',')];
  for (const r of dataset.rows) {
    lines.push(
      [
        dataset.taxYear,
        r.paymentDate,
        r.provider,
        r.taxCategory,
        r.accountOrRef,
        r.billingPeriod,
        r.statementDate,
        r.paidCad.toFixed(2),
        r.status,
        r.notes,
        r.source
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  // UTF-8 BOM so Excel / Numbers opens em-dashes cleanly
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadMomTaxCsv(dataset) {
  const csv = buildTaxCsv(dataset);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Charlotte_Tax_Deductions_${dataset.taxYear || 'Export'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openMomTaxPrintView(dataset) {
  const win = window.open('', '_blank', 'width=960,height=780');
  if (!win) return false;

  const summaryRows = dataset.byCategory
    .map(
      (c) => `
      <tr>
        <td>${escapeHtml(c.taxCategory)}</td>
        <td style="text-align:center">${c.count}</td>
        <td style="text-align:right;font-family:monospace;font-weight:600">${formatCad(c.totalCad)}</td>
      </tr>
    `
    )
    .join('');

  const detailRows = dataset.rows
    .map(
      (r) => `
      <tr>
        <td style="font-family:monospace;white-space:nowrap">${escapeHtml(r.paymentDate)}</td>
        <td>${escapeHtml(r.provider)}</td>
        <td>${escapeHtml(r.taxCategory)}</td>
        <td>${escapeHtml(r.accountOrRef || r.billingPeriod || '—')}</td>
        <td style="text-align:right;font-family:monospace;font-weight:600">${formatCad(r.paidCad)}</td>
        <td style="font-size:11px;color:#475569">${escapeHtml(r.source || r.notes || '')}</td>
      </tr>
    `
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Charlotte — ${escapeHtml(dataset.taxYear)} CRA Tax Expense Summary (CAD)</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
    h1 { font-size: 20px; margin: 0 0 4px 0; }
    .sub { color: #475569; font-size: 12px; margin-bottom: 18px; }
    .kpi { display: inline-block; background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 10px 16px; margin-right: 12px; margin-bottom: 18px; }
    .kpi-label { font-size: 11px; color: #0f766e; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-val { font-size: 18px; font-weight: 700; color: #134e4a; font-family: monospace; }
    h2 { font-size: 14px; margin: 20px 0 8px 0; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-weight: 600; color: #334155; }
    .note { font-size: 11px; color: #475569; background: #f8fafc; border-left: 3px solid #0d9488; padding: 8px 12px; margin-top: 16px; }
    @media print { body { margin: 12px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;">
    <button onclick="window.print()" style="background:#0f766e;color:#fff;border:0;padding:8px 14px;border-radius:6px;font-weight:600;cursor:pointer;">Print / Save as PDF</button>
  </div>
  <h1>Charlotte — ${escapeHtml(dataset.taxYear)} Paid Expense Summary (CAD)</h1>
  <div class="sub">Source: Charlotte's Finances &amp; Inbox Vetting (Google Sheets) · Filtered by Payment Date per CRA medical expense rules · Generated ${new Date().toISOString().slice(0, 10)}</div>

  <div>
    <div class="kpi">
      <div class="kpi-label">Selected Total Paid (${escapeHtml(dataset.taxYear)})</div>
      <div class="kpi-val">${formatCad(dataset.grandTotalCad)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Medical Expenses Subtotal</div>
      <div class="kpi-val">${formatCad(dataset.medicalTotalCad)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Itemized Payments</div>
      <div class="kpi-val">${dataset.rows.length}</div>
    </div>
  </div>

  <h2>Category Totals</h2>
  <table>
    <thead>
      <tr><th>Tax Category</th><th style="text-align:center">Payments</th><th style="text-align:right">Total Paid (CAD)</th></tr>
    </thead>
    <tbody>
      ${summaryRows || '<tr><td colspan="3">No matching paid entries.</td></tr>'}
    </tbody>
  </table>

  <h2>Itemized Payments (Sorted by Payment Date)</h2>
  <table>
    <thead>
      <tr>
        <th>Payment Date</th>
        <th>Provider</th>
        <th>Tax Category</th>
        <th>Reference / Period</th>
        <th style="text-align:right">Paid (CAD)</th>
        <th>Source / Notes</th>
      </tr>
    </thead>
    <tbody>
      ${detailRows || '<tr><td colspan="6">No matching paid entries.</td></tr>'}
    </tbody>
  </table>

  <div class="note">
    Note: CRA Medical Expense Tax Credit claims are based on the date expenses were <strong>paid</strong> (not statement date) within a 12-month period ending in the tax year. Keep official pharmacy, home care, and ambulance receipts with this summary.
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

function extractCopyablePayee(paymentMethod) {
  const s = String(paymentMethod || '');
  const emailMatch = s.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) return { label: 'Copy e-Transfer email', value: emailMatch[0] };
  const quotedMatch = s.match(/"([^"]+)"/);
  if (quotedMatch) return { label: 'Copy payee name', value: quotedMatch[1] };
  return null;
}

function renderPendingView(state) {
  const summary = state.momSummary || [];
  const ledger = state.momBillsLedger || [];

  const pending = summary.filter((p) => p.balanceDueCad > 0.005);
  const settled = summary.filter((p) => p.balanceDueCad <= 0.005);

  if (!summary.length) {
    return `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
        No provider summary rows found in Charlotte's sheet yet. Click Refresh to sync.
      </div>
    `;
  }

  const pendingCards = pending
    .map((p) => {
      const copyable = extractCopyablePayee(p.paymentMethod);
      const isEtransfer = /e-transfer/i.test(p.paymentMethod);
      const isPreAuth = /pre-authorized/i.test(p.paymentMethod);
      const methodBadgeClass = isEtransfer
        ? 'bg-teal-500/15 text-teal-200 border-teal-500/30'
        : isPreAuth
        ? 'bg-sky-500/15 text-sky-200 border-sky-500/30'
        : 'bg-amber-500/15 text-amber-200 border-amber-500/30';
      const methodShort = isEtransfer
        ? 'Interac e-Transfer'
        : isPreAuth
        ? 'Pre-Authorized'
        : 'Online Banking Payee';

      const openEntries = ledger
        .filter((r) => r.provider === p.provider && /open|partial|scheduled|verify/i.test(r.status))
        .slice(-4)
        .reverse();

      const openRowsHtml = openEntries.length
        ? `
          <div class="pt-3 border-t border-slate-800/80 space-y-1.5">
            <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Recent Open / Pending Statements</p>
            <div class="space-y-1">
              ${openEntries
                .map(
                  (e) => `
                <div class="flex items-center justify-between gap-2 text-xs bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                  <div class="min-w-0">
                    <span class="font-mono text-slate-300">${escapeHtml(e.billingPeriod || e.statementDate || '—')}</span>
                    <span class="text-slate-500 mx-1">·</span>
                    <span class="text-slate-400 truncate">${escapeHtml(e.accountOrRef || e.status)}</span>
                  </div>
                  <div class="font-mono font-semibold text-amber-200 shrink-0">${formatCad(e.balanceCad || e.billedCad)}</div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        `
        : '';

      return `
        <div class="bg-slate-900 border border-teal-500/25 rounded-xl p-4 sm:p-5 space-y-3.5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm sm:text-base font-semibold text-white">${escapeHtml(p.provider)}</h3>
                <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">${escapeHtml(p.category)}</span>
                <span class="text-[11px] font-medium px-2 py-0.5 rounded-full border ${methodBadgeClass}">${methodShort}</span>
              </div>
              <p class="text-xs text-slate-400 mt-1">${escapeHtml(p.accountAndContact)}</p>
            </div>
            <div class="text-right shrink-0">
              <p class="text-[11px] uppercase tracking-wider text-slate-400">Open Balance</p>
              <p class="text-xl font-mono font-bold text-amber-300">${formatCad(p.balanceDueCad)}</p>
              <p class="text-[11px] text-slate-500">Latest stmt ${escapeHtml(p.latestStatementDate || '—')}</p>
            </div>
          </div>

          <div class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] uppercase tracking-wider text-teal-300/90 font-semibold">How to Pay</p>
              <p class="text-xs text-slate-200 mt-0.5">${escapeHtml(p.paymentMethod)}</p>
            </div>
            ${
              copyable
                ? `<button data-mom-copy="${escapeHtml(copyable.value)}" data-mom-copy-label="${escapeHtml(copyable.label)}" type="button" class="inline-flex items-center gap-1.5 text-xs font-medium bg-teal-500/15 hover:bg-teal-500/25 text-teal-200 border border-teal-500/30 px-2.5 py-1.5 rounded-lg transition shrink-0">
                    <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                    <span>${escapeHtml(copyable.label)}</span>
                  </button>`
                : ''
            }
          </div>

          ${p.statusNotes ? `<p class="text-xs text-slate-400 leading-relaxed">${escapeHtml(p.statusNotes)}</p>` : ''}
          ${openRowsHtml}
        </div>
      `;
    })
    .join('');

  const settledHtml = settled.length
    ? `
      <div class="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2">
        <p class="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
          <i data-lucide="check-circle-2" class="w-4 h-4"></i>
          <span>Settled / $0.00 Balance Providers (${settled.length})</span>
        </p>
        <div class="divide-y divide-slate-800/70">
          ${settled
            .map(
              (p) => `
            <div class="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span class="font-medium text-slate-200">${escapeHtml(p.provider)}</span>
                <span class="text-slate-500 ml-2">${escapeHtml(p.statusNotes || p.category)}</span>
              </div>
              <span class="font-mono text-emerald-300">${formatCad(0)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  return `<div class="space-y-4">${pendingCards}${settledHtml}</div>`;
}

function renderTaxExportView(state) {
  const ledger = state.momBillsLedger || [];
  const years = getAvailableTaxYears(ledger);
  const activeYear = state.momTaxYear && years.includes(state.momTaxYear) ? state.momTaxYear : years[0];
  state.momTaxYear = activeYear;

  const medicalOnly = state.momTaxMedicalOnly !== false;
  const dataset = buildTaxExportDataset(ledger, activeYear, medicalOnly);

  const yearPills = years
    .map((yr) => {
      const active = yr === activeYear;
      return `
        <button data-mom-tax-year="${escapeHtml(yr)}" type="button" class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
          active
            ? 'bg-teal-600 text-white border-teal-500'
            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
        }">${escapeHtml(yr)}</button>
      `;
    })
    .join('');

  const categoryRows = dataset.byCategory
    .map(
      (c) => `
      <tr class="hover:bg-slate-800/40 transition">
        <td class="py-2.5 px-4">
          <span class="font-medium text-white">${escapeHtml(c.taxCategory)}</span>
          ${
            c.isMedical
              ? '<span class="ml-2 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30">CRA Medical</span>'
              : ''
          }
        </td>
        <td class="py-2.5 px-4 text-center font-mono text-xs text-slate-300">${c.count}</td>
        <td class="py-2.5 px-4 text-right font-mono font-semibold text-teal-300">${formatCad(c.totalCad)}</td>
      </tr>
    `
    )
    .join('');

  const detailRows = dataset.rows
    .map(
      (r) => `
      <tr class="hover:bg-slate-800/40 transition">
        <td class="py-2.5 px-4 font-mono text-xs text-slate-200 whitespace-nowrap">${escapeHtml(r.paymentDate)}</td>
        <td class="py-2.5 px-4">
          <div class="font-medium text-white text-xs sm:text-sm">${escapeHtml(r.provider)}</div>
          <div class="text-[11px] text-slate-400">${escapeHtml(r.accountOrRef || r.billingPeriod || '')}</div>
        </td>
        <td class="py-2.5 px-4 hidden md:table-cell text-xs text-slate-300">${escapeHtml(r.taxCategory)}</td>
        <td class="py-2.5 px-4 text-right font-mono font-semibold text-white whitespace-nowrap">${formatCad(r.paidCad)}</td>
        <td class="py-2.5 px-4 hidden lg:table-cell text-xs text-slate-400">${escapeHtml(r.source || r.notes)}</td>
      </tr>
    `
    )
    .join('');

  return `
    <div class="space-y-4">
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="text-sm font-semibold text-white">CRA Tax-Season Medical &amp; Expense Export</h3>
            <p class="text-xs text-slate-400 mt-0.5">
              Grouped by <strong class="text-slate-200">Payment Date</strong> (CRA medical expense tax credit rules use date paid, not statement date).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="btn-mom-download-csv" type="button" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white px-3.5 py-2 rounded-lg transition">
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              <span>Download ${escapeHtml(activeYear)} CSV</span>
            </button>
            <button id="btn-mom-print-tax" type="button" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-lg transition">
              <i data-lucide="printer" class="w-3.5 h-3.5"></i>
              <span>Print / PDF Summary</span>
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs text-slate-400">Tax Year:</span>
            ${yearPills}
          </div>
          <label class="inline-flex items-center gap-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-lg cursor-pointer select-none">
            <input id="toggle-mom-medical-only" type="checkbox" ${medicalOnly ? 'checked' : ''} class="w-3.5 h-3.5 rounded accent-teal-500 cursor-pointer" />
            <span>Medical deductions only (Pharmacy, Home Care, Ambulance)</span>
          </label>
        </div>

        ${
          dataset.undatedPaidCount > 0
            ? `<p class="text-[11px] text-amber-300/90 bg-amber-950/40 border border-amber-800/50 rounded-lg px-3 py-2">
                Note: ${dataset.undatedPaidCount} historical paid row(s) in Mom_Bills_Ledger have no exact Payment_Date recorded (e.g. older SMS screenshot logs) and are excluded from year-specific CRA totals until dated.
              </p>`
            : ''
        }
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div class="px-4 sm:px-5 py-3 border-b border-slate-800 flex items-center justify-between">
          <h4 class="text-xs font-semibold uppercase tracking-wider text-slate-300">${escapeHtml(activeYear)} Category Subtotals</h4>
          <span class="text-sm font-mono font-bold text-teal-300">Total: ${formatCad(dataset.grandTotalCad)}</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm">
            <thead>
              <tr class="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-900/60">
                <th class="py-2.5 px-4">Tax Category</th>
                <th class="py-2.5 px-4 text-center">Payments</th>
                <th class="py-2.5 px-4 text-right">Total Paid (CAD)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              ${
                categoryRows ||
                '<tr><td colspan="3" class="py-6 px-4 text-center text-xs text-slate-400">No paid entries match this year and filter.</td></tr>'
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div class="px-4 sm:px-5 py-3 border-b border-slate-800 flex items-center justify-between">
          <h4 class="text-xs font-semibold uppercase tracking-wider text-slate-300">Itemized ${escapeHtml(activeYear)} Payments (${dataset.rows.length})</h4>
          <span class="text-xs text-slate-400">Sorted chronologically by Payment Date</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm">
            <thead>
              <tr class="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-900/60">
                <th class="py-2.5 px-4">Paid Date</th>
                <th class="py-2.5 px-4">Provider / Ref</th>
                <th class="py-2.5 px-4 hidden md:table-cell">Tax Category</th>
                <th class="py-2.5 px-4 text-right">Paid (CAD)</th>
                <th class="py-2.5 px-4 hidden lg:table-cell">Source</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              ${
                detailRows ||
                '<tr><td colspan="5" class="py-6 px-4 text-center text-xs text-slate-400">No itemized payments for this selection.</td></tr>'
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function renderLedgerAndRentView(state) {
  const ledger = state.momBillsLedger || [];
  const rent = state.momRentBreakdown || [];
  const providerFilter = state.momLedgerProvider || 'all';
  const statusFilter = state.momLedgerStatus || 'all';

  const providers = [...new Set(ledger.map((r) => r.provider))].sort();
  const filtered = ledger
    .filter((r) => {
      if (providerFilter !== 'all' && r.provider !== providerFilter) return false;
      if (statusFilter === 'open' && !/open|partial|scheduled|verify/i.test(r.status)) return false;
      if (statusFilter === 'paid' && !/^paid$/i.test(r.status)) return false;
      return true;
    })
    .slice()
    .reverse();

  const providerOptions = [
    `<option value="all"${providerFilter === 'all' ? ' selected' : ''}>All Providers</option>`,
    ...providers.map(
      (p) => `<option value="${escapeHtml(p)}"${providerFilter === p ? ' selected' : ''}>${escapeHtml(p)}</option>`
    )
  ].join('');

  const ledgerRows = filtered
    .map((r) => {
      const isOpen = /open|partial|scheduled|verify/i.test(r.status);
      const badge = isOpen
        ? 'bg-amber-500/15 text-amber-200 border-amber-500/30'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      return `
        <tr class="hover:bg-slate-800/40 transition">
          <td class="py-2.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">${escapeHtml(r.statementDate || r.billingPeriod || '—')}</td>
          <td class="py-2.5 px-4">
            <div class="font-medium text-white text-xs sm:text-sm">${escapeHtml(r.provider)}</div>
            <div class="text-[11px] text-slate-400">${escapeHtml(r.accountOrRef || r.billingPeriod)} · ${escapeHtml(r.taxCategory)}</div>
          </td>
          <td class="py-2.5 px-4 text-right font-mono text-xs text-slate-300 whitespace-nowrap">${formatCad(r.billedCad)}</td>
          <td class="py-2.5 px-4 text-right font-mono text-xs text-teal-300 whitespace-nowrap">${r.paidCad > 0 ? formatCad(r.paidCad) : '—'}</td>
          <td class="py-2.5 px-4 hidden md:table-cell font-mono text-xs text-slate-400 whitespace-nowrap">${escapeHtml(r.paymentDate || '—')}</td>
          <td class="py-2.5 px-4 text-right">
            <span class="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border ${badge}">${escapeHtml(r.status || '—')}</span>
          </td>
        </tr>
      `;
    })
    .join('');

  const rentRows = rent
    .slice()
    .reverse()
    .map(
      (x) => `
      <tr class="hover:bg-slate-800/40 transition">
        <td class="py-2.5 px-4 font-mono text-xs text-white whitespace-nowrap">${escapeHtml(x.billingMonth)}</td>
        <td class="py-2.5 px-4 text-right font-mono text-xs text-slate-300">${formatCad(x.baseRentCad)}</td>
        <td class="py-2.5 px-4 text-xs text-slate-300">
          ${escapeHtml(x.extraChargeCategory || 'None')}
          ${x.extraChargeDescription ? `<div class="text-[11px] text-slate-400">${escapeHtml(x.extraChargeDescription)}</div>` : ''}
        </td>
        <td class="py-2.5 px-4 text-right font-mono text-xs text-white font-semibold">${formatCad(x.totalBilledCad)}</td>
        <td class="py-2.5 px-4 text-right font-mono text-xs ${x.balanceCad > 0 ? 'text-amber-300' : 'text-emerald-300'}">${escapeHtml(x.status)}</td>
      </tr>
    `
    )
    .join('');

  return `
    <div class="space-y-5">
      <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div class="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 class="text-sm font-semibold text-white">Mom_Bills_Ledger (${filtered.length} rows)</h3>
          <div class="flex flex-wrap items-center gap-2">
            <select id="select-mom-ledger-provider" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-teal-500">
              ${providerOptions}
            </select>
            <select id="select-mom-ledger-status" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-teal-500">
              <option value="all"${statusFilter === 'all' ? ' selected' : ''}>All Statuses</option>
              <option value="open"${statusFilter === 'open' ? ' selected' : ''}>Open / Pending</option>
              <option value="paid"${statusFilter === 'paid' ? ' selected' : ''}>Paid Only</option>
            </select>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm">
            <thead>
              <tr class="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-900/60">
                <th class="py-2.5 px-4">Statement</th>
                <th class="py-2.5 px-4">Provider / Ref</th>
                <th class="py-2.5 px-4 text-right">Billed</th>
                <th class="py-2.5 px-4 text-right">Paid</th>
                <th class="py-2.5 px-4 hidden md:table-cell">Paid Date</th>
                <th class="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              ${ledgerRows || '<tr><td colspan="6" class="py-6 px-4 text-center text-xs text-slate-400">No ledger rows match this filter.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      ${
        rent.length
          ? `
        <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div class="px-4 sm:px-5 py-3.5 border-b border-slate-800">
            <h3 class="text-sm font-semibold text-white">The Franklin — Monthly Rent &amp; Extras Breakdown</h3>
            <p class="text-xs text-slate-400">Base rent plus guest meals, laundry, credits, and GST.</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-sm">
              <thead>
                <tr class="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-900/60">
                  <th class="py-2.5 px-4">Month</th>
                  <th class="py-2.5 px-4 text-right">Base Rent</th>
                  <th class="py-2.5 px-4">Extras / Credits</th>
                  <th class="py-2.5 px-4 text-right">Total</th>
                  <th class="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">${rentRows}</tbody>
            </table>
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;
}

export function renderMomTab(state) {
  const container = document.getElementById('mom-panel-root');
  if (!container) return;

  const sheetUrl = state.config?.MOM_SPREADSHEET_ID
    ? 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(state.config.MOM_SPREADSHEET_ID) + '/edit'
    : '#';

  const summary = state.momSummary || [];
  const ledger = state.momBillsLedger || [];
  const totalOpenCad = summary.reduce((s, p) => s + (p.balanceDueCad > 0 ? p.balanceDueCad : 0), 0);
  const pendingCount = summary.filter((p) => p.balanceDueCad > 0.005).length;

  const years = getAvailableTaxYears(ledger);
  const activeYear = state.momTaxYear && years.includes(state.momTaxYear) ? state.momTaxYear : years[0];
  const medDataset = buildTaxExportDataset(ledger, activeYear, true);

  const subView = state.momSubView || 'pending';

  const subTabBtn = (id, label, icon) => {
    const active = subView === id;
    return `
      <button data-mom-subview="${id}" type="button" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
        active ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
      }">
        <i data-lucide="${icon}" class="w-3.5 h-3.5"></i>
        <span>${label}</span>
      </button>
    `;
  };

  let bodyHtml = '';
  if (state.momLoading) {
    bodyHtml = `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center">
        <div class="inline-flex items-center gap-2.5 text-xs text-teal-200">
          <i data-lucide="loader-2" class="w-4 h-4 animate-spin text-teal-400"></i>
          <span>Loading Charlotte's standalone Google Sheet (CAD)...</span>
        </div>
      </div>
    `;
  } else if (state.momError) {
    bodyHtml = `
      <div class="bg-rose-950/50 border border-rose-800/70 rounded-xl p-4 text-xs text-rose-200 space-y-2">
        <p class="font-semibold">Could not load Charlotte's standalone Google Sheet</p>
        <p>${escapeHtml(state.momError)}</p>
      </div>
    `;
  } else if (subView === 'tax') {
    bodyHtml = renderTaxExportView(state);
  } else if (subView === 'ledger') {
    bodyHtml = renderLedgerAndRentView(state);
  } else {
    bodyHtml = renderPendingView(state);
  }

  container.innerHTML = `
    <div class="bg-teal-950/35 border border-teal-500/30 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-200 border border-teal-500/35">
              CAD · Isolated
            </span>
            <h2 class="text-sm sm:text-base font-semibold text-white">Charlotte's Finances &amp; Tax Deductions</h2>
          </div>
          <p class="text-xs text-slate-300/90">
            Connected directly to Charlotte's standalone Google Sheet — 100% isolated from your personal USD cash flow and Safe-to-Spend.
          </p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button id="btn-mom-sync" type="button" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-teal-200 border border-teal-500/30 px-3 py-1.5 rounded-lg transition">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
            <span>Refresh</span>
          </button>
          <a href="${sheetUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-lg transition">
            <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
            <span>Charlotte's Sheet</span>
          </a>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <p class="text-[11px] text-slate-400 font-medium">Total Pending / Open (CAD)</p>
          <p class="text-xl font-mono font-bold text-amber-300 mt-1">${formatCad(totalOpenCad)}</p>
          <p class="text-[11px] text-slate-500 mt-0.5">${pendingCount} provider${pendingCount === 1 ? '' : 's'} with open balance</p>
        </div>
        <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <p class="text-[11px] text-slate-400 font-medium">${escapeHtml(activeYear)} CRA Medical Paid</p>
          <p class="text-xl font-mono font-bold text-teal-300 mt-1">${formatCad(medDataset.medicalTotalCad)}</p>
          <p class="text-[11px] text-slate-500 mt-0.5">${medDataset.rows.length} dated payment${medDataset.rows.length === 1 ? '' : 's'} in ${escapeHtml(activeYear)}</p>
        </div>
        <div class="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <p class="text-[11px] text-slate-400 font-medium">Sync Status</p>
          <p class="text-sm font-semibold text-white mt-1.5">${escapeHtml(state.momLastSynced || 'Not synced yet')}</p>
          <p class="text-[11px] text-slate-500 mt-0.5">${ledger.length} ledger rows · CAD currency</p>
        </div>
      </div>

      <div class="inline-flex flex-wrap rounded-lg bg-slate-950 border border-slate-800 p-1 gap-1">
        ${subTabBtn('pending', 'Pending Bills', 'clock')}
        ${subTabBtn('tax', 'Tax-Season Export (CRA)', 'file-spreadsheet')}
        ${subTabBtn('ledger', 'Full Ledger & Rent', 'list')}
      </div>
    </div>

    ${bodyHtml}
  `;
}
