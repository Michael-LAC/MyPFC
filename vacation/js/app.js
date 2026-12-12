// Virginia Holiday Trip — State, Media Gallery, Theme, Role Privacy, Sheet Sync & Event Wiring

const THEME_STORAGE_KEY = 'va_holiday_theme_v1';
const THEME_USER_SET_KEY = 'va_holiday_theme_user_set_v1';

function createDefaultState() {
  const times = {};
  const addons = {};
  SCHEDULE_ITEMS.forEach(item => {
    times[item.id] = item.time;
    addons[item.id] = {};
    (item.addons || []).forEach(a => { addons[item.id][a.id] = Boolean(a.on); });
  });
  const todos = {};
  DEFAULT_TODOS.forEach(t => { todos[t.id] = Boolean(t.done); });
  return {
    dayIdx: 1,
    times,
    addons,
    breakfastOk: {},
    todos,
    nearbyOpen: { '2026-12-16': true },
    selectedNearby: {},
    excludedStops: {},
    mapStyle: 'dark',
    focusRichmond: true,
    previewNearby: false
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.times && parsed.addons && parsed.todos) {
        parsed.nearbyOpen = parsed.nearbyOpen || {};
        parsed.selectedNearby = parsed.selectedNearby || {};
        parsed.excludedStops = parsed.excludedStops || {};
        parsed.mapStyle = parsed.mapStyle || 'dark';
        if (typeof parsed.focusRichmond !== 'boolean') parsed.focusRichmond = true;
        if (typeof parsed.previewNearby !== 'boolean') parsed.previewNearby = false;
        return parsed;
      }
    }
  } catch (e) {}
  return createDefaultState();
}

let state = loadState();
let currentUserRole = 'owner'; // 'owner' (Michael) | 'vacation' (Anthony)
let currentTheme = 'dark';
let liveChecklist = null;
let liveExpenses = [];
let liveStateRow = 2;
let suppressRemoteSync = false;

function isPriceHidden() {
  return currentUserRole === 'vacation';
}

function applyTheme(theme, userTriggered = false) {
  currentTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', currentTheme);
  if (userTriggered) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
      localStorage.setItem(THEME_USER_SET_KEY, '1');
    } catch (_) {}
    state.mapStyle = currentTheme === 'light' ? 'streets' : 'dark';
  }
  const iconEl = document.getElementById('themeToggleIcon');
  const labelEl = document.getElementById('themeToggleLabel');
  if (iconEl) {
    iconEl.setAttribute('data-lucide', currentTheme === 'light' ? 'moon' : 'sun');
  }
  if (labelEl) {
    labelEl.textContent = currentTheme === 'light' ? 'Dark' : 'Light';
  }
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'MYPFC_VACATION_THEME', theme: currentTheme }, window.location.origin);
    }
  } catch (_) {}
  if (window.lucide) window.lucide.createIcons();
}

function initSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      applyTheme(saved, false);
      return;
    }
  } catch (_) {}
  applyTheme('dark', false);
}

function applyRoleVisibility() {
  const hide = isPriceHidden();
  const openBudgetBtn = document.getElementById('openBudgetBtn');
  const budgetBarWrap = document.getElementById('budgetBarWrap');
  const dockBudgetBtn = document.getElementById('dockBudgetBtn');
  const bottomDockGrid = document.getElementById('bottomDockGrid');

  if (openBudgetBtn) openBudgetBtn.classList.toggle('hidden', hide);
  if (budgetBarWrap) budgetBarWrap.classList.toggle('hidden', hide);
  if (dockBudgetBtn) dockBudgetBtn.classList.toggle('hidden', hide);
  if (bottomDockGrid) {
    bottomDockGrid.classList.toggle('grid-cols-2', hide);
    bottomDockGrid.classList.toggle('grid-cols-3', !hide);
  }
  if (hide) {
    const budgetSheetEl = document.getElementById('budgetSheet');
    if (budgetSheetEl) budgetSheetEl.classList.add('hidden');
  }
}

function getSharedItineraryPayload() {
  return {
    times: state.times || {},
    addons: state.addons || {},
    breakfastOk: state.breakfastOk || {},
    selectedNearby: state.selectedNearby || {},
    excludedStops: state.excludedStops || {}
  };
}

function saveState(syncToSheet = true) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  if (syncToSheet && !suppressRemoteSync && window.VacationSheets?.ctx?.connected) {
    window.VacationSheets.scheduleSaveItineraryState(getSharedItineraryPayload(), liveStateRow);
  }
}

function getAllTodos() {
  if (Array.isArray(liveChecklist) && liveChecklist.length > 0) {
    return liveChecklist.map((item) => {
      const lp = item.linkOrPhone || '';
      const isUrl = /^https?:\/\//i.test(lp);
      return {
        row: item.row,
        id: item.id,
        label: item.label,
        sub: item.sub,
        done: Boolean(item.done),
        url: isUrl ? lp : '',
        phone: !isUrl && lp ? lp : '',
        updatedBy: item.updatedBy,
        updatedAt: item.updatedAt
      };
    });
  }
  return DEFAULT_TODOS.map((t) => ({
    ...t,
    row: null,
    done: Boolean(state.todos[t.id])
  }));
}

function hydrateContentFromSheet(res) {
  if (Array.isArray(res.daysRows) && res.daysRows.length > 0) {
    DAYS.splice(0, DAYS.length, ...res.daysRows);
    if (state.dayIdx >= DAYS.length) state.dayIdx = 0;
  }
  if (Array.isArray(res.essentialsRows) && res.essentialsRows.length > 0) {
    ESSENTIALS.splice(0, ESSENTIALS.length, ...res.essentialsRows);
  }
  if (Array.isArray(res.scheduleRows) && res.scheduleRows.length > 0) {
    SCHEDULE_ITEMS.splice(0, SCHEDULE_ITEMS.length, ...res.scheduleRows);
    // Ensure new items added in the Sheet have default time/addon entries
    SCHEDULE_ITEMS.forEach((item) => {
      if (!state.times[item.id]) state.times[item.id] = item.time;
      if (!state.addons[item.id]) state.addons[item.id] = {};
      (item.addons || []).forEach((a) => {
        if (typeof state.addons[item.id][a.id] !== 'boolean') {
          state.addons[item.id][a.id] = Boolean(a.on);
        }
      });
    });
  }
  if (res.nearbyByDay && Object.keys(res.nearbyByDay).length > 0) {
    Object.keys(NEARBY_DEALS).forEach((k) => { delete NEARBY_DEALS[k]; });
    Object.keys(res.nearbyByDay).forEach((dayId) => {
      NEARBY_DEALS[dayId] = res.nearbyByDay[dayId];
    });
  }
}

async function syncFromVacationSheet(showFeedback = false) {
  if (!window.VacationSheets || !window.VacationSheets.ctx.accessToken) return;
  try {
    const res = await window.VacationSheets.fetchAll();
    liveChecklist = res.checklistRows;
    liveExpenses = res.expenseRows || [];
    liveStateRow = res.stateRow || 2;

    suppressRemoteSync = true;
    hydrateContentFromSheet(res);

    if (Array.isArray(liveChecklist)) {
      liveChecklist.forEach((item) => {
        state.todos[item.id] = Boolean(item.done);
      });
    }
    if (res.sharedItinerary && res.sharedItinerary.data) {
      const d = res.sharedItinerary.data;
      if (d.times && typeof d.times === 'object') state.times = { ...state.times, ...d.times };
      if (d.addons && typeof d.addons === 'object') {
        Object.keys(d.addons).forEach((k) => {
          state.addons[k] = { ...(state.addons[k] || {}), ...d.addons[k] };
        });
      }
      if (d.breakfastOk && typeof d.breakfastOk === 'object') state.breakfastOk = { ...d.breakfastOk };
      if (d.selectedNearby && typeof d.selectedNearby === 'object') state.selectedNearby = { ...d.selectedNearby };
      if (d.excludedStops && typeof d.excludedStops === 'object') state.excludedStops = { ...d.excludedStops };
    }
    renderAll();
    if (!document.getElementById('todoSheet').classList.contains('hidden')) renderTodoSheet();
    if (!isPriceHidden() && !document.getElementById('budgetSheet').classList.contains('hidden')) renderBudgetSheet();
    suppressRemoteSync = false;
    if (showFeedback) showToast('Synced shared trip Sheet ✓');
  } catch (err) {
    suppressRemoteSync = false;
    console.warn('Vacation Sheet sync error:', err);
    if (showFeedback) showToast('Sync failed: ' + (err.message || 'Check connection'));
  }
}

