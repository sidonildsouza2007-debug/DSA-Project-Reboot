Make a \*\*surgical, non-breaking update\*\* to the existing VANET / V2X web application.

\*\*IMPORTANT:\*\* Do NOT delete, overwrite, or break any existing working features—preserve the Node.js + Socket.io backend, Quadtree spatial index, Min-Heap priority queue, real-time `watchPosition` GPS hook, W3C tilt-compensated `useAccurateHeading` hook, 60fps imperative marker/arrow loop, vehicle registration modal, `nodeCategory`-based vehicle SVG icons, "Locate Me" button, and Web Speech unlock.



Apply only these four targeted additions/fixes:



\---



\### 1. Fix Maps Not Showing (MapLibre GL JS / Mappls Tiles \& Container)

Diagnose and fix why the map canvas is blank or missing:

\- \*\*If using MapLibre GL JS:\*\*

&#x20; - Verify `import 'maplibre-gl/dist/maplibre-gl.css';` is imported.

&#x20; - Ensure the map wrapper `<div>` has explicit full-viewport dimensions (`position: absolute; inset: 0; width: 100%; height: 100%; min-height: 100dvh;`) so flex/grid parents cannot collapse it to `0px` height.

&#x20; - Guard initialization against React `StrictMode` double-mounting (`if (mapRef.current) return;`) and call `map.resize()` inside `map.on('load')` and a `ResizeObserver`.

&#x20; - Replace any failing or blocked style URL with a reliable keyless raster style (`version: 8`) using CartoDB Dark Matter tiles (`https://a.basemaps.cartocdn.com/dark\_all/{z}/{x}/{y}.png`, `b`, `c`) as primary, with an `error` listener that logs tile issues and offers a fallback toggle to OpenStreetMap standard tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`).

\- \*\*If the project uses Mappls (MapmyIndia) instead:\*\*

&#x20; - Check that the API key / OAuth token env var is defined, handle script load errors visibly, and if no valid Mappls key is configured, fall back cleanly to MapLibre GL JS with free raster tiles so the map displays immediately without requiring a paid key.



\---



\### 2. Three Concentric Zone Circles (Red, Yellow, Green) Using Research-Based Radii

Upgrade the existing single zone GeoJSON polygon source (`zone-source`) into three nested true-meter circles \*\*plus\*\* the optional dashed Quadtree bounding box—reading from `zoneRadiusRef.current` so the 60fps loop never resets them:

\- \*\*Stopping Sight Distance (SSD) Helper (`src/utils/zonePhysics.ts`):\*\*

&#x20; - Implement `calculateSSD(speedMs)` using typical engineering values ($t\_r = 2.0\\text{ s}$ reaction time, $a = 3.4\\text{ m/s}^2$ deceleration):

&#x20;   `ssd = speedMs \* 2.0 + (speedMs \* speedMs) / (2 \* 3.4)`

&#x20; - Compute the three nested visual zone radii from the user's current speed (`vSelf` in m/s) and outer slider (`greenZoneMax`, default `1000m`, range `0–2000m`):

&#x20;   - If `greenZoneMax === 0`, return empty GeoJSON `features: \[]`.

&#x20;   - `rawRed = clamp(calculateSSD(vSelf) \* 1.5 + 30, 80, 300)` (\~80 m stationary, \~141 m at 60 km/h, \~206 m at 80 km/h, \~284 m at 100 km/h).

&#x20;   - `rawYellow = clamp(rawRed \* 2.5, 250, 750)` (\~250 m stationary, \~353 m at 60 km/h, \~515 m at 80 km/h).

&#x20;   - `greenRadius = greenZoneMax` (controlled by the existing `0–2000m` slider).

&#x20;   - Enforce strict nesting so circles never overlap inverted: if `rawYellow >= greenRadius` or `rawRed >= rawYellow`, scale proportionally (`redRadius = greenRadius \* 0.30`, `yellowRadius = greenRadius \* 0.65`).

\- \*\*MapLibre Layer Styling (Ordered Bottom-to-Top on `zone-source`, filtering by `zone` property):\*\*

&#x20; 1. `zone-green-fill` / `zone-green-line`: fill `#22c55e` (opacity `0.08`), solid border `#22c55e` (width `1.5`).

&#x20; 2. `zone-yellow-fill` / `zone-yellow-line`: fill `#eab308` (opacity `0.13`), solid border `#facc15` (width `2`).

&#x20; 3. `zone-red-fill` / `zone-red-line`: fill `#ef4444` (opacity `0.20`), solid border `#ef4444` (width `2.5`).

&#x20; 4. `quadtree-box-outline`: no fill, dashed `#94a3b8` (`\[4, 4]`, width `1.2`, opacity `0.6`) matching `greenRadius`.

\- \*\*Add a compact legend pill\*\* showing live values: `RED: Xm • YEL: Ym • GRN: Zm`, and check `if (!map.getSource('zone-source'))` before adding sources/layers so existing updates never throw duplicate-source errors.



\---



\### 3. Speed-Based Warning Escalation (Current Node + Approaching Node)

