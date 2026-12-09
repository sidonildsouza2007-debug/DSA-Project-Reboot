Fix the jittery, glitching rotation of the map and directional arrow pointers:



1\. \*\*Fix the 359° to 1° Wrap-Around \& Sensor Jitter (`useSmoothHeading` hook):\*\*

&#x20;  - Implement shortest-angle delta math: `((target - current + 540) % 360) - 180` for all heading interpolation so crossing North never spins the map or arrows 360 degrees backward.

&#x20;  - Apply a circular exponential low-pass filter (`alpha = 0.12`) inside a `requestAnimationFrame` loop with a `0.35°` deadband threshold to eliminate raw magnetometer jitter.

&#x20;  - Normalize iOS (`webkitCompassHeading`) and Android (`deviceorientationabsolute` using `360 - event.alpha` + `screen.orientation.angle`), and only use GPS `coords.heading` when speed is greater than `1.5 m/s` (since GPS heading is noisy when stationary or slow).



2\. \*\*Stop Map Animation Queue Stuttering:\*\*

&#x20;  - Replace `map.easeTo()` / `map.flyTo()` inside continuous heading/GPS updates with `map.jumpTo({ center, bearing })` driven by the smoothed 60fps heading value so animations never collide or lag.

&#x20;  - Keep `flyTo` / `easeTo` strictly for one-off actions like clicking the "Locate Me" button.



3\. \*\*Smooth Arrow \& Marker Rotation:\*\*

&#x20;  - Remove CSS `transition-transform` / `transition-all` from all vehicle SVG markers so they never snap or spin backward across 0°/360°.

&#x20;  - In `Heading-Up` mode, keep the user's chevron fixed pointing straight UP (`0deg`) while the map rotates smoothly beneath it; in `North-Up` mode, rotate markers using cumulative unwrapped angles.

