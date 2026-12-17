Make a \*\*surgical, non-breaking update\*\* to the existing \*\*Vehicle Detection and Accident Prevention\*\* web application.

\*\*STRICT RULE:\*\* Do NOT delete or rewrite existing working code for Socket.io streaming, Quadtree spatial indexing, Min-Heap alerts, `RoadGraph` A\* routing, `useRealtimeLocation`, W3C tilt-compensated `useAccurateHeading`, 60fps imperative marker loop, vehicle SVG icons, keyless OpenStreetMap tiles, Compass/Speedometer HUDs, or Web Speech unlock.



Apply only these five targeted fixes and features:



\### 1. Fix Site Reloading, Cache Locking \& Startup Crash Recovery

\- Remove `overscroll-behavior: none` from `html, body` in global CSS so mobile pull-to-refresh reloading is not blocked (keep scrolling isolated inside the panel container).

\- Create `src/utils/hardReload.ts` exporting `hardReloadApp(resetStorage = false)` that unregisters any Service Workers, clears `window.caches`, optionally clears `localStorage`, and reloads with a cache-busting query string.

\- Wrap the root `<App />` inside a React \*\*ErrorBoundary\*\* with two recovery buttons: \*\*"Reload App"\*\* and \*\*"Reset Data \& Reload"\*\* (in case stale `localStorage` data breaks startup).



\### 2. Fix Zones Still Not Loading (Stop `map.isStyleLoaded()` From Blocking Updates)

\- Replace any `if (!map.isStyleLoaded()) return;` guard inside zone/route drawing helpers with a dedicated `styleReadyRef.current` boolean set to `true` inside BOTH `map.on('load')` and `map.on('style.load')` (because `map.isStyleLoaded()` stays `false` while individual OSM tiles are downloading or slow).

\- Add a one-time fallback check inside `map.once('idle', ...)` that ensures `zone-source` and `destination-route-source` exist and calls `source.setData(...)` with the latest `userLat`, `userLng`, `zoneRadiusRef.current`, and `speedMs` (defaulting `NaN`/missing speed to `0`).

\- Force strict ascending layer order via `map.moveLayer(id)` after `osm-basemap`: `zone-green-fill` → `zone-green-line` → `zone-yellow-fill` → `zone-yellow-line` → `zone-red-fill` → `zone-red-line` → `quadtree-box-outline` → `destination-route-casing` → `destination-route-line`.

\- Display a compact diagnostic status pill in the \*\*Zones \& Alerts\*\* tab (`Layer: READY/WAITING • Features: N • R/Y/G meters • GPS: lat,lng`).



\### 3. Fix "Show Route" Button Being Overridden by the 60fps Loop

\- Track `isFollowingUser` inside a `useRef` (`isFollowingUserRef.current = isFollowingUser`) so the 60fps `requestAnimationFrame` camera loop always reads the synchronous live ref value—NOT a stale React state closure.

\- Inside the \*\*"Show Route"\*\* button handler:

&#x20; 1. Synchronously set `isFollowingUserRef.current = false` AND `setIsFollowingUser(false)` BEFORE calling `fitBounds` so the next animation frame never snaps back to the user via `map.jumpTo()`.

&#x20; 2. If a destination is set but `routeResult` is missing, call `computeSafestRoute(...)` inline (falling back to the direct edge if OSRM fails).

&#x20; 3. Call `ensureZoneAndRouteLayers(map)` (using `styleReadyRef`), set the `destination-route-source` GeoJSON `LineString` (`\[lng, lat]\[]`), call `map.resize()`, and run `map.fitBounds(bounds, { padding: safePad, bearing: 0, maxZoom: 16, duration: 500 })`.

&#x20; 4. Show a clear inline status toast if destination or GPS fix is missing instead of failing silently.



\### 4. Add a Persistent Navigation Bar (Without Unmounting the Map)

\- Create `src/components/AppNavbar.tsx` displaying brand title \*\*`Vehicle Detection and Accident Prevention`\*\*, current node mode badge (`VEHICLE` / `EMERGENCY` / `SIGNAL` / `SIGN`), Voice Mute toggle, \*\*"Reload"\*\* cache-clearing button, and responsive tab buttons:

&#x20; - \*\*`Live Map`\*\* (expands the live map view)

&#x20; - \*\*`Zones \& Alerts`\*\* (shows Zone Radius slider `0–2000m`, live RED/YELLOW/GREEN radii breakdown, layer status pill, and active sorted threats list)

