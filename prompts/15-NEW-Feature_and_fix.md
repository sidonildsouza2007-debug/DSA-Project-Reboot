Make a \*\*surgical, non-breaking upgrade\*\* to \*\*Vehicle Detection and Accident Prevention\*\* (React + TypeScript + Vite + MapLibre GL JS + Node.js/Socket.io).

\*\*DO NOT\*\* break existing GPS (`watchPosition`), compass/heading fusion, 60fps marker interpolation, `RoadGraph` A\* routing, Quadtree, Min-Heap, or Web Speech unlock.



\### 1. PRIORITY #1 — Guarantee Red, Yellow, and Green Zones Are Always Visible

Treat zone rendering as a \*\*fail-loud, guaranteed-layer\*\* pipeline:

\- \*\*Never gate on `map.isStyleLoaded()` alone\*\* (slow OSM raster tiles can keep it `false`). Track `styleReadyRef.current` in both `load` and `style.load`, plus a `map.once('idle')` sync.

\- \*\*MapLibre `circle` + `fill` + `line` dual-render fallback:\*\* Maintain `zone-source` (GeoJSON `Polygon` rings in strict `\[lng, lat]` order, closed first=last) AND a `zone-centers-source` (`Point` feature with `redR`, `yellowR`, `greenR` in meters) so even if a GPU/driver drops polygon fills, concentric stroke rings and fills render cleanly.

\- \*\*Exact paint \& order (top of basemap, below vehicle markers):\*\* `zone-green-fill` (`#22c55e`, `0.18`) / `zone-green-line` (`2.5px`) → `zone-yellow-fill` (`#eab308`, `0.24`) / `zone-yellow-line` (`2.5px`) → `zone-red-fill` (`#ef4444`, `0.34`) / `zone-red-line` (`3px`) → `quadtree-box-outline` (dashed `#e2e8f0`). Remove any CSS `filter: invert()` on `.maplibregl-canvas`.

\- \*\*Startup \& zero-GPS fallback:\*\* If GPS is still acquiring, seed `zone-source` with a `fallbackZoneCenter` (or last cached `localStorage` coordinates) and `greenRadius = 1000` (clamped `50–2000`, never `0` unless user explicitly sets `0`). Re-run `syncZoneSource()` on `load`, `style.load`, `moveend`, GPS fix, and slider change.

\- \*\*On-screen Zone Diagnostics Badge:\*\* Show `Zones: 3 rings | R/Y/G m | src: OK/ERR` right inside the HUD/Zones tab so missing layers are immediately visible.



\### 2. Unified App + Login Role Selector (Vehicle / Traffic Sign / Traffic Signal)

Keep everything in \*\*one app\*\*, adding a login/role switcher on startup and in the navbar/header (persisted per session/role):

\- \*\*Login / Node Role Options:\*\*

&#x20; 1. \*\*Vehicle Node\*\* (existing `VEHICLE` / `EMERGENCY` flow).

&#x20; 2. \*\*Traffic Sign Node\*\* (`SIGN` — select from \*\*at least 10 real traffic signs\*\* with standard icons/codes: `STOP`, `GIVE\_WAY` / Yield, `SPEED\_LIMIT\_40`, `SPEED\_LIMIT\_60`, `SCHOOL\_ZONE`, `PEDESTRIAN\_CROSSING`, `SHARP\_TURN\_LEFT`, `SHARP\_TURN\_RIGHT`, `NO\_OVERTAKING`, `RAILWAY\_CROSSING`, `MERGE\_AHEAD`, `SLIPPERY\_ROAD`).

&#x20; 3. \*\*Traffic Signal Node\*\* (`SIGNAL` — \*\*static anchor mode\*\*: pins/locks the signal at its current or chosen `\[lng, lat]` so driving/phone movement does NOT drift the signal off the intersection; cycles `RED → GREEN → YELLOW` via your circular phase ring and lets the operator sync its signaling/timing state to a \*\*linked Sign/Signal ID\*\* so approaching nodes receive coordinated phase + sign warnings).

\- Broadcast `nodeRole`, `staticAnchor` (`lat, lng`), `signCode`, `signalPhase`, `linkedSignalId`, and `facingAngle` over Socket.io; render distinct static signal/sign markers on the map and trigger voice/HUD alerts for approaching vehicles.



\### 3. Search, Locate, and Google-Maps-Style Directions

\- \*\*Search \& Enter / Select Location:\*\* Debounced Nominatim search + pressing \*\*Enter\*\* selects the top result (or geocodes the query), drops a destination pin, and calls `flyTo` / `easeTo` to locate it immediately.

\- \*\*Start / Show Direction (G-Maps Behavior):\*\*

&#x20; - \*\*Show Direction (Preview):\*\* Computes the `RoadGraph` A\* + OSRM route (with direct-line fallback), draws `destination-route-casing` + `destination-route-line`, and fits bounds (`isFollowingUserRef.current = false`).

&#x20; - \*\*Start Navigation:\*\* Switches to active turn-by-turn HUD mode—locks camera onto the user (`isFollowingUserRef.current = true`, `bearing = smoothHeading`, pitch `45°`), shows next maneuver + remaining distance/ETA + live reroute if off-path, and includes \*\*Recenter\*\* and \*\*Exit Route\*\* controls.



\### Deliverables

Output only the new/modified files and targeted diffs, plus a 4-point verification checklist (zones visible at load \& move, role login switching, 10+ signs + static synced signal, search + Show Direction + Start).

