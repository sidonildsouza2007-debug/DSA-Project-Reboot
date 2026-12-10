Build a complete, deployable full-stack \*\*Vehicular Ad-Hoc Network (VANET) / V2X Real-Time Node \& Zone Alert Web Application\*\* for a Data Structures and Algorithms (DSA) project.



\### 1. System Architecture \& Deployment Stack

\- \*\*Operating Mode:\*\* Real-time live GPS and device sensor mode ONLY. Do NOT include any simulation mode, virtual node spawners, joysticks, or mock vehicles.

\- \*\*Frontend (Mobile-Friendly PWA):\*\* React, TypeScript, Vite, Tailwind CSS, \*\*MapLibre GL JS\*\* (free OpenStreetMap raster tiles—no API keys required), Browser Geolocation API (`navigator.geolocation.watchPosition`), Device Orientation API (`deviceorientationabsolute` / `deviceorientation`), and Web Speech API (`window.speechSynthesis`).

\- \*\*Backend (Central Server):\*\* Node.js, Express, Socket.io (real-time bidirectional telemetry), CORS.

\- \*\*Deployment Ready:\*\* Configure `VITE\_SERVER\_URL` and `PORT` environment variables so the frontend deploys cleanly to Vercel/Netlify (HTTPS required for mobile GPS, Compass, and Speech APIs) and the backend deploys cleanly to Render/Railway.



\---



\### 2. Startup Vehicle Registration \& Permission Unlock

\- Display a clean onboarding modal on load (persisted in `localStorage`, plus an \*\*"Edit Vehicle"\*\* button in the header) requiring:

&#x20; - \*\*Vehicle Number\*\* (e.g., `KA-19-AB-1234`)

&#x20; - \*\*Vehicle Type\*\* selector with icons: `Car`, `Two-Wheeler / Bike`, `Bus / Truck`, `Ambulance`, `Fire Truck`, `Police`

\- Selecting `Ambulance`, `Fire Truck`, or `Police` automatically sets `nodeType: 'EMERGENCY'` so nearby users inside the zone receive top-priority emergency alerts.

\- Clicking \*\*"Start Driving"\*\* inside this modal must simultaneously:

&#x20; 1. Unlock mobile browser speech by speaking `"Voice alerts enabled"` via `window.speechSynthesis`.

&#x20; 2. Request compass sensor access via `DeviceOrientationEvent.requestPermission()` when supported (iOS Safari).



\---



\### 3. Core Data Structures \& Algorithms (Backend \& Engine)

Implement these explicit DSA modules in dedicated, well-commented files:

1\. \*\*Spatial Index (`Quadtree` or `Geohash + Hash Map`):\*\*

&#x20;  - Index all active vehicles, emergency vehicles, traffic signals, and traffic signs.

&#x20;  - Query entities inside the user's configurable detection zone (\*\*0m to 2000m\*\*, \*\*default 1000m\*\*) in $O(\\log N + K)$ or $O(1)$ average time instead of $O(N^2)$ brute force.

2\. \*\*Directional Time-to-Reach \& Relative Quadrant Engine:\*\*

&#x20;  - \*\*Surface Distance:\*\* Compute distance $d$ (in meters) via the \*\*Haversine formula\*\* and exclude entities where $d > \\text{zoneRadius}$.

&#x20;  - \*\*Relative Direction (`Front`, `Back`, `Left`, `Right`):\*\*

&#x20;    - Compute forward bearing $\\beta$ ($0^\\circ\\text{–}360^\\circ$) from User A to Entity B and relative angle against User A's heading $\\theta\_A$:

&#x20;      $$\\Delta\\theta = ((\\beta - \\theta\_A + 540) \\bmod 360) - 180$$

&#x20;    - Map $\\Delta\\theta$ to four quadrants:

&#x20;      - \*\*Front:\*\* $-45^\\circ \\le \\Delta\\theta \\le +45^\\circ$

&#x20;      - \*\*Right:\*\* $+45^\\circ < \\Delta\\theta < +135^\\circ$