window.onVacationSheetsAuth = function (triggerSync, role) {
  currentUserRole = role || 'owner';
  applyRoleVisibility();

  // Role-based default theme unless user manually toggled before
  let userHasSetTheme = false;
  try { userHasSetTheme = localStorage.getItem(THEME_USER_SET_KEY) === '1'; } catch (_) {}
  if (!userHasSetTheme) {
    const defaultTheme = currentUserRole === 'vacation' ? 'light' : 'dark';
    applyTheme(defaultTheme, false);
    state.mapStyle = defaultTheme === 'light' ? 'streets' : 'dark';
  } else {
    applyTheme(currentTheme, false);
  }

  renderAll();
  if (triggerSync) syncFromVacationSheet(true);
};

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmt(n) { return '$' + Math.round(Number(n) || 0).toLocaleString(); }

function isStopIncluded(itemId) {
  return !(state.excludedStops && state.excludedStops[itemId]);
}

function getItemCost(item) {
  if (!isStopIncluded(item.id)) return 0;
  let c = item.baseCost || 0;
  (item.addons || []).forEach(a => {
    if (state.addons[item.id] && state.addons[item.id][a.id]) c += a.cost;
  });
  return c;
}

function getTotals() {
  const stops = SCHEDULE_ITEMS.reduce((sum, it) => sum + getItemCost(it), 0);
  const ess = ESSENTIALS.reduce((sum, e) => sum + e.cost, 0);
  return { stops, ess, total: stops + ess };
}

