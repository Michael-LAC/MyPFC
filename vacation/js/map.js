// Interactive Leaflet Day Route Map (ArcGIS Dark Gray & Street Tiles)

// Interactive Embedded Leaflet Map (ArcGIS keyless tiles)
let leafletMap = null;
let mapTileGroup = null;
let mapMarkerGroup = null;
let activeTileStyle = null;

function ensureLeafletMap() {
  if (!window.L) return null;
  if (!leafletMap) {
    leafletMap = L.map('dayLeafletMap', {
      zoomControl: true,
      scrollWheelZoom: false
    }).setView([37.5443, -77.4453], 13);
    mapTileGroup = L.layerGroup().addTo(leafletMap);
    mapMarkerGroup = L.layerGroup().addTo(leafletMap);
  }
  if (activeTileStyle !== state.mapStyle) {
    mapTileGroup.clearLayers();
    if (state.mapStyle === 'streets') {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Esri'
      }).addTo(mapTileGroup);
    } else {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 16,
        attribution: 'Esri'
      }).addTo(mapTileGroup);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 16,
        attribution: ''
      }).addTo(mapTileGroup);
    }
    activeTileStyle = state.mapStyle;
  }
  return leafletMap;
}

function makePinIcon(label, cls) {
  return L.divIcon({
    className: '',
    html: `<div class="map-pin ${cls}">${label}</div>`,
    iconSize: cls.includes('ghost') ? [18, 18] : [26, 26],
    iconAnchor: cls.includes('ghost') ? [9, 9] : [13, 13],
    popupAnchor: [0, -14]
  });
}

function renderDayMap(day, items, nearbyList) {
  const map = ensureLeafletMap();
  if (!map || !mapMarkerGroup) return;
  mapMarkerGroup.clearLayers();

  const isTravelDay = day.id === '2026-12-16' || day.id === '2026-12-23';
  const focusBtn = document.getElementById('mapFocusBtn');
  const nearbyToggleBtn = document.getElementById('mapNearbyToggleBtn');
  const styleBtn = document.getElementById('mapStyleBtn');

  if (isTravelDay) {
    focusBtn.classList.remove('hidden');
    focusBtn.textContent = state.focusRichmond ? 'Show Full Route' : 'Focus Richmond';
  } else {
    focusBtn.classList.add('hidden');
  }

  if (nearbyList.length > 0) {
    nearbyToggleBtn.classList.remove('hidden');
    nearbyToggleBtn.textContent = state.previewNearby ? 'Hide Unchecked' : 'Preview All Nearby';
    nearbyToggleBtn.className = state.previewNearby
      ? 'px-2 py-1 rounded-lg bg-amber-400/20 border border-amber-400/35 text-[10px] font-bold text-amber-200 transition'
      : 'px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] font-semibold text-zinc-300 transition';
  } else {
    nearbyToggleBtn.classList.add('hidden');
  }

  styleBtn.textContent = state.mapStyle === 'dark' ? 'Streets' : 'Dark Map';

  const activeStops = [];
  const seenCoords = new Set();

  // 1. Main included itinerary stops
  let seq = 0;
  items.forEach(item => {
    if (!isStopIncluded(item.id)) return;
    const cKey = ITEM_COORD_KEY[item.id];
    if (!cKey || !COORDS[cKey]) return;
    if (isTravelDay && state.focusRichmond && !RICHMOND_KEYS.has(cKey)) return;
    seq += 1;
    let [lat, lng] = COORDS[cKey];
    const sig = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seenCoords.has(sig)) { lat += 0.00045; lng += 0.00045; }
    seenCoords.add(sig);

    const dirUrl = item.travel ? mapsDirUrl(item.travel.origin, item.travel.dest, item.travel.mode) : '';
    const popupHtml = `
      <div style="min-width:160px">
        <div style="font-weight:800;color:#fff;margin-bottom:2px">${seq}. ${escapeHtml(item.title)}</div>
        <div style="color:#34d399;font-size:11px;font-weight:600;margin-bottom:4px">${escapeHtml(state.times[item.id] || item.time)} · ${getItemCost(item) === 0 ? 'Free' : fmt(getItemCost(item))}</div>
        ${dirUrl ? `<a href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;font-weight:700;text-decoration:none">Open in Google Maps →</a>` : ''}
      </div>
    `;
    const marker = L.marker([lat, lng], {
      icon: makePinIcon(String(seq), item.anthonyPick ? 'map-pin-star' : 'map-pin-main')
    }).bindPopup(popupHtml);
    marker.addTo(mapMarkerGroup);
    activeStops.push([lat, lng]);
  });

  // 2. Checked optional/nearby items (+ optional ghost preview)
  let addedOptCount = 0;
  nearbyList.forEach(nd => {
    const cKey = nd.coordKey;
    if (!cKey || !COORDS[cKey]) return;
    if (isTravelDay && state.focusRichmond && !RICHMOND_KEYS.has(cKey)) return;
    const checked = Boolean(state.selectedNearby && state.selectedNearby[nd.id]);
    if (!checked && !state.previewNearby) return;

    let [lat, lng] = COORDS[cKey];
    const sig = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seenCoords.has(sig)) { lat -= 0.0005; lng += 0.00055; }
    seenCoords.add(sig);

    const dirUrl = mapsDirUrl(nd.origin, nd.dest, nd.mode);
    const popupHtml = `
      <div style="min-width:165px">
        <div style="font-weight:800;color:#fff;margin-bottom:2px">${escapeHtml(nd.name)}</div>
        <div style="color:${checked ? '#c4b5fd' : '#fde68a'};font-size:11px;font-weight:600;margin-bottom:4px">${escapeHtml(nd.deal)}</div>
        <div style="font-size:10px;color:#a1a1aa;margin-bottom:5px">${nd.mode === 'walk' ? 'Walk' : 'Drive'} ${escapeHtml(nd.eta)} from ${escapeHtml(nd.from)}</div>
        <a href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;font-weight:700;text-decoration:none">Directions →</a>
      </div>
    `;
    const marker = L.marker([lat, lng], {
      icon: makePinIcon(checked ? '+' : '•', checked ? 'map-pin-opt' : 'map-pin-ghost')
    }).bindPopup(popupHtml);
    marker.addTo(mapMarkerGroup);

    if (checked) {
      addedOptCount += 1;
      activeStops.push([lat, lng]);
    } else if (state.previewNearby) {
      activeStops.push([lat, lng]);
    }
  });

  // Draw subtle dashed route line connecting active stops
  if (activeStops.length >= 2) {
    L.polyline(activeStops, {
      color: '#34d399',
      weight: 2.5,
      opacity: 0.72,
      dashArray: '6, 6'
    }).addTo(mapMarkerGroup);
  }

  const sub = document.getElementById('mapSubtitle');
  const regionNote = (isTravelDay && state.focusRichmond) ? 'Richmond stops' : 'Today\'s route';
  sub.textContent = `${regionNote}: ${seq} planned${addedOptCount > 0 ? ' + ' + addedOptCount + ' optional' : ''}`;

  setTimeout(() => {
    map.invalidateSize();
    if (activeStops.length === 1) {
      map.setView(activeStops[0], 14);
    } else if (activeStops.length > 1) {
      map.fitBounds(L.latLngBounds(activeStops), { paddingTopLeft: [48, 32], paddingBottomRight: [32, 32], maxZoom: 15 });
    }
  }, 40);
}
