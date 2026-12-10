Build a complete, deployable full-stack \*\*Vehicular Ad-Hoc Network (VANET) / V2X Real-Time Node \& Zone Alert Web Application\*\* for a Data Structures and Algorithms (DSA) project.



\### 1. Architecture \& Deployment Stack

\- \*\*Mode:\*\* Live real-time GPS and device sensor mode ONLY. Do NOT include any simulation mode, virtual node spawners, or mock vehicles.

\- \*\*Frontend (Mobile-Friendly PWA):\*\* React, TypeScript, Vite, Tailwind CSS, \*\*MapLibre GL JS\*\* (using free OpenStreetMap raster tiles—no API keys required), Browser Geolocation API (`navigator.geolocation.watchPosition`), Device Orientation API (`deviceorientationabsolute` / `deviceorientation`), and Web Speech API (`window.speechSynthesis`).

\- \*\*Backend (Central Server):\*\* Node.js, Express, Socket.io (for real-time bidirectional telemetry), CORS.

\- \*\*Deployment Ready:\*\* Configure `VITE\_SERVER\_URL` and `PORT` environment variables so the frontend deploys cleanly to Vercel/Netlify (HTTPS required for mobile GPS, Compass, and Speech APIs) and the backend deploys cleanly to Render/Railway.



\---



\### 2. Startup Vehicle Registration \& Audio Unlock

\- Show a clean registration modal on load (persisted in `localStorage`, plus an \*\*"Edit Vehicle"\*\* button in the header) requiring:

&#x20; - \*\*Vehicle Number\*\* (e.g., `KA-19-AB-1234`)

&#x20; - \*\*Vehicle Type\*\* dropdown: `Car`, `Two-Wheeler / Bike`, `Bus / Truck`, `Ambulance`, `Fire Truck`, `Police`

\- Selecting `Ambulance`, `Fire Truck`, or `Police` automatically sets `nodeType: 'EMERGENCY'` so nearby users receive top-priority emergency alerts.

\- Clicking \*\*"Start Driving"\*\* in this modal must immediately unlock mobile browser audio by speaking `"Voice alerts enabled"` via `window.speechSynthesis`.



\---



\### 3. Core Data Structures \& Algorithms (Backend \& Engine)

Implement these DSA modules in dedicated, well-commented files:

1\. \*\*Spatial Index (`Quadtree` or `Geohash + Hash Map`):\*\*

&#x20;  - Index all active vehicles, emergency vehicles, traffic signals, and traffic signs.

&#x20;  - Query entities inside the user's configurable detection zone (\*\*0m to 2000m\*\*, \*\*default 1000m\*\*) in $O(\\log N + K)$ or $O(1)$ average time.

2\. \*\*Directional Time-to-Reach \& Relative Quadrant Engine:\*\*

&#x20;  - \*\*Surface Distance:\*\* Calculate distance $d$ (in meters) via the \*\*Haversine formula\*\* and exclude entities where $d > \\text{zoneRadius}$.

&#x20;  - \*\*Relative Direction (`Front`, `Back`, `Left`, `Right`):\*\*

&#x20;    - Compute bearing $\\beta$ ($0^\\circ\\text{–}360^\\circ$) from User A to Entity B and relative angle against User A's heading $\\theta\_A$:

&#x20;      $$\\Delta\\theta = ((\\beta - \\theta\_A + 540) \\bmod 360) - 180$$

&#x20;    - Map $\\Delta\\theta$ to:

&#x20;      - \*\*Front:\*\* $-45^\\circ \\le \\Delta\\theta \\le +45^\\circ$

&#x20;      - \*\*Right:\*\* $+45^\\circ < \\Delta\\theta < +135^\\circ$

&#x20;      - \*\*Left:\*\* $-135^\\circ < \\Delta\\theta < -45^\\circ$

&#x20;      - \*\*Back:\*\* $\\Delta\\theta \\ge +135^\\circ$ or $\\Delta\\theta \\le -135^\\circ$

