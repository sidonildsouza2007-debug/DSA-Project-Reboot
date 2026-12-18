Apply a \*\*surgical, non-breaking patch\*\* to \*\*Vehicle Detection and Accident Prevention\*\* (React + TypeScript + Vite + MapLibre GL JS + Node.js/Socket.io).

\*\*STRICT RULE:\*\* Preserve all existing working code: Socket.io telemetry, Quadtree, Min-Heap, `RoadGraph` A\* routing, `useRealtimeLocation` GPS hook, W3C tilt-compensated `useAccurateHeading`, working Red/Yellow/Green zone layers, `nodeCategory` vehicle SVG icons, destination search, and Web Speech alerts.



Implement \*\*only\*\* these three targeted fixes:



\---



\### 1. Lock the Node to the Exact Center of the Three Zone Rings

\- Create a single shared `centerAnchorRef` (`{ lng, lat, heading, speedMs }`) as the sole source of truth for the user marker, MapLibre zone polygons, and any fallback SVG ring overlay.

\- Initialize the user's `maplibregl.Marker` with `anchor: 'center'` and fixed square dimensions (zero outer margin/padding; apply `rotate(...)` \*\*only\*\* to the inner icon `<div>`).

\- In the 60fps `requestAnimationFrame` loop, pass that exact `\[lng, lat]` to:

&#x20; 1. `userMarker.setLngLat(\[lng, lat])`

&#x20; 2. `syncZoneLayers(map, lng, lat, computeZoneRadii(zoneRadiusRef.current, speedMs))`

&#x20; 3. Any SVG ring overlay via `map.project(\[lng, lat])` so the node stays dead-center at every zoom, pan, and rotation angle.



\---



\### 2. Google-Maps-Style Route Navigation on \*\*Navigate / Start\*\*

\- Mirror navigation state in synchronous refs (`isNavigatingRef`, `isFollowingUserRef`) so the 60fps camera loop reads live values immediately (no stale React closures).

\- Clicking \*\*Navigate / Start\*\* must:

&#x20; 1. Ensure the route is computed via `RoadGraph` A\* + OSRM (with direct-line fallback) and drawn on `destination-route-casing` + `destination-route-line`.

&#x20; 2. Set `isNavigatingRef.current = true` and `isFollowingUserRef.current = true`.

&#x20; 3. Transition smoothly into 3D driving view via `map.stop()` + `map.easeTo({ center: \[lng, lat], bearing: smoothHeading, pitch: 52, zoom: Math.max(map.getZoom(), 16.5), duration: 600 })`.

&#x20; 4. Show a top turn-by-turn \*\*Navigation HUD banner\*\* displaying the next maneuver/waypoint, remaining distance (`m`/`km`), live ETA, \*\*Recenter\*\*, and \*\*Exit Nav\*\* (resets `pitch: 0`, `isNavigatingRef.current = false`).

&#x20; 5. Continuously track distance to the route polyline; if the user drifts `> 60m` off-route, trigger an automatic silent reroute and speak a brief update.



\---



\### 3. Fix Traffic Sign \& Traffic Signal Nodes Not Showing on the Map

\- \*\*Normalize Role Schema (Backend + Frontend):\*\* Map `nodeRole === 'TRAFFIC\_SIGNAL'` → `nodeCategory: 'SIGNAL'` and `nodeRole === 'TRAFFIC\_SIGN'` → `nodeCategory: 'SIGN'` on every Socket.io emit/broadcast and incoming handler so signs/signals never fall through to `VEHICLE` or get filtered out.

\- \*\*Honor Static Anchors:\*\* When a `SIGNAL` node has `staticAnchor: true` with `anchorLat` / `anchorLng`, broadcast and render those pinned intersection coordinates instead of overwriting them with live phone GPS drift.

\- \*\*Broadcast \& Render Explicitly:\*\*

&#x20; - Server broadcasts all `SIGNAL` and `SIGN` nodes (excluding only the sender's own `socket.id`) with `{ id, nodeCategory, lat, lng, signCode, signalPhase, linkedSignalId, facingAngle, staticAnchor }`.

&#x20; - Frontend creates dedicated MapLibre markers (`anchor: 'center'`) for:

&#x20;   - \*\*`SIGNAL`:\*\* Glowing live `RED` / `YELLOW` / `GREEN` traffic light housing + `linkedSignalId` badge.

&#x20;   - \*\*`SIGN`:\*\* Matching real traffic sign badge (`STOP`, `GIVE\_WAY`, `SPEED\_LIMIT\_40`, `SPEED\_LIMIT\_60`, `SCHOOL\_ZONE`, `PEDESTRIAN\_CROSSING`, `SHARP\_TURN\_LEFT`, `SHARP\_TURN\_RIGHT`, `NO\_OVERTAKING`, `RAILWAY\_CROSSING`, `MERGE\_AHEAD`, `SLIPPERY\_ROAD`).

&#x20; - Keep existing `ApproachIntervalTree` + `ApproachLaneQueue` voice warnings firing for approaching vehicles and synced signal/sign IDs.



\---



\### Deliverables

Output only the modified/new files (minimal diffs) and confirm:

1\. User node stays dead-center inside Red/Yellow/Green rings at all zoom levels.

2\. \*\*Navigate / Start\*\* enters pitched 3D Google-Maps-style navigation with live ETA, maneuver banner, reroute, and clean \*\*Exit Nav\*\*.

3\. `SIGNAL` and `SIGN` nodes appear live on the map for all connected clients with static pinned positions and real sign/phase icons.

