Make a \*\*surgical, non-breaking fix\*\* to the existing VANET / V2X web application.

\*\*STRICT RULE:\*\* Do NOT delete, rewrite, or break any existing working features—keep the Node.js + Socket.io backend, Quadtree spatial index, Min-Heap priority queue, `useRealtimeLocation` GPS hook, W3C tilt-compensated `useAccurateHeading` hook, 60fps imperative marker loop, vehicle registration modal, `nodeCategory`-based vehicle SVG icons, destination search bar/route, "Locate Me" button, zone radius slider (`0–2000m`), and Web Speech alerts intact.



Apply only these three targeted changes:



\### 1. Replace Carto Dark Tiles (API Key Error) with Keyless OpenStreetMap Tiles

\- Remove all Carto / `basemaps.cartocdn.com` tile URLs (which trigger an API key error).

\- Use a keyless MapLibre `StyleSpecification` (`version: 8`) backed by standard OpenStreetMap raster tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`, `tileSize: 256`, attribution `© OpenStreetMap contributors`).

\- Create a dark-dimmed look using \*\*only MapLibre `raster` layer paint properties\*\* (`'raster-brightness-min': 0.05`, `'raster-brightness-max': 0.62`, `'raster-saturation': -0.65`, `'raster-contrast': 0.18`) over a `#0b1220` background layer. Do NOT apply CSS `filter: invert(...)` on `.maplibregl-canvas`, because that inverts the colors of the Red, Yellow, and Green zones.



\### 2. Make Red, Yellow, and Green Zone Colors Vivid and Always Visible

\- Build `zone-source` as \*\*non-overlapping GeoJSON donut rings\*\* (outer ring CCW, inner hole ring reversed CW) so colors never blend into muddy brown:

&#x20; - `zone: 'GREEN'` = ring between `greenRadius` and `yellowRadius` (`fill-color: '#22c55e'`, `fill-opacity: 0.16`, `line-color: '#22c55e'`, `line-width: 2`).

&#x20; - `zone: 'YELLOW'` = ring between `yellowRadius` and `redRadius` (`fill-color: '#eab308'`, `fill-opacity: 0.22`, `line-color: '#facc15'`, `line-width: 2.5`).

&#x20; - `zone: 'RED'` = inner circle up to `redRadius` (`fill-color: '#ef4444'`, `fill-opacity: 0.30`, `line-color: '#ef4444'`, `line-width: 3`).

&#x20; - `zone: 'QUADTREE'` = dashed rectangle matching `greenRadius` (`line-color: '#94a3b8'`, `line-dasharray: \[4, 4]`, `line-width: 1.5`).

\- Keep strict nesting (`0 < redRadius < yellowRadius < greenRadius`; when `greenRadius === 0`, emit `features: \[]`).

\- Verify exact uppercase filter matching (`\['==', \['get', 'zone'], 'GREEN']`, `'YELLOW'`, `'RED'`, `'QUADTREE'`), add these layers \*\*after\*\* `osm-basemap` (never underneath it), and register them inside a helper called on both `map.on('load')` and `map.on('style.load')` so style reloads never wipe them out. Move `destination-route-line` above the zone fill layers if present.



\### 3. Add Floating Compass \& Speedometer HUDs Directly Inside the Map View

Create a standalone `MapHudOverlays` component mounted over the MapLibre canvas (using existing `currentHeadingRef`, `headingDeg`, `speedKmh`, `isHeadingUp`, `onToggleHeadingUp`, and highest `activeZoneLevel`—no new GPS or sensor listeners):

\- \*\*Compass HUD (Top-Right over map, clearing the search bar):\*\*

&#x20; - Circular dark glass dial with `N` (red), `S`, `E`, `W` and a red/slate needle.

&#x20; - Rotate directly via `roseRef.current.style.transform` inside `requestAnimationFrame` reading `currentHeadingRef.current` (NO CSS transitions): rotate `-heading` in `Heading-Up` mode (pointing to true North on the rotated map) and `0deg` in `North-Up` mode (while a cyan pointer rotates `+heading`).

&#x20; - Display `000° N/NE/E/SE/S/SW/W/NW` underneath, stop pointer/touch/mouse propagation, and clicking toggles `Heading-Up` / `North-Up`.

\- \*\*Speedometer HUD (Bottom-Left over map, clearing any bottom drawer and the "Locate Me" button):\*\*

&#x20; - Circular dark glass gauge (`pointer-events-none`) with a 270° SVG progress arc scaled `0–120 km/h`, tinted by the highest active threat zone (`#ef4444` Red, `#facc15` Yellow, `#22c55e` Green, `#06b6d4` Safe).

&#x20; - Show bold `tabular-nums` live speed value and `km/h` label underneath.



Output only the modified/new files (or targeted diffs) and confirm that existing files outside these three changes remain untouched.