&#x20;  - \*\*2D Velocity Vectors \& Closest Point of Approach (CPA):\*\*

&#x20;    - Convert speed $v$ ($\\text{m/s}$) and heading $\\theta$ into Cartesian velocity components $v\_x = v \\sin(\\theta)$, $v\_y = v \\cos(\\theta)$.

&#x20;    - Compute relative position $\\vec{P}\_{rel} = \\vec{P}\_B - \\vec{P}\_A$ and relative velocity $\\vec{V}\_{rel} = \\vec{V}\_B - \\vec{V}\_A$.

&#x20;    - If $\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel} < 0$ (converging), compute Time to CPA:

&#x20;      $$t\_{CPA} = -\\frac{\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel}}{\\|\\vec{V}\_{rel}\\|^2}$$

&#x20;      and minimum separation $d\_{CPA} = \\|\\vec{P}\_{rel} + \\vec{V}\_{rel} \\cdot t\_{CPA}\\|$.

&#x20;    - If $d\_{CPA} < 15\\text{ meters}$, flag an approaching-vehicle threat with exact \*\*Time-to-Reach\*\* $= t\_{CPA}$ seconds.

&#x20;  - \*\*Stationary Signs \& Signals:\*\* For static traffic signals and signs ($\\vec{V}\_B = 0$), trigger alerts when they lie in the \*\*Front\*\* cone ($\\pm 25^\\circ$) and estimate arrival time as $t = d / v\_A$.

3\. \*\*Alert Priority Queue (`Min-Heap`):\*\*

&#x20;  - Rank active zone threats using a custom `MinHeap` class:

&#x20;    - Priority 1: Emergency Vehicles inside zone (any direction)

&#x20;    - Priority 2: Converging Vehicles ($d\_{CPA} < 15\\text{m}$) ordered by lowest $t\_{CPA}$

&#x20;    - Priority 3: Red/Yellow Traffic Signals in Front cone

&#x20;    - Priority 4: Traffic Signs in Front cone



\---



\### 4. Butter-Smooth 60fps Map \& Pointer Rendering (Zero Glitching)

Follow these exact rules so the map rotation and directional arrows never jitter, lag, or spin 360° backward when crossing North:

1\. \*\*Circular Heading Filter (`useSmoothHeading` hook):\*\*

&#x20;  - Always use shortest-angle delta math `((target - current + 540) % 360) - 180` so $359^\\circ \\to 1^\\circ$ wraps smoothly.

&#x20;  - Normalize iOS (`webkitCompassHeading`) and Android (`deviceorientationabsolute` using `360 - event.alpha + screen.orientation.angle`), and only use GPS `coords.heading` when speed $> 1.5\\text{ m/s}$.

&#x20;  - Smooth sensor input with an exponential low-pass filter (`alpha = 0.12`) and `0.35°` deadband inside `requestAnimationFrame`.

2\. \*\*Heading-Up Map Rotation \& "Locate Me" Button:\*\*

&#x20;  - Rotate the map smoothly to match the direction the user is pointing (`Heading-Up` mode) using `map.jumpTo({ center, bearing })` driven by the smoothed 60fps heading (never call `easeTo` or `flyTo` on continuous sensor ticks, as overlapping animations cause stuttering).

&#x20;  - Provide a `Heading-Up / North-Up` toggle and a floating \*\*"Locate Me" crosshair button\*\* that smoothly flies back to the user's current coordinates and re-engages auto-follow if the user panned the map.

3\. \*\*Imperative 60fps Marker \& Arrow Interpolation:\*\*

&#x20;  - Do NOT drive marker positions or arrow rotations through React `useState` re-renders.

&#x20;  - Store `{ currentLat, currentLng, currentHeading, targetLat, targetLng, targetHeading }` in a `useRef` map for the user and each nearby vehicle.