function getTagStyle(tag) {
  if (tag.startsWith('✓')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30';
  if (tag === 'Book Online') return 'bg-amber-500/15 text-amber-300 border-amber-400/25';
  if (tag === 'Call to Book') return 'bg-rose-500/15 text-rose-300 border-rose-400/25';
  if (tag === 'Reminder' || tag === 'Departure') return 'bg-sky-500/15 text-sky-300 border-sky-400/25';
  return 'bg-white/5 text-zinc-400 border-white/10';
}

// ============================================================================
// MEDIA HELPERS & SWIPEABLE PHOTO / VIDEO GALLERY LIGHTBOX
// ============================================================================

function getYouTubeId(url) {
  if (!url) return '';
  const m = String(url).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

function getItemMedia(item) {
  const slides = [];
  const ytId = getYouTubeId(item.videoUrl);
  if (ytId) {
    slides.push({
      type: 'video',
      videoId: ytId,
      url: item.videoUrl,
      thumb: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
      caption: item.videoLabel || `${item.title} — Video Tour`
    });
  }
  (item.images || []).forEach((imgUrl, idx) => {
    if (!imgUrl) return;
    slides.push({
      type: 'image',
      url: imgUrl,
      thumb: imgUrl,
      caption: `${item.title}${item.images.length > 1 ? ` — Photo ${idx + 1} of ${item.images.length}` : ''}`
    });
  });
  return slides;
}

function renderCardMedia(item) {
  const media = getItemMedia(item);
  if (!media.length) return '';

  const lead = media[0];
  const hasVideo = media.some((m) => m.type === 'video');
  const photoCount = media.filter((m) => m.type === 'image').length;

  let badgeText = '';
  if (hasVideo && photoCount > 0) {
    badgeText = `Video + ${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}`;
  } else if (hasVideo) {
    badgeText = 'Video Tour';
  } else {
    badgeText = `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}`;
  }

  const thumbsHtml = media.length > 1 ? `
    <div class="mt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
      ${media.map((m, idx) => `
        <button type="button" data-open-gallery="${escapeHtml(item.id)}" data-gallery-idx="${idx}"
          class="media-thumb-btn" aria-label="View ${m.type === 'video' ? 'video' : 'photo ' + (idx + 1)}">
          <img src="${escapeHtml(m.thumb)}" alt="" loading="lazy" />
          ${m.type === 'video' ? `
            <span class="absolute inset-0 flex items-center justify-center bg-black/45">
              <i data-lucide="play" class="w-3.5 h-3.5 text-white fill-white"></i>
            </span>
          ` : ''}
        </button>
      `).join('')}
    </div>
  ` : '';

  return `
    <div class="mb-3">
      <div role="button" tabindex="0" data-open-gallery="${escapeHtml(item.id)}" data-gallery-idx="0"
        class="media-hero group" aria-label="Open photo and video gallery for ${escapeHtml(item.title)}">
        <img src="${escapeHtml(lead.thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" />
        <div class="media-hero-gradient"></div>
        ${lead.type === 'video' ? `
          <div class="absolute inset-0 flex items-center justify-center">
            <span class="w-12 h-12 rounded-full bg-black/65 group-hover:bg-emerald-500 border-2 border-white/85 flex items-center justify-center shadow-xl transition">
              <i data-lucide="play" class="w-5 h-5 text-white fill-white ml-0.5"></i>
            </span>
          </div>
        ` : ''}
        <div class="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-sm border border-white/20 text-[11px] font-bold text-white">
          <i data-lucide="${hasVideo ? 'clapperboard' : 'images'}" class="w-3.5 h-3.5 text-emerald-300"></i>
          <span>${escapeHtml(badgeText)}</span>
        </div>
      </div>
      ${thumbsHtml}
    </div>
  `;
}

let galleryState = { itemTitle: '', slides: [], index: 0 };

function openMediaGallery(itemId, startIdx = 0) {
  const item = SCHEDULE_ITEMS.find((x) => x.id === itemId);
  if (!item) return;
  const slides = getItemMedia(item);
  if (!slides.length) return;
  galleryState = {
    itemTitle: item.title,
    slides,
    index: Math.max(0, Math.min(slides.length - 1, Number(startIdx) || 0))
  };
  document.getElementById('mediaGalleryModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  renderGallerySlide();
}

function closeMediaGallery() {
  const modal = document.getElementById('mediaGalleryModal');
  modal.classList.add('hidden');
  document.getElementById('gallerySlideContent').innerHTML = ''; // stops video audio immediately
  document.body.style.overflow = '';
}

function stepGallery(delta) {
  if (!galleryState.slides.length) return;
  const next = galleryState.index + delta;
  if (next < 0 || next >= galleryState.slides.length) return;
  galleryState.index = next;
  renderGallerySlide();
}

function renderGallerySlide() {
  const { itemTitle, slides, index } = galleryState;
  const slide = slides[index];
  if (!slide) return;

  document.getElementById('galleryTitle').textContent = itemTitle;
  document.getElementById('galleryCounter').textContent = `${index + 1} / ${slides.length} · Swipe or tap arrows`;
  document.getElementById('galleryCaption').textContent = slide.caption || itemTitle;

  const extLink = document.getElementById('galleryExternalLink');
  if (slide.type === 'video' && slide.url) {
    extLink.href = slide.url;
    extLink.classList.remove('hidden');
  } else {
    extLink.classList.add('hidden');
  }

  const contentEl = document.getElementById('gallerySlideContent');
  if (slide.type === 'video') {
    contentEl.innerHTML = `
      <div class="w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl">
        <iframe
          src="https://www.youtube.com/embed/${encodeURIComponent(slide.videoId)}?rel=0&playsinline=1"
          title="${escapeHtml(slide.caption)}"
          class="w-full h-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen
        ></iframe>
      </div>
    `;
  } else {
    contentEl.innerHTML = `
      <img src="${escapeHtml(slide.url)}" alt="${escapeHtml(slide.caption)}"
        class="max-h-[68vh] max-w-full w-auto rounded-2xl object-contain shadow-2xl border border-white/10" />
    `;
  }

  document.getElementById('galleryPrevBtn').classList.toggle('hidden', index === 0);
  document.getElementById('galleryNextBtn').classList.toggle('hidden', index === slides.length - 1);

  const strip = document.getElementById('galleryThumbStrip');
  if (slides.length > 1) {
    strip.innerHTML = slides.map((s, i) => `
      <button type="button" data-gallery-jump="${i}"
        class="relative w-14 h-10 rounded-lg overflow-hidden shrink-0 border-2 transition ${i === index ? 'border-emerald-400 scale-105' : 'border-white/20 opacity-60 hover:opacity-100'}">
        <img src="${escapeHtml(s.thumb)}" alt="" class="w-full h-full object-cover" />
        ${s.type === 'video' ? `<span class="absolute inset-0 flex items-center justify-center bg-black/45"><i data-lucide="play" class="w-3.5 h-3.5 text-white fill-white"></i></span>` : ''}
      </button>
    `).join('');
  } else {
    strip.innerHTML = '';
  }
  if (window.lucide) window.lucide.createIcons();
}

// ============================================================================
// MAIN RENDERING
// ============================================================================

function renderHeader() {
  applyRoleVisibility();

  if (!isPriceHidden()) {
    const { total } = getTotals();
    const rem = BUDGET_CAP - total;
    const pct = Math.min(100, Math.round((total / BUDGET_CAP) * 100));

    document.getElementById('headerTotalText').textContent = fmt(total);
    const pill = document.getElementById('headerCushionPill');
    const bar = document.getElementById('budgetBar');

    if (rem < 0) {
      pill.textContent = `${fmt(Math.abs(rem))} over`;
      pill.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-500/25 text-rose-300';
      bar.className = 'h-full rounded-full bg-rose-500 transition-all duration-300';
    } else {
      pill.textContent = `${fmt(rem)} left`;
      pill.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300';
      bar.className = 'h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-300';
    }
    bar.style.width = `${pct}%`;
  }

  const allTodos = getAllTodos();
  const doneCount = allTodos.filter(t => t.done).length;
  document.getElementById('todoProgressBadge').textContent = `${doneCount}/${allTodos.length}`;

  const strip = document.getElementById('dayStrip');
  strip.innerHTML = DAYS.map((d, idx) => {
    const active = idx === state.dayIdx;
    const dayItems = SCHEDULE_ITEMS.filter(it => it.dayId === d.id);
    const hasStar = dayItems.some(it => it.anthonyPick);
    const hasWine = dayItems.some(it => it.isWine);
    return `
      <button type="button" data-day-idx="${idx}"
        class="day-pill shrink-0 flex flex-col items-center justify-center min-w-[52px] py-1.5 px-2 rounded-xl border transition ${active ? 'bg-emerald-500 text-[#071a13] border-emerald-400 shadow-lg shadow-emerald-500/20 font-extrabold' : 'bg-white/[0.03] text-zinc-400 border-transparent hover:bg-white/[0.07] hover:text-zinc-200 font-medium'}">
        <span class="text-[10px] uppercase tracking-wider ${active ? 'opacity-90' : 'opacity-75'}">${escapeHtml(d.pillDay)}</span>
        <span class="text-sm leading-tight font-bold">${escapeHtml(d.pillDate)}</span>
        <span class="flex items-center gap-1 mt-0.5 h-1.5">
          ${hasStar ? `<span class="w-1.5 h-1.5 rounded-full ${active ? 'bg-[#071a13]' : 'bg-amber-400'}"></span>` : ''}
          ${hasWine ? `<span class="w-1.5 h-1.5 rounded-full ${active ? 'bg-[#071a13]/70' : 'bg-rose-400'}"></span>` : ''}
        </span>
      </button>
    `;
  }).join('');

  const activeEl = strip.querySelector(`[data-day-idx="${state.dayIdx}"]`);
  if (activeEl) activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });

  document.getElementById('prevDayBtn').disabled = state.dayIdx === 0;
  document.getElementById('nextDayBtn').disabled = state.dayIdx === DAYS.length - 1;
}

function renderTravelBanner(travel) {
  if (!travel) return '';
  const dirLink = mapsDirUrl(travel.origin, travel.dest, travel.mode);
  if (travel.mode === 'walk') {
    return `
      <div class="mb-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-400/20 text-xs">
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="footprints" class="w-3.5 h-3.5 text-emerald-300 shrink-0"></i>
          <span class="text-emerald-200 font-semibold truncate">Walk ${escapeHtml(travel.eta)} <span class="text-emerald-300/70 font-normal">from ${escapeHtml(travel.from)}</span></span>
        </div>
        <a href="${escapeHtml(dirLink)}" target="_blank" rel="noopener noreferrer"
          class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[11px] font-bold transition">
          <i data-lucide="map-pin" class="w-3 h-3"></i>
          <span>Map</span>
        </a>
      </div>
    `;
  }
  if (travel.mode === 'onsite') {
    return `
      <div class="mb-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-teal-500/10 border border-teal-400/20 text-xs">
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="footprints" class="w-3.5 h-3.5 text-teal-300 shrink-0"></i>
          <span class="text-teal-200 font-semibold truncate">${escapeHtml(travel.eta)}</span>
        </div>
        <a href="${escapeHtml(dirLink)}" target="_blank" rel="noopener noreferrer"
          class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 text-[11px] font-bold transition">
          <i data-lucide="map-pin" class="w-3 h-3"></i>
          <span>Map</span>
        </a>
      </div>
    `;
  }
  return `
    <div class="mb-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-400/20 text-xs">
      <div class="flex items-center gap-2 min-w-0">
        <i data-lucide="car" class="w-3.5 h-3.5 text-sky-300 shrink-0"></i>
        <span class="text-sky-200 font-semibold truncate">Drive ${escapeHtml(travel.eta)} <span class="text-sky-300/70 font-normal">from ${escapeHtml(travel.from)}</span></span>
      </div>
      <a href="${escapeHtml(dirLink)}" target="_blank" rel="noopener noreferrer"
        class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[11px] font-bold transition">
        <i data-lucide="navigation" class="w-3 h-3"></i>
        <span>Directions</span>
      </a>
    </div>
  `;
}

function renderDay() {
  const day = DAYS[state.dayIdx];
  if (!day) return;
  const items = SCHEDULE_ITEMS.filter(it => it.dayId === day.id);
  const dayTotal = items.reduce((s, it) => s + getItemCost(it), 0);
  const hasWine = items.some(it => it.isWine);
  const hidePrice = isPriceHidden();

  document.getElementById('dayOverview').innerHTML = `
    <div class="glass-card rounded-2xl p-4 space-y-2.5">
      <div class="flex items-start justify-between gap-3">
        <div>
          <span class="text-[11px] font-bold uppercase tracking-widest text-emerald-400">${escapeHtml(day.city)}</span>
          <h2 class="text-lg font-extrabold text-white leading-snug mt-0.5">${escapeHtml(day.pillDay)}, Dec ${escapeHtml(day.pillDate)} — ${escapeHtml(day.title)}</h2>
        </div>
        ${hidePrice ? '' : `
          <div class="text-right shrink-0 bg-white/5 border border-white/10 rounded-xl px-2.5 py-1.5">
            <span class="block text-[9px] uppercase tracking-wider text-zinc-400 font-semibold">Day Est</span>
            <span class="text-sm font-extrabold ${dayTotal === 0 ? 'text-emerald-400' : 'text-white'}">${dayTotal === 0 ? 'Free' : fmt(dayTotal)}</span>
          </div>
        `}
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${(day.anchors || []).map(a => `<span class="text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07] text-zinc-300 font-medium">${escapeHtml(a)}</span>`).join('')}
      </div>
    </div>
  `;

  const bBanner = document.getElementById('breakfastBanner');
  if (hasWine) {
    const checked = Boolean(state.breakfastOk[day.id]);
    bBanner.classList.remove('hidden');
    bBanner.innerHTML = `
      <label class="flex items-center gap-3 p-3 rounded-2xl border cursor-pointer transition ${checked ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-200' : 'bg-amber-500/10 border-amber-400/25 text-amber-200'}">
        <input type="checkbox" id="breakfastCheck" class="w-4 h-4 rounded accent-emerald-400 shrink-0" ${checked ? 'checked' : ''} />
        <div class="text-xs leading-snug">
          <strong class="block">${checked ? 'Winery-Day Breakfast Planned ✓' : 'Winery-Day Breakfast Rule for Anthony'}</strong>
          <span class="opacity-80">${checked ? 'Ready for wine today!' : 'Cook breakfast at Manor Club before heading out for wine.'}</span>
        </div>
      </label>
    `;
  } else {
    bBanner.classList.add('hidden');
    bBanner.innerHTML = '';
  }

  const container = document.getElementById('timelineContainer');
  container.classList.remove('day-fade');
  void container.offsetWidth;
  container.classList.add('day-fade');

  container.innerHTML = items.map(item => {
    const timeStr = state.times[item.id] || item.time;
    const cost = getItemCost(item);
    const mediaHtml = renderCardMedia(item);
    const hasEmbedVideo = Boolean(getYouTubeId(item.videoUrl));

    const passDealHtml = item.passDeal ? `
      <a href="${escapeHtml(item.passDeal.url)}" target="_blank" rel="noopener noreferrer"
        class="mt-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-400/10 hover:bg-amber-400/18 border border-amber-400/25 text-xs transition group">
        <span class="flex items-center gap-2 min-w-0">
          <i data-lucide="ticket" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
          <span class="text-amber-200 font-semibold leading-snug">${escapeHtml(item.passDeal.label)}</span>
        </span>
        <i data-lucide="external-link" class="w-3 h-3 text-amber-300/80 group-hover:text-amber-200 shrink-0"></i>
      </a>
    ` : '';

    const addonsHtml = (item.addons && item.addons.length > 0) ? `
      <div class="mt-3 pt-2.5 border-t border-white/[0.07] space-y-1.5">
        ${item.addons.map(a => {
          const on = Boolean(state.addons[item.id] && state.addons[item.id][a.id]);
          return `
            <label class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition ${on ? 'bg-emerald-500/10 border-emerald-400/25 text-zinc-100 font-medium' : 'bg-white/[0.02] border-white/[0.06] text-zinc-400'}">
              <span class="flex items-center gap-2 min-w-0">
                <input type="checkbox" data-item-id="${escapeHtml(item.id)}" data-addon-id="${escapeHtml(a.id)}" class="addon-toggle w-4 h-4 rounded accent-emerald-400 shrink-0" ${on ? 'checked' : ''} />
                <span class="truncate">${escapeHtml(a.label)}</span>
              </span>
              ${hidePrice ? '' : `<span class="shrink-0 font-bold ${on ? 'text-emerald-300' : 'text-zinc-500'}">+${fmt(a.cost)}</span>`}
            </label>
          `;
        }).join('')}
      </div>
    ` : '';

    const hasActionLinks = item.url || item.videoUrl || item.phone;
    const linksHtml = hasActionLinks ? `
      <div class="mt-3 pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center gap-2 text-xs">
        ${item.videoUrl ? (hasEmbedVideo ? `
          <button type="button" data-open-gallery="${escapeHtml(item.id)}" data-gallery-idx="0"
            class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 font-semibold text-rose-200 transition">
            <i data-lucide="play-circle" class="w-3.5 h-3.5 text-rose-400"></i>
            <span>${escapeHtml(item.videoLabel || 'Watch Video')}</span>
          </button>
        ` : `
          <a href="${escapeHtml(item.videoUrl)}" target="_blank" rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 font-semibold text-rose-200 transition">
            <i data-lucide="play-circle" class="w-3.5 h-3.5 text-rose-400"></i>
            <span>${escapeHtml(item.videoLabel || 'Watch Video')}</span>
          </a>
        `) : ''}
        ${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 font-semibold text-emerald-300 transition">
          <i data-lucide="globe" class="w-3.5 h-3.5"></i>
          <span>${escapeHtml(item.urlLabel || 'About Place')}</span>
        </a>` : ''}
        ${item.phone ? `<a href="tel:${escapeHtml(item.phone.replace(/[^0-9+]/g, ''))}" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 font-semibold text-zinc-200 transition">
          <i data-lucide="phone" class="w-3.5 h-3.5 text-amber-300"></i>
          <span>${escapeHtml(item.phone)}</span>
        </a>` : ''}
      </div>
    ` : '';

    return `
      <div class="relative pl-8">
        <span class="timeline-dot absolute left-[5px] top-5 w-3.5 h-3.5 rounded-full border-2 border-[#090d0c] ${item.anthonyPick ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]' : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]'}"></span>

        <article class="glass-card rounded-2xl p-4 transition ${isStopIncluded(item.id) ? '' : 'opacity-45'}">
          ${renderTravelBanner(item.travel)}
          ${mediaHtml}

          <!-- Top Meta Row -->
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <label title="Include in day plan &amp; map" class="inline-flex items-center cursor-pointer mr-0.5">
                <input type="checkbox" data-stop-toggle="${escapeHtml(item.id)}" class="stop-toggle w-4 h-4 rounded accent-emerald-400 cursor-pointer" ${isStopIncluded(item.id) ? 'checked' : ''} />
              </label>
              ${item.fixedTime ? `
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] text-zinc-200 text-xs font-bold">
                  <i data-lucide="clock" class="w-3 h-3 text-emerald-400"></i>
                  <span>${escapeHtml(timeStr)}</span>
                </span>
              ` : `
                <button type="button" data-time-item="${escapeHtml(item.id)}" class="open-time-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 text-emerald-300 text-xs font-bold transition">
                  <i data-lucide="clock" class="w-3 h-3"></i>
                  <span>${escapeHtml(timeStr)}</span>
                </button>
              `}

              ${item.anthonyPick ? `<span class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/15 text-amber-300 border border-amber-400/25">★ Anthony's Pick</span>` : ''}
              ${item.isWine ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-300">🍷 Wine</span>` : ''}
            </div>

            ${hidePrice ? '' : `
              <span class="text-sm font-extrabold ${cost === 0 ? 'text-emerald-400' : 'text-white'}">
                ${cost === 0 ? 'Free' : fmt(cost)}
              </span>
            `}
          </div>

          <!-- Title & Notes -->
          <div class="mt-2.5 flex items-start justify-between gap-2">
            <h3 class="text-sm sm:text-base font-bold text-white leading-snug">${escapeHtml(item.title)}</h3>
            <span class="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getTagStyle(item.tag || '')}">${escapeHtml(item.tag || '')}</span>
          </div>
          <p class="text-xs text-zinc-400 mt-1.5 leading-relaxed">${escapeHtml(item.notes)}</p>

          ${passDealHtml}
          ${addonsHtml}
          ${linksHtml}
        </article>
      </div>
    `;
  }).join('');

  const nearbyEl = document.getElementById('nearbyContainer');
  const nearbyList = NEARBY_DEALS[day.id] || [];
  if (nearbyList.length > 0) {
    const isOpen = Boolean(state.nearbyOpen && state.nearbyOpen[day.id]);
    const checkedCount = nearbyList.filter(nd => state.selectedNearby && state.selectedNearby[nd.id]).length;
    nearbyEl.innerHTML = `
      <section class="glass-card rounded-2xl overflow-hidden border border-amber-400/20">
        <button type="button" id="toggleNearbyBtn" aria-expanded="${isOpen ? 'true' : 'false'}"
          class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-amber-400/15 border border-amber-400/25 text-amber-300 shrink-0">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            </span>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs sm:text-sm font-bold text-white">Nearby Options &amp; Pass Deals</span>
                <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300">${nearbyList.length}</span>
                ${checkedCount > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-violet-400/20 text-violet-300">${checkedCount} on map</span>` : ''}
              </div>
              <p class="text-[11px] text-zinc-400 truncate">Check any bonus stop to add it to today's map</p>
            </div>
          </div>
          <i data-lucide="${isOpen ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-zinc-400 shrink-0"></i>
        </button>
        ${isOpen ? `
          <div class="px-4 pb-4 pt-1 border-t border-white/[0.07] space-y-2.5">
            ${nearbyList.map(nd => {
              const dirUrl = mapsDirUrl(nd.origin, nd.dest, nd.mode);
              const isWalk = nd.mode === 'walk';
              const checked = Boolean(state.selectedNearby && state.selectedNearby[nd.id]);
              return `
                <div class="p-3 rounded-xl border transition space-y-2 ${checked ? 'bg-violet-500/10 border-violet-400/35' : 'bg-white/[0.03] border-white/[0.07]'}">
                  <div class="flex items-start justify-between gap-2">
                    <label class="flex items-start gap-2.5 min-w-0 cursor-pointer">
                      <input type="checkbox" data-nearby-id="${escapeHtml(nd.id)}" class="nearby-toggle mt-0.5 w-4 h-4 rounded accent-violet-400 shrink-0 cursor-pointer" ${checked ? 'checked' : ''} />
                      <div class="min-w-0">
                        <h4 class="text-xs sm:text-sm font-bold text-white leading-snug">${escapeHtml(nd.name)}</h4>
                        <p class="text-[11px] ${nd.isOptionalActivity ? 'text-violet-300' : 'text-amber-300'} font-semibold mt-0.5">${escapeHtml(nd.deal)}</p>
                      </div>
                    </label>
                    <span class="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold ${isWalk ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/20' : 'bg-sky-500/15 text-sky-300 border border-sky-400/20'}">
                      <i data-lucide="${isWalk ? 'footprints' : 'car'}" class="w-3 h-3"></i>
                      <span>${isWalk ? 'Walk' : 'Drive'} ${escapeHtml(nd.eta)}</span>
                    </span>
                  </div>
                  <p class="text-[11px] text-zinc-400 leading-snug pl-6">${escapeHtml(nd.note)} · from ${escapeHtml(nd.from)}</p>
                  <div class="flex flex-wrap items-center gap-1.5 pt-0.5 pl-6 text-[11px]">
                    ${nd.passUrl ? `<a href="${escapeHtml(nd.passUrl)}" target="_blank" rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/25 text-amber-200 font-bold transition">
                      <i data-lucide="ticket" class="w-3 h-3"></i>
                      <span>Pass Deal</span>
                    </a>` : ''}
                    <a href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ${isWalk ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/20' : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border-sky-400/20'} border font-semibold transition">
                      <i data-lucide="${isWalk ? 'map-pin' : 'navigation'}" class="w-3 h-3"></i>
                      <span>${isWalk ? 'Walk Map' : 'Directions'}</span>
                    </a>
                    ${nd.siteUrl ? `<a href="${escapeHtml(nd.siteUrl)}" target="_blank" rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 font-semibold transition">
                      <i data-lucide="globe" class="w-3 h-3"></i>
                      <span>${nd.isOptionalActivity ? 'Tickets & Info' : 'Site'}</span>
                    </a>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </section>
    `;
  } else {
    nearbyEl.innerHTML = '';
  }

  renderDayMap(day, items, nearbyList);

  document.getElementById('footerPrevBtn').disabled = state.dayIdx === 0;
  document.getElementById('footerNextBtn').disabled = state.dayIdx === DAYS.length - 1;
  document.getElementById('footerPrevText').textContent = state.dayIdx > 0
    ? `${DAYS[state.dayIdx - 1].pillDay} ${DAYS[state.dayIdx - 1].pillDate}` : 'Start';
  document.getElementById('footerNextText').textContent = state.dayIdx < DAYS.length - 1
    ? `${DAYS[state.dayIdx + 1].pillDay} ${DAYS[state.dayIdx + 1].pillDate}` : 'End';

  if (window.lucide) window.lucide.createIcons();
}

function renderTodoSheet() {
  const todos = getAllTodos();
  document.getElementById('todoList').innerHTML = todos.map(t => {
    const done = Boolean(t.done);
    const meta = t.updatedBy && t.updatedBy !== 'System' ? `Updated by ${escapeHtml(t.updatedBy)}` : '';
    return `
      <div class="p-3 rounded-2xl border transition ${done ? 'bg-emerald-500/10 border-emerald-400/20' : 'bg-white/[0.03] border-white/10'}">
        <label class="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" data-todo-id="${escapeHtml(t.id)}" data-todo-row="${t.row || ''}" class="todo-check mt-0.5 w-4 h-4 rounded accent-emerald-400 shrink-0" ${done ? 'checked' : ''} />
          <div class="min-w-0 flex-1">
            <span class="block text-xs sm:text-sm font-semibold ${done ? 'line-through text-zinc-400' : 'text-white'}">${escapeHtml(t.label)}</span>
            ${t.sub ? `<span class="block text-[11px] text-zinc-400 mt-0.5">${escapeHtml(t.sub)}</span>` : ''}
            ${meta ? `<span class="block text-[10px] text-emerald-300/70 mt-0.5">${meta}</span>` : ''}
          </div>
        </label>
        ${(t.url || t.phone) ? `
          <div class="pl-7 mt-2 flex items-center gap-3 text-xs">
            ${t.url ? `<a href="${escapeHtml(t.url)}" target="_blank" rel="noopener noreferrer" class="font-semibold text-emerald-400 hover:underline">Open Link →</a>` : ''}
            ${t.phone ? `<a href="tel:${escapeHtml(t.phone.replace(/[^0-9+]/g, ''))}" class="font-semibold text-rose-300 hover:underline">Call ${escapeHtml(t.phone)}</a>` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

function renderBudgetSheet() {
  if (isPriceHidden()) return;
  const { stops, ess, total } = getTotals();
  const rem = BUDGET_CAP - total;
  const byDayHtml = DAYS.map(d => {
    const items = SCHEDULE_ITEMS.filter(it => it.dayId === d.id);
    const daySum = items.reduce((s, it) => s + getItemCost(it), 0);
    return `
      <div class="flex items-center justify-between py-1.5 border-b border-white/5 text-xs">
        <span class="text-zinc-300">${escapeHtml(d.pillDay)}, Dec ${escapeHtml(d.pillDate)} — ${escapeHtml(d.title)}</span>
        <span class="font-bold ${daySum === 0 ? 'text-emerald-400' : 'text-white'} shrink-0 ml-2">${daySum === 0 ? 'Free' : fmt(daySum)}</span>
      </div>
    `;
  }).join('');

  document.getElementById('budgetBreakdown').innerHTML = `
    <div class="grid grid-cols-3 gap-2 text-center">
      <div class="p-3 rounded-2xl bg-white/[0.04] border border-white/10">
        <span class="block text-[10px] uppercase text-zinc-400">Planned</span>
        <span class="text-base font-extrabold text-white">${fmt(total)}</span>
      </div>
      <div class="p-3 rounded-2xl bg-white/[0.04] border border-white/10">
        <span class="block text-[10px] uppercase text-zinc-400">Budget</span>
        <span class="text-base font-extrabold text-zinc-200">${fmt(BUDGET_CAP)}</span>
      </div>
      <div class="p-3 rounded-2xl ${rem >= 0 ? 'bg-emerald-500/15 border-emerald-400/25' : 'bg-rose-500/15 border-rose-400/25'} border">
        <span class="block text-[10px] uppercase ${rem >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${rem >= 0 ? 'Cushion' : 'Over'}</span>
        <span class="text-base font-extrabold ${rem >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmt(Math.abs(rem))}</span>
      </div>
    </div>
    <div class="space-y-1">
      <span class="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Essentials (${fmt(ess)})</span>
      ${ESSENTIALS.map(e => `
        <div class="flex items-center justify-between py-1.5 border-b border-white/5 text-xs">
          <span class="text-zinc-300">${escapeHtml(e.label)}</span>
          <span class="font-bold text-white ml-2">${fmt(e.cost)}</span>
        </div>
      `).join('')}
    </div>
    <div class="space-y-2 pt-2 border-t border-white/10">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Live Shared Expenses</span>
        <span class="text-xs font-extrabold text-white">${(window.VacationSheets?.formatMoney || fmt)(liveExpenses.reduce((s, e) => s + (e.amount || 0), 0))} logged</span>
      </div>
      <form id="addExpenseForm" class="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
        <div class="grid grid-cols-3 gap-2">
          <input id="expItem" type="text" required placeholder="Merchant / item"
            class="sheet-input col-span-2 bg-[#0b100f] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/50" />
          <input id="expAmount" type="number" step="0.01" min="0.01" required placeholder="$0.00"
            class="sheet-input bg-[#0b100f] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/50" />
        </div>
        <div class="grid grid-cols-3 gap-2">
          <select id="expCategory" class="sheet-input bg-[#0b100f] border border-white/10 rounded-xl px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none">
            <option value="Dining">Dining</option>
            <option value="Winery">Winery</option>
            <option value="Activities">Activities</option>
            <option value="Groceries">Groceries</option>
            <option value="Gas">Gas</option>
            <option value="Shopping">Shopping</option>
            <option value="Other">Other</option>
          </select>
          <select id="expPaidBy" class="sheet-input bg-[#0b100f] border border-white/10 rounded-xl px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none">
            <option value="Michael" selected>Michael</option>
            <option value="Anthony">Anthony</option>
            <option value="Split">Split 50/50</option>
          </select>
          <button id="expSubmitBtn" type="submit"
            class="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#071a13] text-xs font-bold transition">Log</button>
        </div>
      </form>
      ${liveExpenses.length ? `
        <div class="space-y-1">
          ${[...liveExpenses].reverse().map(e => `
            <div class="flex items-center justify-between py-1.5 border-b border-white/5 text-xs gap-2">
              <div class="min-w-0">
                <span class="block text-zinc-200 font-medium truncate">${escapeHtml(e.item)}</span>
                <span class="block text-[10px] text-zinc-400">${escapeHtml(e.date)} · ${escapeHtml(e.category)} · ${escapeHtml(e.paidBy || 'Shared')}</span>
              </div>
              <span class="font-bold text-emerald-300 shrink-0">${(window.VacationSheets?.formatMoney || fmt)(e.amount)}</span>
            </div>
          `).join('')}
        </div>
      ` : '<p class="text-[11px] text-zinc-500">No trip expenses logged yet — add your first one above.</p>'}
    </div>
    <div class="space-y-1 pt-2 border-t border-white/10">
      <span class="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Day-by-Day Planned Stops (${fmt(stops)})</span>
      ${byDayHtml}
    </div>
  `;
}

function buildShareText() {
  const hidePrice = isPriceHidden();
  const lines = ['VIRGINIA HOLIDAY ITINERARY (Dec 15–23, 2026)'];
  if (!hidePrice) {
    const { stops, ess, total } = getTotals();
    const rem = BUDGET_CAP - total;
    lines.push(`Budget: ${fmt(total)} / ${fmt(BUDGET_CAP)} (${rem >= 0 ? fmt(rem) + ' cushion' : fmt(Math.abs(rem)) + ' over'})`);
    lines.push(`(Stops: ${fmt(stops)} + Groceries/Gas: ${fmt(ess)})`);
  }
  lines.push('');
  DAYS.forEach(d => {
    const items = SCHEDULE_ITEMS.filter(it => it.dayId === d.id);
    lines.push(`${d.pillDay}, Dec ${d.pillDate} — ${d.title}:`);
    items.forEach(it => {
      if (!isStopIncluded(it.id)) return;
      const cost = getItemCost(it);
      const star = it.anthonyPick ? '★ ' : '';
      const costSuffix = hidePrice ? '' : ` (${cost === 0 ? 'Free' : fmt(cost)})`;
      const modeTxt = it.travel ? ` [${it.travel.mode === 'walk' ? 'Walk ' + it.travel.eta : it.travel.mode === 'onsite' ? 'On-site' : 'Drive ' + it.travel.eta}]` : '';
      lines.push(`  • ${state.times[it.id] || it.time} — ${star}${it.title}${costSuffix}${modeTxt}`);
    });
    (NEARBY_DEALS[d.id] || []).forEach(nd => {
      if (state.selectedNearby && state.selectedNearby[nd.id]) {
        lines.push(`  + [Optional] ${nd.name} — ${nd.deal}`);
      }
    });
    lines.push('');
  });
  return lines.join('\n');
}

function renderAll() { renderHeader(); renderDay(); saveState(); }
function goToDay(idx) {
  if (idx < 0 || idx >= DAYS.length) return;
  state.dayIdx = idx;
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Draggable Wheel Time Picker
const HOURS = ['1','2','3','4','5','6','7','8','9','10','11','12'];
const MINS = ['00','30'];
const AMPM = ['AM','PM'];
let activeTimeItemId = null;
let wheelVal = { hour: '12', min: '00', ampm: 'PM' };

function parseTime(str) {
  const m = String(str || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return { hour: '12', min: '00', ampm: 'PM' };
  return {
    hour: String(Math.min(12, Math.max(1, parseInt(m[1], 10)))),
    min: parseInt(m[2], 10) >= 15 && parseInt(m[2], 10) < 45 ? '30' : '00',
    ampm: m[3].toUpperCase()
  };
}

function initWheel(el, vals, key) {
  el.innerHTML = '<div class="wheel-spacer"></div>' +
    vals.map((v, i) => `<div class="wheel-item" data-idx="${i}">${v}</div>`).join('') +
    '<div class="wheel-spacer"></div>';
  el.onclick = e => {
    const it = e.target.closest('.wheel-item');
    if (it) el.scrollTo({ top: Number(it.getAttribute('data-idx')) * 44, behavior: 'smooth' });
  };
  let dragging = false, startY = 0, startScroll = 0;
  el.onpointerdown = e => { dragging = true; startY = e.clientY; startScroll = el.scrollTop; el.setPointerCapture(e.pointerId); };
  el.onpointermove = e => { if (dragging) el.scrollTop = startScroll - (e.clientY - startY); };
  const finish = () => {
    if (!dragging) return;
    dragging = false;
    const c = Math.max(0, Math.min(vals.length - 1, Math.round(el.scrollTop / 44)));
    el.scrollTo({ top: c * 44, behavior: 'smooth' });
  };
  el.onpointerup = finish;
  el.onpointercancel = finish;
  el.onscroll = () => {
    const c = Math.max(0, Math.min(vals.length - 1, Math.round(el.scrollTop / 44)));
    wheelVal[key] = vals[c];
    el.querySelectorAll('.wheel-item').forEach((n, i) => n.classList.toggle('active', i === c));
    document.getElementById('timePreviewText').textContent = `${wheelVal.hour}:${wheelVal.min} ${wheelVal.ampm}`;
  };
}

function setWheel(el, vals, v, key) {
  const idx = Math.max(0, vals.indexOf(v));
  el.scrollTop = idx * 44;
  wheelVal[key] = vals[idx];
  el.querySelectorAll('.wheel-item').forEach((n, i) => n.classList.toggle('active', i === idx));
}

function openTimeSheet(itemId) {
  activeTimeItemId = itemId;
  const item = SCHEDULE_ITEMS.find(x => x.id === itemId);
  if (!item) return;
  document.getElementById('timeSheetTitle').textContent = item.title;
  const p = parseTime(state.times[itemId] || item.time);
  const wH = document.getElementById('wheelHour');
  const wM = document.getElementById('wheelMin');
  const wA = document.getElementById('wheelAmPm');
  initWheel(wH, HOURS, 'hour');
  initWheel(wM, MINS, 'min');
  initWheel(wA, AMPM, 'ampm');
  document.getElementById('timeSheet').classList.remove('hidden');
  requestAnimationFrame(() => {
    setWheel(wH, HOURS, p.hour, 'hour');
    setWheel(wM, MINS, p.min, 'min');
    setWheel(wA, AMPM, p.ampm, 'ampm');
    document.getElementById('timePreviewText').textContent = `${wheelVal.hour}:${wheelVal.min} ${wheelVal.ampm}`;
  });
}

// Touch Swipe Between Days (disabled when gallery modal is open)
let sx = 0, sy = 0;
const swipeArea = document.getElementById('swipeArea');
swipeArea.addEventListener('touchstart', e => {
  if (!document.getElementById('mediaGalleryModal').classList.contains('hidden')) return;
  if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
}, { passive: true });
swipeArea.addEventListener('touchend', e => {
  if (!document.getElementById('mediaGalleryModal').classList.contains('hidden')) return;
  if (!e.changedTouches || e.changedTouches.length !== 1) return;
  const dx = e.changedTouches[0].clientX - sx;
  const dy = e.changedTouches[0].clientY - sy;
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    if (dx < 0 && state.dayIdx < DAYS.length - 1) goToDay(state.dayIdx + 1);
    else if (dx > 0 && state.dayIdx > 0) goToDay(state.dayIdx - 1);
  }
}, { passive: true });

// Touch Swipe Inside Media Gallery Lightbox
let gsx = 0, gsy = 0;
const galleryStage = document.getElementById('galleryStage');
galleryStage.addEventListener('touchstart', e => {
  if (e.touches.length === 1) { gsx = e.touches[0].clientX; gsy = e.touches[0].clientY; }
}, { passive: true });
galleryStage.addEventListener('touchend', e => {
  if (!e.changedTouches || e.changedTouches.length !== 1) return;
  const dx = e.changedTouches[0].clientX - gsx;
  const dy = e.changedTouches[0].clientY - gsy;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
    if (dx < 0) stepGallery(1);
    else stepGallery(-1);
  }
}, { passive: true });

// Event Wiring
document.getElementById('themeToggleBtn').addEventListener('click', () => {
  applyTheme(currentTheme === 'light' ? 'dark' : 'light', true);
  renderDay();
});

document.getElementById('closeGalleryBtn').addEventListener('click', closeMediaGallery);
document.getElementById('galleryPrevBtn').addEventListener('click', () => stepGallery(-1));
document.getElementById('galleryNextBtn').addEventListener('click', () => stepGallery(1));
document.getElementById('galleryThumbStrip').addEventListener('click', e => {
  const btn = e.target.closest('[data-gallery-jump]');
  if (!btn) return;
  galleryState.index = Number(btn.getAttribute('data-gallery-jump')) || 0;
  renderGallerySlide();
});
document.addEventListener('keydown', e => {
  if (document.getElementById('mediaGalleryModal').classList.contains('hidden')) return;
  if (e.key === 'Escape') closeMediaGallery();
  else if (e.key === 'ArrowLeft') stepGallery(-1);
  else if (e.key === 'ArrowRight') stepGallery(1);
});

document.getElementById('dayStrip').addEventListener('click', e => {
  const btn = e.target.closest('.day-pill');
  if (btn) goToDay(Number(btn.getAttribute('data-day-idx')));
});
document.getElementById('prevDayBtn').addEventListener('click', () => goToDay(state.dayIdx - 1));
document.getElementById('nextDayBtn').addEventListener('click', () => goToDay(state.dayIdx + 1));
document.getElementById('footerPrevBtn').addEventListener('click', () => goToDay(state.dayIdx - 1));
document.getElementById('footerNextBtn').addEventListener('click', () => goToDay(state.dayIdx + 1));

document.getElementById('breakfastBanner').addEventListener('change', e => {
  if (e.target.id === 'breakfastCheck') {
    state.breakfastOk[DAYS[state.dayIdx].id] = e.target.checked;
    renderAll();
  }
});

document.getElementById('nearbyContainer').addEventListener('click', e => {
  const btn = e.target.closest('#toggleNearbyBtn');
  if (!btn) return;
  const dayId = DAYS[state.dayIdx].id;
  if (!state.nearbyOpen) state.nearbyOpen = {};
  state.nearbyOpen[dayId] = !state.nearbyOpen[dayId];
  renderAll();
});

document.getElementById('timelineContainer').addEventListener('click', e => {
  const galBtn = e.target.closest('[data-open-gallery]');
  if (galBtn) {
    openMediaGallery(galBtn.getAttribute('data-open-gallery'), Number(galBtn.getAttribute('data-gallery-idx') || 0));
    return;
  }
  const btn = e.target.closest('.open-time-btn');
  if (btn) openTimeSheet(btn.getAttribute('data-time-item'));
});

document.getElementById('mapFocusBtn').addEventListener('click', () => {
  state.focusRichmond = !state.focusRichmond;
  renderAll();
});
document.getElementById('mapNearbyToggleBtn').addEventListener('click', () => {
  state.previewNearby = !state.previewNearby;
  renderAll();
});
document.getElementById('mapStyleBtn').addEventListener('click', () => {
  state.mapStyle = state.mapStyle === 'dark' ? 'streets' : 'dark';
  renderAll();
});

document.getElementById('nearbyContainer').addEventListener('change', e => {
  if (!e.target.classList.contains('nearby-toggle')) return;
  const id = e.target.getAttribute('data-nearby-id');
  if (!state.selectedNearby) state.selectedNearby = {};
  state.selectedNearby[id] = e.target.checked;
  renderAll();
  showToast(e.target.checked ? 'Added to day map' : 'Removed from day map');
});

document.getElementById('timelineContainer').addEventListener('change', e => {
  if (e.target.classList.contains('stop-toggle')) {
    const id = e.target.getAttribute('data-stop-toggle');
    if (!state.excludedStops) state.excludedStops = {};
    state.excludedStops[id] = !e.target.checked;
    renderAll();
    return;
  }
  if (!e.target.classList.contains('addon-toggle')) return;
  const itemId = e.target.getAttribute('data-item-id');
  const addonId = e.target.getAttribute('data-addon-id');
  if (!state.addons[itemId]) state.addons[itemId] = {};
  state.addons[itemId][addonId] = e.target.checked;
  renderAll();
});

document.getElementById('closeTimeSheetBtn').addEventListener('click', () => document.getElementById('timeSheet').classList.add('hidden'));
document.getElementById('timeSheet').addEventListener('click', e => { if (e.target.id === 'timeSheet') e.target.classList.add('hidden'); });
document.getElementById('resetTimeBtn').addEventListener('click', () => {
  const item = SCHEDULE_ITEMS.find(x => x.id === activeTimeItemId);
  if (!item) return;
  const p = parseTime(item.time);
  setWheel(document.getElementById('wheelHour'), HOURS, p.hour, 'hour');
  setWheel(document.getElementById('wheelMin'), MINS, p.min, 'min');
  setWheel(document.getElementById('wheelAmPm'), AMPM, p.ampm, 'ampm');
  document.getElementById('timePreviewText').textContent = `${wheelVal.hour}:${wheelVal.min} ${wheelVal.ampm}`;
});
document.getElementById('saveTimeBtn').addEventListener('click', () => {
  if (!activeTimeItemId) return;
  state.times[activeTimeItemId] = `${wheelVal.hour}:${wheelVal.min} ${wheelVal.ampm}`;
  document.getElementById('timeSheet').classList.add('hidden');
  renderAll();
  showToast('Time updated');
});

const todoSheet = document.getElementById('todoSheet');
document.getElementById('dockTodoBtn').addEventListener('click', () => { renderTodoSheet(); todoSheet.classList.remove('hidden'); });
document.getElementById('closeTodoBtn').addEventListener('click', () => todoSheet.classList.add('hidden'));
todoSheet.addEventListener('click', e => { if (e.target === todoSheet) todoSheet.classList.add('hidden'); });
document.getElementById('todoList').addEventListener('change', async e => {
  if (!e.target.classList.contains('todo-check')) return;
  const todoId = e.target.getAttribute('data-todo-id');
  const rowNum = parseInt(e.target.getAttribute('data-todo-row'), 10);
  const isDone = e.target.checked;
  state.todos[todoId] = isDone;
  if (Array.isArray(liveChecklist)) {
    const found = liveChecklist.find(x => x.id === todoId);
    if (found) {
      found.done = isDone;
      found.updatedBy = window.VacationSheets?.ctx?.userName || 'You';
    }
  }
  renderTodoSheet();
  renderHeader();
  saveState(false);
  if (rowNum && window.VacationSheets?.ctx?.connected) {
    try {
      await window.VacationSheets.updateChecklistDone(rowNum, isDone);
    } catch (err) {
      showToast('Could not save checklist change');
    }
  }
});

const addTodoForm = document.getElementById('addTodoForm');
if (addTodoForm) {
  addTodoForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const titleEl = document.getElementById('newTodoTitle');
    const subEl = document.getElementById('newTodoSub');
    const linkEl = document.getElementById('newTodoLink');
    const btn = document.getElementById('addTodoSubmitBtn');
    const label = titleEl.value.trim();
    if (!label) return;
    const id = 'td_' + Date.now();
    const sub = subEl.value.trim();
    const linkOrPhone = linkEl.value.trim();

    if (window.VacationSheets?.ctx?.connected) {
      btn.disabled = true;
      btn.textContent = '...';
      try {
        await window.VacationSheets.appendChecklistItem({ id, label, sub, linkOrPhone });
        titleEl.value = '';
        subEl.value = '';
        linkEl.value = '';
        await syncFromVacationSheet(false);
        showToast('Added to shared checklist ✓');
      } catch (err) {
        showToast('Failed to add item: ' + (err.message || 'error'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Add';
      }
    } else {
      liveChecklist = (liveChecklist || getAllTodos()).concat([{ row: null, id, label, sub, done: false, linkOrPhone, updatedBy: 'Local' }]);
      titleEl.value = '';
      subEl.value = '';
      linkEl.value = '';
      renderTodoSheet();
      renderHeader();
      showToast('Added locally');
    }
  });
}

document.getElementById('budgetBreakdown').addEventListener('submit', async (e) => {
  if (e.target.id !== 'addExpenseForm' || isPriceHidden()) return;
  e.preventDefault();
  const item = document.getElementById('expItem').value.trim();
  const amount = parseFloat(document.getElementById('expAmount').value) || 0;
  const category = document.getElementById('expCategory').value;
  const paidBy = document.getElementById('expPaidBy').value;
  const btn = document.getElementById('expSubmitBtn');
  if (!item || amount <= 0) return;
  const today = new Date().toISOString().slice(0, 10);

  if (window.VacationSheets?.ctx?.connected) {
    btn.disabled = true;
    btn.textContent = '...';
    try {
      await window.VacationSheets.appendExpense({ date: today, item, category, amount, paidBy, notes: '' });
      await syncFromVacationSheet(false);
      showToast(`Logged ${item} (${window.VacationSheets.formatMoney(amount)}) ✓`);
    } catch (err) {
      showToast('Failed to log expense: ' + (err.message || 'error'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Log';
    }
  } else {
    liveExpenses.push({ row: null, date: today, item, category, amount, paidBy, notes: '' });
    renderBudgetSheet();
    showToast('Logged locally');
  }
});

const budgetSheet = document.getElementById('budgetSheet');
const openBudget = () => {
  if (isPriceHidden()) return;
  renderBudgetSheet();
  budgetSheet.classList.remove('hidden');
};
document.getElementById('openBudgetBtn').addEventListener('click', openBudget);
document.getElementById('dockBudgetBtn').addEventListener('click', openBudget);
document.getElementById('closeBudgetBtn').addEventListener('click', () => budgetSheet.classList.add('hidden'));
document.getElementById('doneBudgetBtn').addEventListener('click', () => budgetSheet.classList.add('hidden'));
budgetSheet.addEventListener('click', e => { if (e.target === budgetSheet) budgetSheet.classList.add('hidden'); });
document.getElementById('resetAppBtn').addEventListener('click', () => {
  state = createDefaultState();
  budgetSheet.classList.add('hidden');
  renderAll();
  showToast('Reset to finalized plan');
});

const shareSheet = document.getElementById('shareSheet');
document.getElementById('dockShareBtn').addEventListener('click', () => {
  document.getElementById('sharePreview').value = buildShareText();
  shareSheet.classList.remove('hidden');
});
document.getElementById('closeShareBtn').addEventListener('click', () => shareSheet.classList.add('hidden'));
document.getElementById('closeShareBtn2').addEventListener('click', () => shareSheet.classList.add('hidden'));
shareSheet.addEventListener('click', e => { if (e.target === shareSheet) shareSheet.classList.add('hidden'); });

document.getElementById('copyShareBtn').addEventListener('click', () => {
  const txt = buildShareText();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => showToast('Itinerary copied!')).catch(() => fallbackCopy(txt));
  } else fallbackCopy(txt);
});
function fallbackCopy(txt) {
  const ta = document.createElement('textarea');
  ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); showToast('Itinerary copied!'); } catch (e) {}
  document.body.removeChild(ta);
}
document.getElementById('downloadTxtBtn').addEventListener('click', () => {
  const blob = new Blob([buildShareText()], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'virginia-holiday-itinerary.txt';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Downloaded .txt');
});

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), 2200);
}

initSavedTheme();
renderAll();
if (window.lucide) window.lucide.createIcons();
