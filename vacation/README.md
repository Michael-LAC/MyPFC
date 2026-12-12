# Virginia Holiday Trip Companion (Dec 15–23, 2026)

Mobile-first dark-theme itinerary, budget tracker, interactive day route map, and Historic Holiday Pass companion for Richmond, Williamsburg, and Yorktown.

## Folder Structure

- `index.html` — App layout, header, day map container, bottom dock, and modal sheets
- `css/styles.css` — Dark-glass theme, timeline rail, draggable 30-min wheel picker, and dark Leaflet overrides
- `js/data.js` — Trip schedule, verified venue coordinates, Walk/Drive Google Maps links, Historic Holiday Pass perks, nearby options, and to-do items
- `js/map.js` — Interactive Leaflet day map with ArcGIS Dark/Streets basemap toggle, numbered route pins, and live optional-stop syncing
- `js/app.js` — LocalStorage state, dynamic budget math, swipe navigation, wheel time picker, and itinerary export

## How to Run

- **Quickest:** Double-click `index.html` to open directly in any modern browser (uses standard scripts, so it works over `file://` with no build step).
- **Local dev server (optional):** Run `python3 -m http.server 8080` in this folder and visit `http://localhost:8080`.
- **Static hosting:** Upload the folder as-is to GitHub Pages, Netlify, or any static host.