&#x20;  - In a `requestAnimationFrame` loop, linearly interpolate (`lerp`, factor `0.14`) between 1-second GPS `lat`/`lng` ticks and interpolate `heading` using shortest-angle delta (factor `0.15`).

&#x20;  - Update coordinates via `marker.setLngLat(\[currentLng, currentLat])` and apply `style.transform = rotate(...)` ONLY to an \*\*inner child `<div>`\*\* inside the marker (never the outer `.maplibregl-marker` wrapper, which MapLibre overwrites on pan/zoom). Remove all CSS `transition` classes from arrows.

4\. \*\*Upgraded SVG Arrow Markers:\*\*

&#x20;  - \*\*User Marker:\*\* Glowing cyan 3D-style navigation chevron with a translucent accuracy halo and a forward directional beam cone (locked pointing straight UP at `0deg` in Heading-Up mode).

&#x20;  - \*\*Nearby Vehicles:\*\* High-contrast SVG directional arrows rotated to each vehicle's heading (emerald for safe, pulsing amber/red for converging threats, flashing red/blue with ripple rings for emergency vehicles) paired with compact Vehicle Number \& Type badges.



\---



\### 5. Voice Warning Engine with 150m Closing-Distance Rule

\- \*\*Reliable Mobile Speech (`window.speechSynthesis`):\*\*

&#x20; - Store the active `SpeechSynthesisUtterance` instance in a `useRef` so mobile Chrome does not garbage-collect it mid-speech.

&#x20; - Preload voices via `voiceschanged`, call `synth.resume()` if paused, and add a `60ms` timeout after `synth.cancel()` before calling `synth.speak()` so utterances are never dropped. Include a \*\*"Test Voice"\*\* button and a \*\*Mute/Unmute\*\* toggle in the header.

\- \*\*150-Meter Closing-Distance Alert Gate:\*\*

&#x20; - Track `lastSpokenDistance = new Map<nodeId, number>()` in a `useRef`.

&#x20; - When a threatening vehicle, emergency vehicle, or forward sign/signal enters the zone, speak the warning once and record `lastSpokenDistance.set(nodeId, currentDistance)`.

&#x20; - Do NOT repeat the warning for that entity unless its distance closes (decreases) by \*\*at least 150 meters\*\* (`lastSpokenDistance.get(nodeId) - currentDistance >= 150`), updating `lastSpokenDistance` when it re-triggers.

&#x20; - When an entity exits the zone (`distance > zoneRadius`), remove its ID from `lastSpokenDistance` so a future re-entry triggers a fresh alert.

\- \*\*Alert Message Format:\*\* Include Vehicle Type, Vehicle Number, Relative Direction (`Front`, `Back`, `Left`, `Right`), Distance, and Time-to-Reach:

&#x20; - \*"Emergency alert: Ambulance KA-19-EM-001 approaching from your Back, 600 meters away. Please yield."\*

&#x20; - \*"Caution: Car KA-19-AB-1234 approaching from your Right in 6 seconds."\*

&#x20; - \*"Red traffic signal in Front, 250 meters ahead, arrival in 14 seconds."\*



\---



\### 6. Telemetry UI \& Deliverables

\- \*\*UI:\*\* Dark-mode dashboard featuring the full-screen map, dynamic translucent zone circle (`0m–2000m` slider, default `1000m`), user telemetry bar (Vehicle Number, Type, Speed in km/h, Heading, Coordinates), and a live sorted list of active zone nodes displaying \*\*Vehicle Type, Vehicle Number, Relative Direction (`Front`/`Back`/`Left`/`Right`), Distance (m), and Time-to-Reach (s)\*\*.

\- \*\*Deliverables:\*\* Provide complete, runnable code organized into folder structure, Backend (`server.js`, Quadtree/Geohash, Vector Math + Relative Quadrant Engine, Min-Heap, `package.json`), Frontend (React components, MapLibre heading-up map, 60fps imperative marker loop, GPS + Compass fusion hook, Voice Alert manager, `package.json`), and local + cloud deployment steps (Render + Vercel).