&#x20;      - \*\*Left:\*\* $-135^\\circ < \\Delta\\theta < -45^\\circ$

&#x20;      - \*\*Back:\*\* $\\Delta\\theta \\ge +135^\\circ$ or $\\Delta\\theta \\le -135^\\circ$

&#x20;  - \*\*2D Velocity Vectors \& Closest Point of Approach (CPA):\*\*

&#x20;    - Convert speed $v$ ($\\text{m/s}$) and heading $\\theta$ into 2D Cartesian velocity components: $v\_x = v \\sin(\\theta)$, $v\_y = v \\cos(\\theta)$.

&#x20;    - Compute relative position $\\vec{P}\_{rel} = \\vec{P}\_B - \\vec{P}\_A$ (in meters East/North) and relative velocity $\\vec{V}\_{rel} = \\vec{V}\_B - \\vec{V}\_A$.

&#x20;    - If $\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel} < 0$ (converging), compute Time to CPA:

&#x20;      $$t\_{CPA} = -\\frac{\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel}}{\\|\\vec{V}\_{rel}\\|^2}$$

&#x20;      and minimum separation distance:

&#x20;      $$d\_{CPA} = \\|\\vec{P}\_{rel} + \\vec{V}\_{rel} \\cdot t\_{CPA}\\|$$

&#x20;    - If $d\_{CPA} < 15\\text{ meters}$, flag an approaching-vehicle alert with exact \*\*Time-to-Reach\*\* $= t\_{CPA}$ seconds.

&#x20;  - \*\*Stationary Signs \& Signals:\*\* For static traffic signals and signs ($\\vec{V}\_B = 0$), trigger alerts when they fall inside the \*\*Front\*\* cone ($\\pm 25^\\circ$) and estimate arrival time as $t = d / v\_A$.

3\. \*\*Alert Priority Queue (`Min-Heap`):\*\*

&#x20;  - Rank active zone threats using a custom `MinHeap` class:

&#x20;    - Priority 1: Emergency Vehicles inside zone (any direction)

&#x20;    - Priority 2: Converging Vehicles ($d\_{CPA} < 15\\text{m}$) ordered by lowest $t\_{CPA}$

&#x20;    - Priority 3: Red/Yellow Traffic Signals in Front cone

&#x20;    - Priority 4: Traffic Signs in Front cone



\---



\### 4. Resilient Real-Time GPS \& Sensor-Fused Heading Engine

1\. \*\*Continuous High-Accuracy GPS (`useRealtimeLocation` hook):\*\*

&#x20;  - Run `navigator.geolocation.watchPosition` with `{ enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }`.

&#x20;  - Store `socket`, `vehicleNumber`, `vehicleType`, `smoothHeading`, and `zoneRadius` in `useRef`s so `watchPosition` never unmounts or restarts on state changes. Include a `2-second` auto-restart retry inside the error callback if a cold satellite timeout occurs.

&#x20;  - Reject sudden coarse cell-tower/Wi-Fi fallbacks (`accuracy > 100m`) once a tight GPS lock (`< 40m`) is achieved.

&#x20;  - If `coords.speed` is `null`, calculate live speed in `m/s` and `km/h` from consecutive Haversine GPS displacements divided by elapsed time (filtering stationary drift `< 1.5m`).

&#x20;  - Immediately emit `{ lat, lng, speed, heading, vehicleNumber, vehicleType, nodeType, zoneRadius, timestamp }` to the Socket.io server on every GPS fix, and display a `LIVE GPS • Fix #N • ±Xm` status pill in the header.

2\. \*\*Accurate Tilt-Compensated Heading (`useAccurateHeading` hook):\*\*

&#x20;  - \*\*Moving Priority (GPS Course-Over-Ground):\*\* Whenever GPS displacement is $\\ge 3\\text{ meters}$, compute Haversine movement bearing (or use `coords.heading` if `speed > 1.5 m/s`) and ignore magnetometer readings for 3 seconds so vehicle metal/electronics do not distort direction.