Extend the existing CPA / voice warning engine (without breaking existing distance, relative direction, or Min-Heap sorting) to calculate zone severity from \*\*both\*\* the current vehicle's speed (`vA`) and the approaching vehicle's speed (`vB`):

\- \*\*Closing Speed \& Combined Braking Distance:\*\*

&#x20; - When converging ($\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel} < 0$), compute closing speed $v\_{close}$ along the line of sight (in m/s), Time-to-Collision/Approach $t\_{CPA}$ (seconds), and combined stopping distance:

&#x20;   `combinedSSD = calculateSSD(vA) + calculateSSD(vB)`

&#x20; - Assign each detected entity a live `zoneLevel`:

&#x20;   - \*\*`RED` (Critical):\*\* `distance <= Math.max(redRadius, combinedSSD)` \*\*OR\*\* `(isConverging \&\& tCPA <= 3)` \*\*OR\*\* (Emergency Vehicle inside `yellowRadius`).

&#x20;   - \*\*`YELLOW` (Caution):\*\* `distance <= Math.max(yellowRadius, combinedSSD \* 2)` \*\*OR\*\* `(isConverging \&\& tCPA <= 7)` \*\*OR\*\* (Red/Yellow Traffic Signal inside `yellowRadius` in Front cone).

&#x20;   - \*\*`GREEN` (Awareness):\*\* Inside `greenRadius` outside `RED`/`YELLOW` (shown in UI/map; voice alert only for Emergency Vehicles entering the Green Zone).

\- \*\*Speed-Aware Voice Alert Trigger (Integrated with 150m Rule):\*\*

&#x20; - Keep `lastAlertState = Map<nodeId, { distance: number, level: 'GREEN' | 'YELLOW' | 'RED' }>` in a `useRef`.

&#x20; - Speak a warning when:

&#x20;   1. A threatening node enters `RED` or `YELLOW` (or an Emergency Vehicle enters `GREEN`) for the first time, \*\*OR\*\*

&#x20;   2. Its `zoneLevel` \*\*escalates\*\* (`GREEN → YELLOW` or `YELLOW → RED`) — overriding the 150 m wait immediately, \*\*OR\*\*

&#x20;   3. It remains in `YELLOW`/`RED` and closes distance by at least \*\*150 meters\*\* since the last spoken warning.

&#x20; - Delete the node from `lastAlertState` when it exits `greenRadius`.

&#x20; - Include speed context and severity in spoken text:

&#x20;   - \*\*RED:\*\* `"Critical danger! \[VehicleType] \[VehicleNumber] closing fast from your \[Direction] at \[closingKmh] kilometers per hour, \[distance] meters away, impact in \[tCPA] seconds."`

&#x20;   - \*\*YELLOW:\*\* `"Caution: \[VehicleType] \[VehicleNumber] approaching from your \[Direction], \[distance] meters away, arriving in \[tCPA] seconds."`

&#x20; - Color-code each node row in the telemetry list (`Red` / `Yellow` / `Green` badge) matching its live `zoneLevel`.



\---



\### 4. Destination Search Bar \& Route Line (Keyless, Non-Blocking)

Add a floating \*\*Destination Search Bar\*\* at the top of the map wrapped in `z-30 pointer-events-auto` with `onPointerDown`, `onTouchStart`, and `onMouseDown` calling `e.stopPropagation()`:

\- \*\*Autocomplete Search:\*\* Query free OpenStreetMap \*\*Nominatim\*\* (`https://nominatim.openstreetmap.org/search?format=json\&limit=5\&q=...`) with a `450ms` debounce and `AbortController`. Display a clean dropdown of matching results (`display\_name`).

\- \*\*Set Destination Action:\*\*

&#x20; - Place a distinct \*\*Destination Pin marker\*\* (flag/pin SVG) on the map at `\[destLng, destLat]`.

&#x20; - Fetch driving route geometry from the free public \*\*OSRM API\*\* (`https://router.project-osrm.org/route/v1/driving/{userLng},{userLat};{destLng},{destLat}?overview=full\&geometries=geojson`) and render it on a separate MapLibre GeoJSON layer (`destination-route-line`, dashed/solid sky-blue line). If OSRM fails or times out, fall back gracefully to a dashed straight line between user and destination.

&#x20; - Show a compact \*\*Destination HUD card\*\* displaying the destination name, remaining route distance (`km` / `m`), estimated ETA (using OSRM duration or `distance / Math.max(currentSpeedMs, 8.3)` fallback), a \*\*"Show Route"\*\* button (calls `fitBounds` and pauses auto-follow cleanly), and a \*\*"Clear" (`×`)\*\* button that removes the pin and route without affecting live GPS, heading-up tracking, or the 3 zone circles.



\---



\### Deliverables

Output \*\*only the updated/new files\*\* (and concise line-level diffs where modifying existing files) so nothing else in the project gets altered, plus a short test checklist confirming: (1) map tiles render, (2) Red/Yellow/Green circles resize smoothly with speed and slider, (3) warnings escalate accurately with approaching speed, and (4) searching and setting a destination displays the pin, route, and ETA.