&#x20; - \*\*`Route`\*\* (shows Destination search bar, \*\*Show Route\*\* button, ETA/distance, and `RoadGraph` A\* stats: nodes/visited/hazards avoided)

&#x20; - \*\*`Signal / Sign`\*\* (configure this device as a Traffic Signal or Traffic Sign node and inspect live approaching vehicles)

&#x20; - \*\*`Settings`\*\* (edit Vehicle Number/Type, Compass calibration offset `-180°` to `+180°`, Test Voice, Reset Data \& Reload)

\- \*\*CRITICAL:\*\* Keep the MapLibre container `<main>` permanently mounted in the DOM (never conditionally unmount it on tab change) so live GPS, WebSockets, zones, and markers stay alive across tabs; call `mapRef.current?.resize()` when switching back to `Live Map`.



\### 5. Traffic Light / Signal \& Traffic Sign Node Role + New Data Structures

Extend node mode support across both backend (`server.js`) and frontend so any device can act as a \*\*Traffic Signal (`SIGNAL`)\*\* or \*\*Traffic Sign (`SIGN`)\*\* RSU node:

\- Create `src/dsa/signalApproachEngine.ts` (and equivalent module on the server) implementing:

&#x20; 1. \*\*`SignalPhaseRing` (Circular Doubly Linked List):\*\* Manages `RED ⇄ GREEN ⇄ YELLOW ⇄ RED` cycling with configurable phase durations (`redSec`, `greenSec`, `yellowSec`), live countdown timer, and instant manual phase override buttons (`RED`, `YELLOW`, `GREEN`).

&#x20; 2. \*\*`ApproachIntervalTree` (Augmented Interval BST):\*\* Indexes each Signal/Sign's active \*\*approach-heading corridor\*\* (`(facingAngle + 180) % 360 ± halfConeDeg`), splitting wrap-around ranges across `360°/0°` into `\[low, 360]` and `\[0, high]`, and querying matching signals for any vehicle heading in $O(\\log M + K)$ time. Also verify the vehicle is geographically in front of the signal face (`absAngleDiff(bearing(signal → vehicle), facingAngle) <= 65°`) so vehicles that already passed the light are ignored.

&#x20; 3. \*\*`ApproachLaneQueue` (FIFO Queue):\*\* Tracks incoming vehicles approaching a Signal/Sign RSU node ordered by distance, computing ETA and \*\*violation risk\*\* using Stopping Sight Distance (`v \* 2.0 + v² / 6.8`).

\- \*\*UI in the `Signal / Sign` Tab:\*\*

&#x20; - Role selector (`Vehicle / Emergency` | `Traffic Signal` | `Traffic Sign`).

&#x20; - For `Traffic Signal`: Live glowing RED/YELLOW/GREEN light widget with countdown, phase duration inputs, manual override buttons, \*\*Facing Angle slider (`0°–359°`)\*\* with a \*\*"Use Current Compass"\*\* button, cone width slider, and trigger radius (`50m–600m`).

&#x20; - For `Traffic Sign`: Sign type dropdown (`STOP`, `SCHOOL\_ZONE`, `SPEED\_LIMIT\_40`, `SHARP\_TURN`, `PEDESTRIAN\_CROSSING`), Facing Angle, and trigger radius.

&#x20; - Display the live \*\*`ApproachLaneQueue`\*\* table showing approaching vehicles (`Vehicle Type`, `Vehicle Number`, `Speed`, `Distance`, `ETA`, and `VIOLATION RISK` badge).

\- \*\*Bidirectional Voice Warnings (using existing Web Speech manager \& 150m/escalation gate):\*\*

&#x20; - Approaching \*\*Vehicle node\*\* receives voice warnings (e.g., \*"Critical! Red traffic signal in 140 meters. Brake immediately."\* or \*"Slow down! Speed limit 40 sign in 120 meters."\*).

&#x20; - \*\*Signal / Sign RSU node\*\* displays and announces incoming hazard vehicles (e.g., \*"Red light risk! Car KA-19-AB-1234 approaching at 58 kilometers per hour, 110 meters away."\*).

\- Broadcast `SIGNAL` / `SIGN` phase changes and `facingAngle` live over Socket.io so nearby phones see the glowing live signal/sign icon and directional cone on the map immediately.



Output only the new/modified files (and targeted diffs where touching existing files) so nothing else breaks.

