Build a complete, deployable full-stack \*\*Vehicular Ad-Hoc Network (VANET) / V2X Real-Time Node \& Zone Alert System\*\* for a Data Structures and Algorithms (DSA) project.



\### 1. System Overview \& Tech Stack

\- \*\*Architecture:\*\* Real-time Client-Server geospatial web application where each mobile/desktop browser client acts as an individual vehicle node connected via WebSockets to a central Node.js server.

\- \*\*Frontend (Mobile-Friendly PWA Web App):\*\* React, TypeScript, Vite, Tailwind CSS, Leaflet.js (with OpenStreetMap tiles—no API keys required), Browser Geolocation API (`navigator.geolocation.watchPosition`), and Web Speech API (`window.speechSynthesis`).

\- \*\*Backend (Central Server):\*\* Node.js, Express, Socket.io (for low-latency bidirectional telemetry streaming), CORS.

\- \*\*Deployment Ready:\*\* Include environment variable configurations (`VITE\_SERVER\_URL`, `PORT`) so the frontend deploys cleanly to Vercel/Netlify (HTTPS required for mobile GPS/Speech) and the backend deploys cleanly to Render/Railway.



\---



\### 2. Core Data Structures \& Algorithms (Backend \& Engine)

Implement these explicit DSA modules cleanly in well-commented files:

1\. \*\*Spatial Index (`Quadtree` or `Geohash + Hash Map`):\*\*

&#x20;  - Store all active vehicle nodes, emergency vehicles, traffic signals, and traffic signs.

&#x20;  - Query nearby entities within a configurable zone radius (\*\*0m to 2000m\*\*, \*\*default 1000m\*\*) in $O(\\log N + K)$ or $O(1)$ average time instead of $O(N^2)$ brute force.

2\. \*\*Directional "Time-to-Reach" Vector Algorithm:\*\*

&#x20;  - \*\*Distance:\*\* Compute exact surface distance $d$ (in meters) using the \*\*Haversine formula\*\*. Filter out nodes where $d > \\text{zoneRadius}$.

&#x20;  - \*\*Velocity Vectors:\*\* Convert each node's speed $v$ ($\\text{m/s}$) and compass heading $\\theta$ ($0^\\circ$ = North, $90^\\circ$ = East) into 2D Cartesian components:

&#x20;    $$v\_x = v \\cdot \\sin(\\theta), \\quad v\_y = v \\cdot \\cos(\\theta)$$

&#x20;  - \*\*Relative Motion \& Closest Point of Approach (CPA):\*\*

&#x20;    - Compute relative position $\\vec{P}\_{rel} = \\vec{P}\_B - \\vec{P}\_A$ (in meters East/North) and relative velocity $\\vec{V}\_{rel} = \\vec{V}\_B - \\vec{V}\_A$.

&#x20;    - Check convergence using the dot product: if $\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel} \\ge 0$, the vehicles are moving apart/parallel (safe).

&#x20;    - If $\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel} < 0$, compute Time to CPA:

&#x20;      $$t\_{CPA} = -\\frac{\\vec{P}\_{rel} \\cdot \\vec{V}\_{rel}}{\\|\\vec{V}\_{rel}\\|^2}$$

&#x20;      and minimum separation distance:

&#x20;      $$d\_{CPA} = \\|\\vec{P}\_{rel} + \\vec{V}\_{rel} \\cdot t\_{CPA}\\|$$

&#x20;    - If $d\_{CPA} < 15\\text{ meters}$, report $t\_{CPA}$ (in seconds) as the exact \*\*Time-to-Reach\*\* and flag an approaching-vehicle alert.

&#x20;  - \*\*Static Object Forward-Cone Check:\*\* For stationary traffic signs and signals ($\\vec{V}\_B = 0$), verify whether the bearing from the user's vehicle to the object falls within a $\\pm 20^\\circ$ cone of the vehicle's current heading $\\theta\_A$, and calculate arrival time as $t = d / v\_A$.

