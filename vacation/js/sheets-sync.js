// Shared Google Sheets Live Sync for Virginia Holiday Trip (100% Sheet-Driven Content + Shared State)
(function () {
  const API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

  const ctx = {
    accessToken: null,
    userEmail: '',
    userName: '',
    userRole: 'owner',
    spreadsheetId: '',
    connected: false,
    syncing: false,
    lastSyncedAt: null
  };

  function nowStamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function formatMoney(n) {
    const val = Number(n) || 0;
    return '$' + val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function parseBool(v) {
    if (typeof v === 'boolean') return v;
    const s = String(v ?? '').trim().toUpperCase();
    return s === 'TRUE' || s === 'YES' || s === '1';
  }

  function parseNumber(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const cleaned = String(v ?? '').replace(/[$,\s]/g, '');
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }

  function parseOptionalCoord(v) {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }

  function parsePipeList(v) {
    const s = String(v ?? '').trim();
    if (!s) return [];
    return s.split('|').map((x) => x.trim()).filter(Boolean);
  }

  function parseSheetDate(val) {
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'number' && val > 20000 && val < 90000) {
      const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
      return utc.toISOString().slice(0, 10);
    }
    return String(val).trim();
  }

  async function apiFetch(url, options = {}) {
    if (!ctx.accessToken || !ctx.spreadsheetId) {
      throw new Error('Google Sheets session not active.');
    }
    const res = await fetch(url, {
      ...options,
      headers: {
        Authorization: 'Bearer ' + ctx.accessToken,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    if (res.status === 401) {
      try {
        window.parent.postMessage({ type: 'MYPFC_VACATION_AUTH_EXPIRED' }, window.location.origin);
      } catch (_) {}
      throw new Error('Google session expired.');
    }
    if (!res.ok) {
      let msg = `Sheets API error (${res.status})`;
      try {
        const body = await res.json();
        if (body?.error?.message) msg = body.error.message;
      } catch (_) {}
      throw new Error(msg);
    }
    return res.json();
  }

  async function fetchAll() {
    const ranges = [
      'Checklist!A2:G200',
      'Expenses!A2:F500',
      'Itinerary_State!A2:D20',
      'Days!A2:F50',
      'Essentials!A2:C50',
      'Schedule_Items!A2:AA200',
      'Nearby_Deals!A2:P200'
    ];
    const qs = ranges.map((r) => 'ranges=' + encodeURIComponent(r)).join('&');
    const url = `${API_BASE}/${encodeURIComponent(ctx.spreadsheetId)}/values:batchGet?${qs}&valueRenderOption=UNFORMATTED_VALUE`;
    const data = await apiFetch(url);
    const vr = data.valueRanges || [];

    const checklistRows = (vr[0]?.values || [])
      .map((r, idx) => ({
        row: idx + 2,
        id: String(r[0] || `td_row_${idx + 2}`).trim(),
        label: String(r[1] || '').trim(),
        sub: String(r[2] || '').trim(),
        done: parseBool(r[3]),
        linkOrPhone: String(r[4] || '').trim(),
        updatedBy: String(r[5] || '').trim(),
        updatedAt: parseSheetDate(r[6])
      }))
      .filter((x) => x.label);

    const expenseRows = (vr[1]?.values || [])
      .map((r, idx) => ({
        row: idx + 2,
        date: parseSheetDate(r[0]),
        item: String(r[1] || '').trim(),
        category: String(r[2] || 'Other').trim(),
        amount: parseNumber(r[3]),
        paidBy: String(r[4] || '').trim(),
        notes: String(r[5] || '').trim()
      }))
      .filter((x) => x.item || x.amount > 0);

    let sharedItinerary = null;
    let stateRow = 2;
    const stateRows = vr[2]?.values || [];
    for (let i = 0; i < stateRows.length; i++) {
      if (String(stateRows[i][0] || '').trim() === 'shared_state') {
        stateRow = i + 2;
        try {
          const parsed = JSON.parse(String(stateRows[i][1] || '{}'));
          if (parsed && typeof parsed === 'object') {
            sharedItinerary = {
              data: parsed,
              updatedBy: String(stateRows[i][2] || '').trim(),
              updatedAt: parseSheetDate(stateRows[i][3])
            };
          }
        } catch (_) {}
        break;
      }
    }

    const daysRows = (vr[3]?.values || [])
      .map((r) => ({
        id: parseSheetDate(r[0]),
        pillDay: String(r[1] || '').trim(),
        pillDate: String(r[2] || '').trim(),
        city: String(r[3] || '').trim(),
        title: String(r[4] || '').trim(),
        anchors: parsePipeList(r[5])
      }))
      .filter((d) => d.id && d.title);

    const essentialsRows = (vr[4]?.values || [])
      .map((r) => ({
        id: String(r[0] || '').trim(),
        label: String(r[1] || '').trim(),
        cost: parseNumber(r[2])
      }))
      .filter((e) => e.id && e.label);

    const scheduleRows = (vr[5]?.values || [])
      .map((r) => {
        const id = String(r[0] || '').trim();
        const dayId = parseSheetDate(r[1]);
        const title = String(r[4] || '').trim();
        if (!id || !dayId || !title) return null;

        const travelMode = String(r[13] || '').trim();
        const travelEta = String(r[14] || '').trim();
        const travelFrom = String(r[15] || '').trim();
        const travelOrigin = String(r[16] || '').trim();
        const travelDest = String(r[17] || '').trim();
        const travel = (travelMode && travelDest)
          ? { mode: travelMode, eta: travelEta, from: travelFrom, origin: travelOrigin, dest: travelDest }
          : null;

        const passLabel = String(r[24] || '').trim();
        const passUrl = String(r[25] || '').trim();
        const passDeal = (passLabel && passUrl) ? { label: passLabel, url: passUrl } : null;

        let addons = [];
        try {
          const parsedAddons = JSON.parse(String(r[26] || '[]'));
          if (Array.isArray(parsedAddons)) addons = parsedAddons;
        } catch (_) {}

        return {
          id,
          dayId,
          time: String(r[2] || '').trim(),
          fixedTime: parseBool(r[3]),
          title,
          notes: String(r[5] || '').trim(),
          baseCost: parseNumber(r[6]),
          anthonyPick: parseBool(r[7]),
          isWine: parseBool(r[8]),
          optionalStop: parseBool(r[9]),
          tag: String(r[10] || '').trim(),
          lat: parseOptionalCoord(r[11]),
          lng: parseOptionalCoord(r[12]),
          travel,
          url: String(r[18] || '').trim(),
          urlLabel: String(r[19] || '').trim(),
          phone: String(r[20] || '').trim(),
          videoUrl: String(r[21] || '').trim(),
          videoLabel: String(r[22] || '').trim(),
          images: parsePipeList(r[23]),
          passDeal,
          addons
        };
      })
      .filter(Boolean);

    const nearbyByDay = {};
    (vr[6]?.values || []).forEach((r) => {
      const id = String(r[0] || '').trim();
      const dayId = parseSheetDate(r[1]);
      const name = String(r[2] || '').trim();
      if (!id || !dayId || !name) return;
      if (!nearbyByDay[dayId]) nearbyByDay[dayId] = [];
      nearbyByDay[dayId].push({
        id,
        name,
        deal: String(r[3] || '').trim(),
        note: String(r[4] || '').trim(),
        isOptionalActivity: parseBool(r[5]),
        lat: parseOptionalCoord(r[6]),
        lng: parseOptionalCoord(r[7]),
        mode: String(r[8] || 'drive').trim(),
        eta: String(r[9] || '').trim(),
        from: String(r[10] || '').trim(),
        origin: String(r[11] || '').trim(),
        dest: String(r[12] || '').trim(),
        passUrl: String(r[13] || '').trim(),
        siteUrl: String(r[14] || '').trim(),
        images: parsePipeList(r[15])
      });
    });

    ctx.connected = true;
    ctx.lastSyncedAt = new Date();
    return {
      checklistRows,
      expenseRows,
      sharedItinerary,
      stateRow,
      daysRows,
      essentialsRows,
      scheduleRows,
      nearbyByDay
    };
  }

  async function updateChecklistDone(rowNumber, done) {
    if (!ctx.connected || !rowNumber) return;
    const url = `${API_BASE}/${encodeURIComponent(ctx.spreadsheetId)}/values:batchUpdate`;
    await apiFetch(url, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: `Checklist!D${rowNumber}`, values: [[Boolean(done)]] },
          { range: `Checklist!F${rowNumber}:G${rowNumber}`, values: [[ctx.userName || ctx.userEmail, nowStamp()]] }
        ]
      })
    });
  }

  async function appendChecklistItem({ id, label, sub, linkOrPhone }) {
    if (!ctx.connected) return null;
    const url = `${API_BASE}/${encodeURIComponent(ctx.spreadsheetId)}/values/${encodeURIComponent('Checklist!A:G')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    return apiFetch(url, {
      method: 'POST',
      body: JSON.stringify({
        values: [[id, label, sub || '', false, linkOrPhone || '', ctx.userName || ctx.userEmail, nowStamp()]]
      })
    });
  }

  async function appendExpense({ date, item, category, amount, paidBy, notes }) {
    if (!ctx.connected) return null;
    const url = `${API_BASE}/${encodeURIComponent(ctx.spreadsheetId)}/values/${encodeURIComponent('Expenses!A:F')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    return apiFetch(url, {
      method: 'POST',
      body: JSON.stringify({
        values: [[date, item, category, Number(amount) || 0, paidBy || ctx.userName || 'Michael', notes || '']]
      })
    });
  }

  let _itineraryTimer = null;
  function scheduleSaveItineraryState(statePayload, stateRow = 2) {
    if (!ctx.connected) return;
    clearTimeout(_itineraryTimer);
    _itineraryTimer = setTimeout(async () => {
      try {
        const url = `${API_BASE}/${encodeURIComponent(ctx.spreadsheetId)}/values:batchUpdate`;
        await apiFetch(url, {
          method: 'POST',
          body: JSON.stringify({
            valueInputOption: 'RAW',
            data: [
              {
                range: `Itinerary_State!A${stateRow}:D${stateRow}`,
                values: [['shared_state', JSON.stringify(statePayload), ctx.userName || ctx.userEmail, nowStamp()]]
              }
            ]
          })
        });
      } catch (err) {
        console.warn('Failed to sync itinerary state:', err);
      }
    }, 550);
  }

  window.VacationSheets = {
    ctx,
    formatMoney,
    fetchAll,
    updateChecklistDone,
    appendChecklistItem,
    appendExpense,
    scheduleSaveItineraryState
  };

  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    if (e.data && e.data.type === 'MYPFC_VACATION_AUTH') {
      ctx.accessToken = e.data.accessToken || null;
      ctx.userEmail = e.data.userEmail || '';
      ctx.userName = e.data.userName || e.data.userEmail || '';
      ctx.userRole = e.data.userRole || 'owner';
      ctx.spreadsheetId = e.data.spreadsheetId || '';
      if (typeof window.onVacationSheetsAuth === 'function') {
        window.onVacationSheetsAuth(Boolean(e.data.triggerSync), ctx.userRole);
      }
    }
  });

  // Notify parent MyPFC shell that the vacation iframe is ready for auth
  if (window.parent && window.parent !== window) {
    try {
      window.parent.postMessage({ type: 'MYPFC_VACATION_READY' }, window.location.origin);
    } catch (_) {}
  }
})();