&#x20;  - \*\*Stationary Priority (3D Tilt-Compensated Compass):\*\* Reject non-absolute `deviceorientation` events (`event.absolute !== true`) on Android so relative device angles never overwrite true North. Use `webkitCompassHeading` on iOS Safari, and `deviceorientationabsolute` on Android Chrome with 3D tilt compensation (`alpha`, `beta`, `gamma` + `screen.orientation.angle`, switching to the back-camera vector `-Z` when `|cos(beta)| < 0.25` for upright car mounts).

&#x20;  - Smooth angles via shortest-arc delta `((target - current + 540) % 360) - 180` inside a 60fps `requestAnimationFrame` loop (`alpha = 0.14`, `0.3°` deadband) and display both degrees (`0°–359°`) and cardinal direction (`N, NE, E, SE, S, SW, W, NW`).



\---



\### 5. Smooth 60fps Map, Dynamic Zone Circle \& Vehicle-Type Node Icons

1\. \*\*Heading-Up Rotation \& Camera Follow:\*\*

&#x20;  - Rotate the map smoothly to `smoothHeading` in `Heading-Up` mode using `map.jumpTo({ center, bearing })` driven by the 60fps loop (never use `easeTo` on continuous sensor ticks).

&#x20;  - Pause auto-follow ONLY when a user physically drags the map (`map.on('dragstart', (e) => { if (e.originalEvent) setIsFollowingUser(false); })`)—NEVER on `movestart`, which cancels programmatic camera tracking.

&#x20;  - Include a `Heading-Up / North-Up` toggle and a floating \*\*"Locate Me" crosshair button\*\* that flies back to the user's coordinates and re-enables auto-follow.

2\. \*\*Imperative 60fps Marker \& Icon Loop:\*\*

&#x20;  - Store `{ currentLat, currentLng, currentHeading, targetLat, targetLng, targetHeading }` in a `useRef` map for the user and every nearby node—never drive marker positions/rotations via React re-renders.

&#x20;  - In `requestAnimationFrame`, snap immediately if GPS shifts by $> 50\\text{m}$ (initial lock), otherwise `lerp` coordinates (`0.18`) and interpolate heading via shortest-arc delta (`0.15`).

&#x20;  - Use fixed `44px × 44px` marker wrappers with `anchor: 'center'`, apply `style.transform = rotate(...)` ONLY to the \*\*inner icon `<div>`\*\* (never the outer `.maplibregl-marker` element), and position text pills with `position: absolute; top: 46px` so labels never shift the icon center off the true GPS coordinates. Remove all CSS `transition` classes from rotating elements.

3\. \*\*Distinct Icons for User vs. Other Vehicle \& Infrastructure Nodes:\*\*

&#x20;  - \*\*User Marker:\*\* Glowing cyan 3D navigation chevron pointing straight UP (`0°` in Heading-Up mode) with a forward directional beam cone and GPS accuracy halo.

&#x20;  - \*\*Other Vehicle Nodes (Rotated to Each Vehicle's Live Heading):\*\* Render distinct, high-contrast top-down SVG vehicle silhouettes oriented UP at `0°` matching each node's exact `vehicleType`, color-coded by threat state (emerald when safe, pulsing amber/red halo when converging with $d\_{CPA} < 15\\text{m}$, flashing red/blue pulse ring for emergency vehicles):

&#x20;    - `Car`: Top-down sedan silhouette with windshield and headlights.

&#x20;    - `Two-Wheeler / Bike`: Top-down motorcycle/scooter silhouette with handlebars and headlight beam.

&#x20;    - `Bus / Truck`: Elongated heavy commercial vehicle top-down silhouette.

&#x20;    - `Ambulance`: White/red emergency van SVG with medical cross emblem + flashing siren ring.

&#x20;    - `Fire Truck`: Red fire engine SVG with ladder/lightbar detail + flashing siren ring.

&#x20;    - `Police`: Patrol car SVG with red/blue rooftop lightbar + flashing siren ring.

&#x20;  - \*\*Traffic Infrastructure Nodes (Non-Rotating Upright Icons):\*\*

&#x20;    - `Traffic Signal`: Traffic light housing icon glowing live `RED`, `YELLOW`, or `GREEN`.

