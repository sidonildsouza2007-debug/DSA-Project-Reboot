Make a \*\*surgical, non-breaking fix\*\* to the existing VANET / V2X web application.

\*\*STRICT RULE:\*\* Do NOT delete or rewrite existing working code for Socket.io telemetry, Quadtree spatial indexing, Min-Heap alerts, `useRealtimeLocation`, W3C tilt-compensated `useAccurateHeading`, 60fps marker loop, vehicle registration, `nodeCategory`-based vehicle SVG icons, locked viewport scrolling, non-overlapping HUD layout, on-map Compass/Speedometer, or Web Speech alerts.



Apply only these four targeted changes:



\### 1. Rename Project Everywhere

Change the application name everywhere (no old VANET/template titles left) to:

\*\*`Vehicle Detection and Accident Prevention`\*\*

Update: `index.html` `<title>`, `public/manifest.json` (`name` + `short\_name: "VDAP"`), header brand title, registration modal heading, frontend/backend `package.json` `name` fields, and `server.js` health-check/startup logs.



\### 2. Force Red, Yellow, and Green Zone Circles to Always Render on Top of Map Tiles

\- Create/update `ensureZoneAndRouteLayers(map)` and call it on BOTH `map.on('load')` and `map.on('style.load')` (guarded with `map.isStyleLoaded()`).

\- Verify all GeoJSON coordinates use strict \*\*`\[lng, lat]`\*\* order (NOT `\[lat, lng]`) and guard against `NaN`, out-of-range coordinates (`|lat| > 90`, `|lng| > 180`), and `radius <= 0`. If `greenRadius` is accidentally `<= 5`, treat it as kilometers and convert to meters (`\* 1000`).

\- Use \*\*three plain single-ring closed Polygons\*\* (no donut holes) on `zone-source` — `GREEN` (`#22c55e`, opacity `0.18`, line `2.5`), `YELLOW` (`#eab308`, opacity `0.24`, line `2.5`), `RED` (`#ef4444`, opacity `0.34`, line `3`) — plus dashed `QUADTREE` outline (`#cbd5e1`).

\- Explicitly call `map.moveLayer(id)` (no second arg) in ascending stack order after adding layers: `zone-green-fill` → `zone-green-line` → `zone-yellow-fill` → `zone-yellow-line` → `zone-red-fill` → `zone-red-line` → `quadtree-box-outline` → `destination-route-casing` → `destination-route-line`.

\- Also log a one-time console warning if `zone-source` is missing or empty when valid GPS coordinates arrive, and ensure `updateZoneSource(...)` runs immediately on first valid GPS fix, slider change, and style load. Remove any CSS `filter: invert(...)` on `.maplibregl-canvas`.



\### 3. Implement DSA Route Mapping (`RoadGraph` + `MinHeap` + `A\* Search`)

Create `src/dsa/routeGraph.ts` to power destination routing using proper data structures:

\- \*\*`RoadGraph` (Weighted Directed Graph via Adjacency List `Map<nodeId, GraphEdge\[]>`)\*\*: Store intersections keyed by rounded `${lat.toFixed(5)},${lng.toFixed(5)}` so shared intersections across alternative routes merge into common vertices.

\- \*\*`MinHeap<T>` Priority Queue + `findSafestPathAStar(startId, goalId, hazardPenaltyFn)`\*\*: Use admissible heuristic `haversineMeters(n, goal) / 33.3` (seconds at \~120 km/h) to find the fastest + safest path in $O((V+E)\\log V)$. Allow `hazardPenaltyFn(fromNode, toNode)` to query active \*\*RED/YELLOW/EMERGENCY\*\* zone nodes from the spatial index/live node list and add time penalties to edges near active hazards.

\- \*\*`computeSafestRoute(userLat, userLng, destLat, destLng, hazardPenaltyFn)`\*\*: Fetch alternative driving routes from OSRM (`?alternatives=true\&overview=full\&geometries=geojson`, 7s timeout), load all `\[lng, lat]` vertices into `RoadGraph`, run A\\\* with live hazard penalties, and return `{ nodes, coordinates, totalDistanceMeters, totalDurationSeconds, totalHazardPenalty, visitedCount, source }`. If OSRM fails or returns empty, insert a direct fallback edge into `RoadGraph` and return that path so routing never breaks silently.

\- Maintain a compact DSA badge in the Destination HUD showing `Nodes / Visited / Hazards Avoided` (and `"Direct Fallback"` if offline).



\### 4. Fix the "Show Route" Button \& Mobile `fitBounds`

\- Ensure the \*\*"Show Route"\*\* button has `type="button"`, `pointer-events-auto`, and calls `e.stopPropagation()` on `onClick`, `onPointerDown`, and `onTouchStart`.

\- Clicking \*\*"Show Route"\*\* must:

&#x20; 1. Ensure `routeResult` exists (compute it via `computeSafestRoute` if a destination is set but route isn't built yet).

&#x20; 2. Call `ensureZoneAndRouteLayers(map)` and update `destination-route-source` with the `LineString` (`\[lng, lat]\[]`).

&#x20; 3. Set `isFollowingUser = false` so the 60fps GPS camera loop does not snap back off the route.

&#x20; 4. Build a `maplibregl.LngLatBounds` from all `\[lng, lat]` route points, guard `!bounds.isEmpty()`, call `map.resize()`, and call `map.fitBounds(bounds, { padding: safePad, bearing: 0, maxZoom: 16, duration: 500 })` where `safePad = Math.max(20, Math.min(56, Math.floor(Math.min(width, height) \* 0.14)))` so short mobile panes never crash.

&#x20; 5. Show a clear error/status toast if GPS location or destination is missing instead of silently doing nothing.



Output only the modified/new files (with concise line-level diffs where touching existing files) so nothing else breaks.

