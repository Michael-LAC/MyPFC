// =============================================================================
// WATCH & LINKS MODULE (ANTHONY'S SHARED LINKS & FUN WATCH QUEUE)
// Connects directly to Shared Links & Interests Index (Anthony) via Sheets API
// =============================================================================

const ANTHONY_SEEN_SYNC_KEY = 'mypfc_anthony_last_seen_sync';

let ytApiPromise = null;
let ytPlayer = null;
let ytProgressTimer = null;
let ytCurrentVideoId = '';
let ytCurrentRow = null;
const autoMarkedRows = new Set();

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url) {
  const s = String(url ?? '').trim();
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function formatShortDate(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parseInt(m[2], 10) - 1]} ${parseInt(m[3], 10)}, ${m[1]}`;
}

export function getAnthonyNotificationInfo(state) {
  const logs = state.anthonySyncLog || [];
  const latestSync = logs.length ? logs[logs.length - 1] : null;
  let lastSeen = '';
  try {
    lastSeen = localStorage.getItem(ANTHONY_SEEN_SYNC_KEY) || '';
  } catch (_) {}

  const hasNewSync = Boolean(latestSync && latestSync.timestamp && latestSync.timestamp !== lastSeen);
  const queue = state.watchQueue || [];
  const unwatchedYtCount = queue.filter((q) => q.isYouTube && !q.isWatched).length;
  const unwatchedSocialCount = queue.filter((q) => !q.isYouTube && !q.isWatched).length;
  const unwatchedTotal = unwatchedYtCount + unwatchedSocialCount;

  return {
    hasNewSync,
    latestSync,
    unwatchedYtCount,
    unwatchedSocialCount,
    unwatchedTotal
  };
}

export function markAnthonySyncSeen(state) {
  const logs = state.anthonySyncLog || [];
  const latest = logs.length ? logs[logs.length - 1] : null;
  if (!latest || !latest.timestamp) return;
  try {
    localStorage.setItem(ANTHONY_SEEN_SYNC_KEY, latest.timestamp);
  } catch (_) {}
}

export function getFilteredYouTubeQueue(state) {
  const queue = (state.watchQueue || []).filter((q) => q.isYouTube && q.videoId);
  const typeFilter = state.watchYtFilter || 'all';
  const showWatched = Boolean(state.watchShowWatched);
  return queue.filter((item) => {
    if (!showWatched && item.isWatched) return false;
    if (typeFilter === 'shorts' && !item.isShort) return false;
    if (typeFilter === 'videos' && item.isShort) return false;
    return true;
  });
}

export function getFilteredSocialQueue(state) {
  const queue = (state.watchQueue || []).filter((q) => !q.isYouTube);
  const platFilter = state.watchSocialFilter || 'all';
  const showWatched = Boolean(state.watchShowWatchedSocial);
  return queue.filter((item) => {
    if (!showWatched && item.isWatched) return false;
    if (platFilter !== 'all') {
      const p = item.platform.toLowerCase();
      if (platFilter === 'instagram' && !p.includes('instagram')) return false;
      if (platFilter === 'tiktok' && !p.includes('tiktok')) return false;
      if (platFilter === 'x' && !(p.includes('twitter') || p === 'x' || p.startsWith('x '))) return false;
    }
    return true;
  });
}

export function getNextUnwatchedYouTubeItem(state, afterRow = null) {
  const list = getFilteredYouTubeQueue(state).filter((q) => !q.isWatched);
  if (!list.length) return null;
  if (afterRow !== null) {
    const idx = list.findIndex((q) => q.row === afterRow);
    if (idx >= 0 && idx + 1 < list.length) return list[idx + 1];
    const nextAfter = list.find((q) => q.row !== afterRow);
    if (nextAfter) return nextAfter;
  }
  return list[0];
}

// =============================================================================
// YOUTUBE IFRAME PLAYER API MANAGEMENT
// =============================================================================

function ensureYouTubeApiReady() {
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try { prevReady(); } catch (_) {}
      }
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API.'));
      };
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

function stopProgressTimer() {
  if (ytProgressTimer) {
    clearInterval(ytProgressTimer);
    ytProgressTimer = null;
  }
}

export function destroyYouTubePlayer() {
  stopProgressTimer();
  ytCurrentVideoId = '';
  ytCurrentRow = null;
  if (ytPlayer) {
    try {
      ytPlayer.destroy();
    } catch (_) {}
    ytPlayer = null;
  }
}

function showEmbedFallback(item, errorCode) {
  const overlay = document.getElementById('watch-yt-fallback');
  if (!overlay) return;
  const thumb = item?.videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/hqdefault.jpg` : '';
  const reason =
    errorCode === 101 || errorCode === 150
      ? 'This creator disabled embedded playback outside YouTube.'
      : 'This video could not be played in the embedded player.';
  const href = safeUrl(item?.url) || (item?.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}` : '');

  overlay.innerHTML = `
    <div class="relative w-full h-full flex flex-col items-center justify-center p-5 text-center bg-slate-950/95">
      ${thumb ? `<img src="${thumb}" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm pointer-events-none" />` : ''}
      <div class="relative z-10 max-w-sm space-y-3">
        <div class="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 flex items-center justify-center mx-auto">
          <i data-lucide="youtube" class="w-5 h-5"></i>
        </div>
        <div>
          <p class="text-sm font-semibold text-white">Embed Blocked by YouTube</p>
          <p class="text-xs text-slate-300 mt-1">${esc(reason)}</p>
        </div>
        <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
          ${href ? `
            <button type="button" data-watch-open-and-mark="${item.row}" data-watch-url="${esc(href)}" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white px-3.5 py-2 rounded-lg transition shadow">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              <span>Open on YouTube &amp; Mark Watched</span>
            </button>
          ` : ''}
          <button type="button" data-watch-skip="1" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-lg transition">
            <i data-lucide="skip-forward" class="w-3.5 h-3.5"></i>
            <span>Skip to Next</span>
          </button>
        </div>
      </div>
    </div>
  `;
  overlay.classList.remove('hidden');
  if (window.lucide) window.lucide.createIcons();
}

function hideEmbedFallback() {
  const overlay = document.getElementById('watch-yt-fallback');
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
  }
}

function updateProgressUi(pct, marked) {
  const bar = document.getElementById('watch-yt-progress-bar');
  const label = document.getElementById('watch-yt-progress-label');
  if (bar) bar.style.width = `${Math.min(100, Math.max(0, Math.round(pct * 100)))}%`;
  if (label) {
    if (marked) {
      label.textContent = 'Watched (synced to Sheet)';
      label.className = 'text-[11px] font-medium text-emerald-300';
    } else if (pct > 0) {
      label.textContent = `${Math.round(pct * 100)}% played · auto-marks at 70%`;
      label.className = 'text-[11px] text-slate-400';
    } else {
      label.textContent = 'Auto-marks watched at 70% or end';
      label.className = 'text-[11px] text-slate-500';
    }
  }
}

async function mountOrLoadYouTubeVideo(state, item, callbacks) {
  const mount = document.getElementById('watch-yt-player-mount');
  if (!mount || !item || !item.videoId) return;

  hideEmbedFallback();
  updateProgressUi(item.isWatched ? 1 : 0, item.isWatched);

  const frameBox = document.getElementById('watch-yt-frame-box');
  if (frameBox) {
    if (item.isShort) {
      frameBox.className = 'relative mx-auto w-full max-w-[340px] aspect-[9/16] max-h-[66vh] bg-black rounded-xl overflow-hidden border border-slate-800 shadow-lg';
    } else {
      frameBox.className = 'relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-slate-800 shadow-lg';
    }
  }

  // If player is already mounted and playing this exact video, keep playing uninterrupted
  if (ytPlayer && ytCurrentVideoId === item.videoId && ytCurrentRow === item.row && document.getElementById('watch-yt-iframe-node')) {
    return;
  }

  ytCurrentVideoId = item.videoId;
  ytCurrentRow = item.row;

  try {
    const YT = await ensureYouTubeApiReady();

    // Check if our mounted player iframe still exists in DOM
    const existingIframe = typeof ytPlayer?.getIframe === 'function' ? ytPlayer.getIframe() : null;
    if (ytPlayer && existingIframe && document.body.contains(existingIframe)) {
      stopProgressTimer();
      ytPlayer.loadVideoById(item.videoId);
      return;
    }

    // Fresh mount
    destroyYouTubePlayer();
    ytCurrentVideoId = item.videoId;
    ytCurrentRow = item.row;
    mount.innerHTML = '<div id="watch-yt-iframe-node" class="w-full h-full"></div>';

    ytPlayer = new YT.Player('watch-yt-iframe-node', {
      width: '100%',
      height: '100%',
      videoId: item.videoId,
      playerVars: {
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        origin: window.location.origin
      },
      events: {
        onStateChange: (ev) => {
          const activeItem = (state.watchQueue || []).find((q) => q.row === ytCurrentRow);
          if (!activeItem) return;

          if (ev.data === YT.PlayerState.PLAYING) {
            stopProgressTimer();
            ytProgressTimer = setInterval(() => {
              if (!ytPlayer || typeof ytPlayer.getCurrentTime !== 'function') return;
              const cur = ytPlayer.getCurrentTime() || 0;
              const dur = ytPlayer.getDuration() || 0;
              if (dur > 0) {
                const ratio = cur / dur;
                const already = activeItem.isWatched || autoMarkedRows.has(activeItem.row);
                updateProgressUi(ratio, already);
                if (ratio >= 0.70 && !already) {
                  autoMarkedRows.add(activeItem.row);
                  if (callbacks?.onAutoMarkWatched) callbacks.onAutoMarkWatched(activeItem);
                }
              }
            }, 1000);
          } else if (ev.data === YT.PlayerState.ENDED) {
            stopProgressTimer();
            updateProgressUi(1, true);
            if (!activeItem.isWatched && !autoMarkedRows.has(activeItem.row)) {
              autoMarkedRows.add(activeItem.row);
              if (callbacks?.onAutoMarkWatched) callbacks.onAutoMarkWatched(activeItem);
            }
            if (state.watchAutoAdvance && callbacks?.onAutoAdvance) {
              setTimeout(() => callbacks.onAutoAdvance(activeItem), 900);
            }
          } else {
            stopProgressTimer();
          }
        },
        onError: (ev) => {
          stopProgressTimer();
          const activeItem = (state.watchQueue || []).find((q) => q.row === ytCurrentRow);
          showEmbedFallback(activeItem, ev.data);
        }
      }
    });
  } catch (err) {
    showEmbedFallback(item, 0);
  }
}

// =============================================================================
// SUB-TAB RENDERERS
// =============================================================================

function renderYouTubeHeaderAndRail(state, activeItem, filteredList) {
  const promotedUrls = new Set((state.cleanedLinks || []).map((l) => (l.url || '').toLowerCase()));
  const metaEl = document.getElementById('watch-yt-meta');
  if (metaEl) {
    if (!activeItem) {
      metaEl.innerHTML = '';
    } else {
      const isPromoted = activeItem.url && promotedUrls.has(activeItem.url.toLowerCase());
      const href = safeUrl(activeItem.url) || `https://www.youtube.com/watch?v=${encodeURIComponent(activeItem.videoId)}`;
      metaEl.innerHTML = `
        <div class="space-y-3 pt-1">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${activeItem.isShort ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30' : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'}">${activeItem.isShort ? 'YouTube Short' : 'YouTube Video'}</span>
              ${activeItem.isWatched
                ? `<span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Watched${activeItem.dateWatched ? ' · ' + esc(activeItem.dateWatched) : ''}</span>`
                : `<span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">Unwatched</span>`}
              ${activeItem.mentionCount > 1 ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">Sent ${activeItem.mentionCount}×</span>` : ''}
              ${activeItem.batch ? `<span class="text-[10px] text-slate-400 bg-slate-800/80 px-2 py-0.5 rounded-full border border-slate-700/70">${esc(activeItem.batch)}</span>` : ''}
            </div>
            <h3 class="text-sm sm:text-base font-semibold text-white leading-snug">${esc(activeItem.title)}</h3>
            <p class="text-xs text-slate-400">
              ${activeItem.channel ? `<span class="text-slate-300 font-medium">${esc(activeItem.channel)}</span> · ` : ''}
              Sent ${esc(formatShortDate(activeItem.dateSent) || 'recently')}
            </p>
            ${activeItem.replyContext ? `<p class="text-xs text-indigo-200/90 bg-indigo-500/10 border border-indigo-500/20 rounded-lg px-2.5 py-1.5 mt-1.5">Context: ${esc(activeItem.replyContext)}</p>` : ''}
          </div>

          <div class="space-y-1">
            <div class="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div id="watch-yt-progress-bar" class="h-full bg-gradient-to-r from-rose-500 to-indigo-500 transition-all duration-300" style="width:${activeItem.isWatched ? 100 : 0}%"></div>
            </div>
            <p id="watch-yt-progress-label" class="text-[11px] ${activeItem.isWatched ? 'font-medium text-emerald-300' : 'text-slate-500'}">
              ${activeItem.isWatched ? 'Watched (synced to Sheet)' : 'Auto-marks watched at 70% or end'}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2 pt-1">
            ${activeItem.isWatched ? `
              <button type="button" data-watch-mark-row="${activeItem.row}" data-watch-next-status="Unwatched" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-lg transition">
                <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                <span>Mark Unwatched</span>
              </button>
            ` : `
              <button type="button" data-watch-mark-and-next="${activeItem.row}" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-lg transition">
                <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
                <span>Mark Watched &amp; Next</span>
              </button>
            `}
            <button type="button" data-watch-skip="1" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-lg transition">
              <i data-lucide="skip-forward" class="w-3.5 h-3.5"></i>
              <span>Skip</span>
            </button>
            <button type="button" data-watch-promote="${activeItem.row}" ${isPromoted ? 'disabled' : ''} class="inline-flex items-center gap-1.5 text-xs font-medium ${isPromoted ? 'bg-slate-800/60 text-emerald-300 border-emerald-500/30 cursor-default' : 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border-indigo-500/30'} border px-3 py-2 rounded-lg transition">
              <i data-lucide="${isPromoted ? 'bookmark-check' : 'bookmark-plus'}" class="w-3.5 h-3.5"></i>
              <span>${isPromoted ? 'In Links Index' : 'Promote to Links'}</span>
            </button>
            <a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 px-3 py-2 rounded-lg transition ml-auto">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              <span>YouTube</span>
            </a>
          </div>
        </div>
      `;
    }
  }

  const railEl = document.getElementById('watch-yt-rail');
  if (railEl) {
    if (!filteredList.length) {
      railEl.innerHTML = `
        <div class="p-6 text-center text-xs text-slate-400">
          All caught up! Toggle "Show Watched" to replay past videos.
        </div>
      `;
    } else {
      railEl.innerHTML = filteredList
        .map((item) => {
          const isActive = activeItem && item.row === activeItem.row;
          const thumb = `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/mqdefault.jpg`;
          return `
            <div class="flex items-start gap-2.5 p-2.5 rounded-xl border transition cursor-pointer ${
              isActive
                ? 'bg-indigo-500/15 border-indigo-500/50'
                : 'bg-slate-950/60 hover:bg-slate-800/70 border-slate-800/80'
            }" data-watch-select-row="${item.row}">
              <div class="relative w-24 h-14 rounded-lg overflow-hidden bg-slate-900 shrink-0 border border-slate-800">
                <img src="${thumb}" alt="" loading="lazy" class="w-full h-full object-cover" />
                <span class="absolute bottom-1 right-1 text-[9px] font-bold uppercase px-1 py-0.5 rounded bg-black/80 text-white">
                  ${item.isShort ? 'Short' : 'Video'}
                </span>
              </div>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-medium ${isActive ? 'text-white' : 'text-slate-200'} line-clamp-2 leading-snug">${esc(item.title)}</p>
                <p class="text-[11px] text-slate-400 truncate mt-0.5">
                  ${item.channel ? esc(item.channel) + ' · ' : ''}${esc(formatShortDate(item.dateSent))}
                </p>
              </div>
              <button
                type="button"
                data-watch-mark-row="${item.row}"
                data-watch-next-status="${item.isWatched ? 'Unwatched' : 'Watched'}"
                title="${item.isWatched ? 'Mark Unwatched' : 'Mark Watched'}"
                class="shrink-0 p-1.5 rounded-lg border transition ${
                  item.isWatched
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-slate-900 hover:bg-emerald-500/15 border-slate-700 hover:border-emerald-500/40 text-slate-400 hover:text-emerald-300'
                }"
              >
                <i data-lucide="check" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          `;
        })
        .join('');
    }
  }
}

function renderSocialClipsHtml(state) {
  const allSocial = (state.watchQueue || []).filter((q) => !q.isYouTube);
  const filtered = getFilteredSocialQueue(state);
  const promotedUrls = new Set((state.cleanedLinks || []).map((l) => (l.url || '').toLowerCase()));

  const countByPlat = {
    all: allSocial.filter((x) => state.watchShowWatchedSocial || !x.isWatched).length,
    instagram: allSocial.filter((x) => (state.watchShowWatchedSocial || !x.isWatched) && x.platform.toLowerCase().includes('instagram')).length,
    tiktok: allSocial.filter((x) => (state.watchShowWatchedSocial || !x.isWatched) && x.platform.toLowerCase().includes('tiktok')).length,
    x: allSocial.filter((x) => (state.watchShowWatchedSocial || !x.isWatched) && (x.platform.toLowerCase().includes('twitter') || x.platform.toLowerCase().startsWith('x'))).length
  };

  const platPills = [
    { id: 'all', label: `All (${countByPlat.all})` },
    { id: 'instagram', label: `Instagram (${countByPlat.instagram})` },
    { id: 'tiktok', label: `TikTok (${countByPlat.tiktok})` },
    { id: 'x', label: `X / Twitter (${countByPlat.x})` }
  ];

  const platStyle = (plat) => {
    const p = String(plat || '').toLowerCase();
    if (p.includes('instagram')) return 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30';
    if (p.includes('tiktok')) return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
    if (p.includes('twitter') || p.startsWith('x')) return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
    return 'bg-slate-800 text-slate-300 border-slate-700';
  };

  const cardsHtml = filtered.length
    ? filtered
        .map((item) => {
          const href = safeUrl(item.url);
          const isPromoted = item.url && promotedUrls.has(item.url.toLowerCase());
          return `
            <div class="bg-slate-900 border ${item.isWatched ? 'border-slate-800/70 opacity-75' : 'border-slate-800'} rounded-xl p-4 flex flex-col justify-between gap-3">
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${platStyle(item.platform)}">${esc(item.platform)}</span>
                    <span class="text-[10px] text-slate-400 bg-slate-950 border border-slate-800 px-2 py-0.5 rounded-full">${esc(item.mediaType || 'Clip')}</span>
                    ${item.isWatched ? `<span class="text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">Watched</span>` : ''}
                  </div>
                  <span class="text-[11px] text-slate-500">${esc(formatShortDate(item.dateSent))}</span>
                </div>
                <h4 class="text-sm font-semibold text-white leading-snug">${esc(item.title)}</h4>
                ${item.channel ? `<p class="text-xs text-slate-400">${esc(item.channel)}</p>` : ''}
                ${item.replyContext ? `<p class="text-[11px] text-indigo-200/90 bg-indigo-500/10 border border-indigo-500/20 rounded-lg px-2.5 py-1.5">${esc(item.replyContext)}</p>` : ''}
              </div>
              <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                ${href ? `
                  <button type="button" data-watch-open-and-mark="${item.row}" data-watch-url="${esc(href)}" class="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-2 rounded-lg transition">
                    <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                    <span>${item.isWatched ? 'Open Again' : 'Open & Mark Watched'}</span>
                  </button>
                ` : ''}
                <button type="button" data-watch-mark-row="${item.row}" data-watch-next-status="${item.isWatched ? 'Unwatched' : 'Watched'}" class="inline-flex items-center gap-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-2 rounded-lg transition" title="${item.isWatched ? 'Mark Unwatched' : 'Mark Watched'}">
                  <i data-lucide="${item.isWatched ? 'rotate-ccw' : 'check'}" class="w-3.5 h-3.5"></i>
                </button>
                <button type="button" data-watch-promote="${item.row}" ${isPromoted ? 'disabled' : ''} class="inline-flex items-center gap-1 text-xs font-medium ${isPromoted ? 'bg-slate-800/60 text-emerald-300 border-emerald-500/30' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'} border px-2.5 py-2 rounded-lg transition" title="${isPromoted ? 'In Links Index' : 'Promote to Links Archive'}">
                  <i data-lucide="${isPromoted ? 'bookmark-check' : 'bookmark-plus'}" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          `;
        })
        .join('')
    : `
      <div class="col-span-full bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-2">
        <p class="text-sm font-medium text-white">No social clips in this view</p>
        <p class="text-xs text-slate-400">Try switching platform filters or toggling "Show Watched".</p>
      </div>
    `;

  return `
    <div class="space-y-4">
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5">
          ${platPills
            .map((p) => {
              const active = (state.watchSocialFilter || 'all') === p.id;
              return `<button type="button" data-watch-social-filter="${p.id}" class="text-xs font-medium px-3 py-1.5 rounded-lg border transition ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
              }">${esc(p.label)}</button>`;
            })
            .join('')}
        </div>
        <label class="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
          <input id="toggle-watch-show-watched-social" type="checkbox" ${state.watchShowWatchedSocial ? 'checked' : ''} class="w-3.5 h-3.5 rounded accent-indigo-500" />
          <span>Show Watched</span>
        </label>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        ${cardsHtml}
      </div>
    </div>
  `;
}

function renderLinksArchiveHtml(state) {
  const source = state.watchLinksSource || 'cleaned';
  const baseList =
    source === 'shared'
      ? state.sharedLinks || []
      : source === 'all'
        ? [...(state.cleanedLinks || []), ...(state.sharedLinks || [])]
        : state.cleanedLinks || [];

  const categories = Array.from(new Set(baseList.map((x) => x.category).filter(Boolean))).sort();
  const intents = Array.from(new Set(baseList.map((x) => x.intent).filter(Boolean))).sort();
  const statuses = Array.from(new Set(baseList.map((x) => x.status).filter(Boolean))).sort();

  const q = (state.watchLinksQuery || '').trim().toLowerCase();
  const catFilter = state.watchLinksCategory || 'all';
  const intentFilter = state.watchLinksIntent || 'all';
  const statusFilter = state.watchLinksStatus || 'all';
  const sortMode = state.watchLinksSort || 'mentions';

  const filtered = baseList
    .filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (intentFilter !== 'all' && item.intent !== intentFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.category} ${item.subTag} ${item.intent} ${item.status} ${item.notes} ${item.sender} ${item.url}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortMode === 'newest') {
        return String(b.dateLogged || '').localeCompare(String(a.dateLogged || '')) || (b.mentionCount - a.mentionCount);
      }
      return (b.mentionCount - a.mentionCount) || String(b.dateLogged || '').localeCompare(String(a.dateLogged || ''));
    });

  const intentColor = (intent) => {
    const s = String(intent || '').toLowerCase();
    if (s.includes('wishlist') || s.includes('gift')) return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    if (s.includes('home')) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (s.includes('watch') || s.includes('buy')) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
  };

  const statusColor = (st) => {
    const s = String(st || '').toLowerCase();
    if (s.includes('watch price')) return 'bg-amber-500/15 text-amber-200 border-amber-500/30';
    if (s.includes('bought') || s.includes('done')) return 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30';
    return 'bg-slate-800 text-slate-300 border-slate-700';
  };

  const cardsHtml = filtered.length
    ? filtered
        .slice(0, 150)
        .map((item) => {
          const href = safeUrl(item.url);
          return `
            <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2.5">
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ${intentColor(item.intent)}">${esc(item.intent)}</span>
                    <span class="text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusColor(item.status)}">${esc(item.status)}</span>
                    ${item.mentionCount >= 2 ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">${item.mentionCount}× mentioned</span>` : ''}
                  </div>
                  <span class="text-[11px] text-slate-500">${esc(formatShortDate(item.dateLogged))}</span>
                </div>
                <h4 class="text-sm font-semibold text-white leading-snug">${esc(item.title)}</h4>
                <p class="text-xs text-slate-400">
                  ${esc(item.category)}${item.subTag ? ` · ${esc(item.subTag)}` : ''} · <span class="text-slate-300">${esc(item.sender)}</span>
                </p>
                ${item.notes ? `<p class="text-xs text-slate-300/90 bg-slate-950/70 border border-slate-800/80 rounded-lg px-2.5 py-1.5">${esc(item.notes)}</p>` : ''}
                ${(item.currentPrice || item.targetPrice) ? `
                  <div class="flex items-center gap-3 text-xs font-mono">
                    ${item.currentPrice ? `<span class="text-slate-300">Now: <strong class="text-white">${esc(item.currentPrice)}</strong></span>` : ''}
                    ${item.targetPrice ? `<span class="text-emerald-300">Target: <strong>${esc(item.targetPrice)}</strong></span>` : ''}
                  </div>
                ` : ''}
              </div>
              <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <span class="text-[10px] text-slate-500 truncate">${esc(item.sourceTab)}</span>
                ${href ? `
                  <a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg transition shrink-0">
                    <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                    <span>Open Link</span>
                  </a>
                ` : `<span class="text-[11px] text-slate-500 italic">Idea note (no URL)</span>`}
              </div>
            </div>
          `;
        })
        .join('')
    : `
      <div class="col-span-full bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-1.5">
        <p class="text-sm font-medium text-white">No matching gift ideas or links</p>
        <p class="text-xs text-slate-400">Try clearing your search or changing the Category / Intent filters.</p>
      </div>
    `;

  return `
    <div class="space-y-4">
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
            <button type="button" data-watch-links-source="cleaned" class="px-3 py-1.5 rounded-md font-medium transition ${source === 'cleaned' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">Actionable Archive (${(state.cleanedLinks || []).length})</button>
            <button type="button" data-watch-links-source="shared" class="px-3 py-1.5 rounded-md font-medium transition ${source === 'shared' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">Curated Index (${(state.sharedLinks || []).length})</button>
          </div>
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
            <button type="button" data-watch-links-sort="mentions" class="px-2.5 py-1 rounded-md font-medium transition ${sortMode === 'mentions' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}">Top Mentioned</button>
            <button type="button" data-watch-links-sort="newest" class="px-2.5 py-1 rounded-md font-medium transition ${sortMode === 'newest' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}">Newest</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div class="relative sm:col-span-2 lg:col-span-1">
            <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input id="input-watch-links-search" type="search" value="${esc(state.watchLinksQuery || '')}" placeholder="Search items, brands, notes..." class="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none" />
          </div>
          <select id="select-watch-links-cat" class="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500">
            <option value="all">All Categories</option>
            ${categories.map((c) => `<option value="${esc(c)}" ${catFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
          <select id="select-watch-links-intent" class="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500">
            <option value="all">All Intents</option>
            ${intents.map((i) => `<option value="${esc(i)}" ${intentFilter === i ? 'selected' : ''}>${esc(i)}</option>`).join('')}
          </select>
          <select id="select-watch-links-status" class="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500">
            <option value="all">All Statuses</option>
            ${statuses.map((s) => `<option value="${esc(s)}" ${statusFilter === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
          </select>
        </div>

        <p class="text-[11px] text-slate-400">Showing <strong class="text-slate-200">${Math.min(filtered.length, 150)}</strong> of ${filtered.length} matching items</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        ${cardsHtml}
      </div>
    </div>
  `;
}

// =============================================================================
// MAIN TAB RENDERER
// =============================================================================

export function renderWatchLinksTab(state, callbacks = {}, options = {}) {
  const root = document.getElementById('watch-panel-root');
  if (!root) return;

  const subView = state.watchSubView || 'youtube';
  const info = getAnthonyNotificationInfo(state);
  const sheetUrl = state.config.ANTHONY_SPREADSHEET_ID
    ? 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(state.config.ANTHONY_SPREADSHEET_ID) + '/edit'
    : 'https://docs.google.com/spreadsheets/';

  // Loading / Error states
  if (state.anthonyLoading && !state.anthonyLoaded) {
    destroyYouTubePlayer();
    root.innerHTML = `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
        <div class="inline-flex items-center gap-2.5 text-sm text-slate-200">
          <i data-lucide="loader-2" class="w-4 h-4 animate-spin text-rose-400"></i>
          <span>Loading Anthony's Watch Queue &amp; Shared Links...</span>
        </div>
      </div>
    `;
    return;
  }

  if (state.anthonyError && !state.anthonyLoaded) {
    destroyYouTubePlayer();
    root.innerHTML = `
      <div class="bg-slate-900 border border-rose-800/60 rounded-xl p-6 space-y-3">
        <p class="text-sm font-semibold text-rose-200">Could not load Watch &amp; Links Sheet</p>
        <p class="text-xs text-slate-400">${esc(state.anthonyError)}</p>
        <button type="button" id="btn-anthony-sync" class="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg transition">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
          <span>Retry Sync</span>
        </button>
      </div>
    `;
    return;
  }

  // Fast path: if we are already on the YouTube sub-tab and the player shell is mounted,
  // update only metadata + Up Next rail + counts without tearing down the active YouTube iframe!
  const filteredYt = getFilteredYouTubeQueue(state);
  let activeItem = filteredYt.find((q) => q.row === state.watchActiveVideoRow) || filteredYt[0] || null;
  if (activeItem) state.watchActiveVideoRow = activeItem.row;
  else state.watchActiveVideoRow = null;

  if (subView === 'youtube' && options.preservePlayer && document.getElementById('watch-yt-shell') && activeItem) {
    // Update badge counts in header sub-tabs
    const ytBadge = document.getElementById('watch-tab-badge-yt');
    if (ytBadge) ytBadge.textContent = String(info.unwatchedYtCount);
    const socBadge = document.getElementById('watch-tab-badge-social');
    if (socBadge) socBadge.textContent = String(info.unwatchedSocialCount);
    const linksBadge = document.getElementById('watch-tab-badge-links');
    if (linksBadge) linksBadge.textContent = String((state.cleanedLinks || []).length + (state.sharedLinks || []).length);

    renderYouTubeHeaderAndRail(state, activeItem, filteredYt);
    mountOrLoadYouTubeVideo(state, activeItem, callbacks);
    return;
  }

  // Full render of Watch & Links shell
  if (subView !== 'youtube' || !activeItem) {
    destroyYouTubePlayer();
  }

  const latestSyncBadge = info.latestSync
    ? `Last SMS sync: ${esc(info.latestSync.timestamp)}${info.latestSync.watchQueueAdded || info.latestSync.actionableAdded ? ` (+${info.latestSync.watchQueueAdded} watch · +${info.latestSync.actionableAdded} links)` : ''}`
    : state.anthonyLastSynced || 'Connected to Anthony Links Sheet';

  let bodyHtml = '';
  if (subView === 'youtube') {
    const typeFilter = state.watchYtFilter || 'all';
    bodyHtml = `
      <div id="watch-yt-shell" class="space-y-4">
        <div class="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-1.5">
            ${[
              { id: 'all', label: 'All YouTube' },
              { id: 'shorts', label: 'Shorts' },
              { id: 'videos', label: 'Videos' }
            ]
              .map((f) => {
                const active = typeFilter === f.id;
                return `<button type="button" data-watch-yt-filter="${f.id}" class="text-xs font-medium px-3 py-1.5 rounded-lg border transition ${
                  active
                    ? 'bg-rose-600 text-white border-rose-500'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }">${f.label}</button>`;
              })
              .join('')}
          </div>
          <div class="flex flex-wrap items-center gap-4">
            <label class="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input id="toggle-watch-autoadvance" type="checkbox" ${state.watchAutoAdvance ? 'checked' : ''} class="w-3.5 h-3.5 rounded accent-rose-500" />
              <span>Auto-Advance</span>
            </label>
            <label class="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input id="toggle-watch-show-watched" type="checkbox" ${state.watchShowWatched ? 'checked' : ''} class="w-3.5 h-3.5 rounded accent-indigo-500" />
              <span>Show Watched</span>
            </label>
          </div>
        </div>

        ${activeItem ? `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div class="lg:col-span-7 xl:col-span-8 bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-3">
              <div id="watch-yt-frame-box" class="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-slate-800 shadow-lg">
                <div id="watch-yt-player-mount" class="w-full h-full"></div>
                <div id="watch-yt-fallback" class="hidden absolute inset-0 z-20"></div>
              </div>
              <div id="watch-yt-meta"></div>
            </div>

            <div class="lg:col-span-5 xl:col-span-4 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div class="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-300">Up Next (${filteredYt.length})</h3>
                <span class="text-[11px] text-slate-500">Tap to play</span>
              </div>
              <div id="watch-yt-rail" class="p-2.5 space-y-2 max-h-[540px] overflow-y-auto"></div>
            </div>
          </div>
        ` : `
          <div class="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-2.5">
            <div class="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center justify-center mx-auto">
              <i data-lucide="check-circle-2" class="w-5 h-5"></i>
            </div>
            <h3 class="text-sm font-semibold text-white">You're all caught up on YouTube!</h3>
            <p class="text-xs text-slate-400">No unwatched videos match this filter. Toggle "Show Watched" to replay earlier clips.</p>
          </div>
        `}
      </div>
    `;
  } else if (subView === 'social') {
    bodyHtml = renderSocialClipsHtml(state);
  } else {
    bodyHtml = renderLinksArchiveHtml(state);
  }

  root.innerHTML = `
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 flex items-center justify-center shrink-0">
              <i data-lucide="play-circle" class="w-4 h-4"></i>
            </span>
            <div>
              <h2 class="text-sm sm:text-base font-semibold text-white">Watch &amp; Links — Anthony</h2>
              <p class="text-[11px] text-slate-400 mt-0.5">${latestSyncBadge}</p>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button id="btn-anthony-sync" type="button" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-lg transition">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${state.anthonyLoading ? 'animate-spin' : ''}"></i>
            <span>Sync</span>
          </button>
          <a href="${esc(sheetUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-lg transition">
            <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
            <span>Sheet</span>
          </a>
        </div>
      </div>

      <!-- Sub-tab Switcher -->
      <div class="grid grid-cols-3 gap-2">
        <button type="button" data-watch-subview="youtube" class="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
          subView === 'youtube'
            ? 'bg-rose-600/20 text-rose-200 border-rose-500/50'
            : 'bg-slate-950/70 text-slate-400 hover:text-slate-200 border-slate-800'
        }">
          <i data-lucide="youtube" class="w-3.5 h-3.5 shrink-0"></i>
          <span class="truncate">YouTube</span>
          <span id="watch-tab-badge-yt" class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-900/90 text-slate-200">${info.unwatchedYtCount}</span>
        </button>
        <button type="button" data-watch-subview="social" class="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
          subView === 'social'
            ? 'bg-fuchsia-600/20 text-fuchsia-200 border-fuchsia-500/50'
            : 'bg-slate-950/70 text-slate-400 hover:text-slate-200 border-slate-800'
        }">
          <i data-lucide="clapperboard" class="w-3.5 h-3.5 shrink-0"></i>
          <span class="truncate">Social Clips</span>
          <span id="watch-tab-badge-social" class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-900/90 text-slate-200">${info.unwatchedSocialCount}</span>
        </button>
        <button type="button" data-watch-subview="links" class="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
          subView === 'links'
            ? 'bg-indigo-600/20 text-indigo-200 border-indigo-500/50'
            : 'bg-slate-950/70 text-slate-400 hover:text-slate-200 border-slate-800'
        }">
          <i data-lucide="gift" class="w-3.5 h-3.5 shrink-0"></i>
          <span class="truncate">Gift &amp; Links</span>
          <span id="watch-tab-badge-links" class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-900/90 text-slate-200">${(state.cleanedLinks || []).length + (state.sharedLinks || []).length}</span>
        </button>
      </div>
    </div>

    ${bodyHtml}
  `;

  if (subView === 'youtube' && activeItem) {
    renderYouTubeHeaderAndRail(state, activeItem, filteredYt);
    mountOrLoadYouTubeVideo(state, activeItem, callbacks);
  }
}