3\. \*\*Alert Priority Queue (`Min-Heap`):\*\*

&#x20;  - Rank simultaneous zone events by urgency/Time-to-Reach using a custom Min-Heap class:

&#x20;    - Priority 1: Emergency Vehicles inside zone (regardless of heading)

&#x20;    - Priority 2: Converging Vehicles ($d\_{CPA} < 15\\text{m}$) ordered by lowest $t\_{CPA}$

&#x20;    - Priority 3: Red/Yellow Traffic Signals in forward $\\pm 20^\\circ$ cone

&#x20;    - Priority 4: Traffic Signs in forward $\\pm 20^\\circ$ cone



\---



\### 3. Node Data Models \& Voice Warning System

\- \*\*Node Types:\*\*

&#x20; 1. `VEHICLE`: `{ id, vehicleNumber, lat, lng, speed, heading, timestamp }`

&#x20; 2. `EMERGENCY`: `{ id, vehicleNumber, emergencyType: 'AMBULANCE' | 'FIRE' | 'POLICE', lat, lng, speed, heading, sirenActive }`

&#x20; 3. `TRAFFIC\_SIGNAL`: `{ id, lat, lng, state: 'RED' | 'YELLOW' | 'GREEN', remainingSeconds }`

&#x20; 4. `TRAFFIC\_SIGN`: `{ id, lat, lng, signType: 'SPEED\_LIMIT\_40' | 'SCHOOL\_ZONE' | 'STOP' | 'SHARP\_TURN' }`

\- \*\*Voice Warning Engine (`window.speechSynthesis`):\*\*

&#x20; - Pop the highest-priority threat from the Min-Heap and speak clear, concise warnings (e.g., \*"Emergency alert: Ambulance within 750 meters. Please yield."\*, \*"Caution: Vehicle KA-19-AB-1234 approaching in 6 seconds."\*, \*"Red traffic signal 250 meters ahead, arrival in 14 seconds."\*).

&#x20; - Maintain a `Map<nodeId, lastSpokenTimestamp>` with a \*\*15-second cooldown\*\* per entity so alerts do not spam continuously. Include a Mute/Unmute toggle button.



\---



\### 4. Frontend UI \& Dual Operating Modes

Build a clean, dark-mode telemetry dashboard with:

\- \*\*Interactive Leaflet Map:\*\* Displays the user's vehicle icon, a live translucent circle representing the dynamic \*\*0m–2000m detection zone\*\*, nearby vehicles with heading arrows, color-coded traffic signals, traffic signs, and pulsing emergency vehicles.

\- \*\*Control Panel:\*\*

&#x20; - Zone Radius Slider (`0m` to `2000m`, default `1000m`).

&#x20; - Live Telemetry Readout (Vehicle Number input, current Speed in km/h, Heading in degrees, Coordinates, Active Nodes in Zone list with live Time-to-Reach countdowns).

\- \*\*Mode Switcher (Crucial for Testing/Demoing):\*\*

&#x20; 1. \*\*Live GPS Mode:\*\* Uses real device GPS (`watchPosition`) to broadcast position, speed, and heading.

&#x20; 2. \*\*Simulation Mode:\*\* Allows clicking anywhere on the map to spawn and move virtual cars (with speed \& heading sliders), emergency vehicles, traffic signals, and traffic signs, plus a "Drive My Node" virtual joystick/auto-move toggle so the full system can be demonstrated indoors on one or multiple devices.



\---



\### 5. Deliverables Required

Provide the complete, runnable code organized into:

1\. Project folder structure.

2\. Backend code (`server.js`, Quadtree/Spatial Index, Vector Math \& Min-Heap DSA modules, `package.json`).

3\. Frontend code (React components, Leaflet map integration, Socket.io client, Web Speech alert manager, `package.json`).

4\. Step-by-step local run instructions and cloud deployment instructions (Render + Vercel).