&#x20;    - `Traffic Sign`: Distinct road sign badge (`Speed Limit`, `School Zone`, `Stop`, `Sharp Turn`).

&#x20;  - Pair every other node with a floating pill badge showing `\[Vehicle Type] • \[Vehicle Number] • \[Distance]`.

4\. \*\*Visibly Growing \& Shrinking Zone Circle \& Quadtree Box (`0m–2000m`):\*\*

&#x20;  - Wrap the slider panel (`min={0} max={2000} step={50} default={1000}`) in `z-30 pointer-events-auto` with `onPointerDown`, `onTouchStart`, and `onMouseDown` calling `e.stopPropagation()`.

&#x20;  - Store `zoneRadius` in `zoneRadiusRef.current` so the 60fps loop never resets it to `1000m`.

&#x20;  - Render both a 64-point circular `Polygon` (cyan translucent fill + border) and an axis-aligned rectangular Quadtree query bounding box (dashed slate outline) in true geographic meters via MapLibre GeoJSON `setData()`. When `zoneRadius === 0`, collapse to `features: \[]`.

&#x20;  - When the slider changes, immediately update the GeoJSON source and smoothly adjust map zoom (`clamp(16.2 - Math.log2(radius / 150), 12.5, 16.5)`) so the growing and shrinking circle perimeter stays clearly visible on screen.



\---



\### 6. Mobile-Reliable Voice Engine \& 150m Closing-Distance Rule

\- \*\*Speech Reliability (`window.speechSynthesis`):\*\*

&#x20; - Store the active `SpeechSynthesisUtterance` in a `useRef` to prevent mobile Chrome garbage collection, preload voices via `voiceschanged`, call `synth.resume()` if paused, and add a `60ms` delay after `synth.cancel()` before calling `synth.speak()`. Include \*\*"Test Voice"\*\* and \*\*Mute/Unmute\*\* buttons in the header.

\- \*\*150-Meter Closing-Distance Alert Gate:\*\*

&#x20; - Maintain `lastSpokenDistance = new Map<nodeId, number>()` in a `useRef`.

&#x20; - Speak a node's warning once upon entering the zone as an active threat, and do NOT repeat it unless the distance closes (decreases) by \*\*at least 150 meters\*\* (`lastSpokenDistance.get(nodeId) - currentDistance >= 150`), updating `lastSpokenDistance` when re-triggered. Delete the ID when the node leaves the zone (`distance > zoneRadius`).

\- \*\*Alert Message Format:\*\* Include Vehicle Type, Vehicle Number, Relative Direction (`Front`, `Back`, `Left`, `Right`), Distance, and Time-to-Reach:

&#x20; - \*"Emergency alert: Ambulance KA-19-EM-001 approaching from your Back, 600 meters away. Please yield."\*

&#x20; - \*"Caution: Bus KA-19-AB-1234 approaching from your Right in 6 seconds."\*

&#x20; - \*"Red traffic signal in Front, 250 meters ahead, arrival in 14 seconds."\*



\---



\### 7. Telemetry UI \& Deliverables

\- \*\*UI:\*\* Dark-mode dashboard with full-screen map, dynamic zone circle + Quadtree box, user telemetry bar (Vehicle Number, Type icon, Speed in km/h, Heading in degrees + cardinal direction, Coordinates, GPS accuracy), and a live sorted list of active zone nodes showing \*\*Vehicle Type Icon + Label, Vehicle Number, Relative Direction (`Front`/`Back`/`Left`/`Right`), Distance (m), and Time-to-Reach (s)\*\*.

\- \*\*Deliverables:\*\* Provide complete, runnable code organized into folder structure, Backend (`server.js`, Quadtree/Geohash spatial index, Vector Math + Relative Quadrant engine, Min-Heap, `package.json`), Frontend (React components, MapLibre heading-up map, vehicle-type SVG icon factory, 60fps imperative marker loop, `useRealtimeLocation` \& `useAccurateHeading` hooks, Voice Alert manager, `package.json`), and step-by-step local + cloud deployment instructions (Render + Vercel).

