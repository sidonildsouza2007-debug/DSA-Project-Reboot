Update the existing VANET / V2X web application with the following changes:



1\. \*\*Remove Simulation Mode Completely:\*\*

&#x20;  - Delete all simulation toggles, virtual node spawners, fake joysticks, and mock vehicle generators.

&#x20;  - The app must operate strictly using real-time live device GPS (`navigator.geolocation.watchPosition`) and compass/orientation sensors (`DeviceOrientationEvent`).



2\. \*\*Startup Vehicle Registration Form (Vehicle Number \& Vehicle Type):\*\*

&#x20;  - Show a clean onboarding modal when the app loads (and an "Edit Details" button in the header) requiring the user to enter:

&#x20;    - \*\*Vehicle Number\*\* (e.g., `KA-19-AB-1234`)

&#x20;    - \*\*Vehicle Type\*\* dropdown: `Car`, `Two-Wheeler / Bike`, `Bus / Truck`, `Ambulance`, `Fire Truck`, `Police`.

&#x20;  - If `Ambulance`, `Fire Truck`, or `Police` is selected, automatically broadcast this node as an `EMERGENCY` node so all nearby users within the zone receive high-priority emergency alerts. Save details in `localStorage`.



3\. \*\*Relative Direction (`Front`, `Back`, `Left`, `Right`) in UI \& Voice Alerts:\*\*

&#x20;  - Calculate the relative angle $\\Delta\\theta$ between the user's current heading $\\theta\_A$ and the bearing $\\beta$ to every nearby node:

&#x20;    $$\\Delta\\theta = ((\\beta - \\theta\_A + 540) \\bmod 360) - 180$$

&#x20;  - Classify relative direction into four quadrants:

&#x20;    - \*\*Front:\*\* $-45^\\circ \\le \\Delta\\theta \\le +45^\\circ$

&#x20;    - \*\*Right:\*\* $+45^\\circ < \\Delta\\theta < +135^\\circ$

&#x20;    - \*\*Left:\*\* $-135^\\circ < \\Delta\\theta < -45^\\circ$

&#x20;    - \*\*Back:\*\* $\\Delta\\theta \\ge +135^\\circ$ or $\\Delta\\theta \\le -135^\\circ$

&#x20;  - Display the relative direction badge (`FRONT`, `BACK`, `LEFT`, `RIGHT`) alongside vehicle type, vehicle number, distance, and Time-to-Reach on every node card in the UI.

&#x20;  - Include the relative direction in all `window.speechSynthesis` voice warnings (e.g., \*"Caution: Car KA-19-AB-1234 approaching from your Right in 6 seconds"\*, \*"Emergency alert: Ambulance approaching from the Back, 450 meters away. Please yield."\*).



4\. \*\*Heading-Up Dynamic Map Rotation ("Pointing Direction"):\*\*

&#x20;  - Make the map automatically rotate so that the direction the user is facing/moving (`userHeading`) always points straight UP on the screen (Navigation / Heading-Up mode).

&#x20;  - Use \*\*MapLibre GL JS\*\* (`map.easeTo({ center: \[lng, lat], bearing: userHeading })`) or \*\*Leaflet with `leaflet-rotate`\*\* (`map.setBearing(-userHeading)`) so map panning, zooming, and marker coordinates stay accurate while rotated.

&#x20;  - Fuse GPS `coords.heading` (when moving) with `deviceorientation` / `deviceorientationabsolute` compass heading (when stationary or turning) so rotating the phone smoothly rotates the map in real time. Include a toggle for `Heading-Up` vs `North-Up`.



5\. \*\*"Find User / Locate Me" Button:\*\*

&#x20;  - Add a floating crosshair/GPS button on the bottom-right of the map that smoothly flies/recenters the map onto the user's current coordinates, resets zoom to navigation level, and re-enables auto-follow \& heading-up tracking if the user manually dragged the map.



6\. \*\*Upgraded Directional Arrow Markers:\*\*

&#x20;  - Replace basic map pins with high-contrast custom \*\*SVG Navigation Chevrons / Arrows\*\*:

&#x20;    - \*\*User Marker:\*\* Glowing cyan/blue 3D-style navigation chevron with a translucent accuracy circle and a subtle forward field-of-view cone beam.

&#x20;    - \*\*Nearby Vehicles:\*\* Sleek directional arrow markers rotated to each vehicle's live heading, color-coded by threat level (emerald for safe, pulsing amber/red for converging threats) with a compact floating pill showing Vehicle Number \& Type.

&#x20;    - \*\*Emergency Vehicles:\*\* Flashing red/blue chevron marker with an animated radar pulse ring.

