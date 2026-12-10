Fix the detection zone circle so it visibly grows and shrinks with the radius slider, and fix the user pointer's GPS location accuracy:



1\. \*\*Force High-Accuracy Hardware GPS \& Reject Coarse Fallbacks:\*\*

&#x20;  - Configure `navigator.geolocation.watchPosition` with `{ enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }`.

&#x20;  - Track the best GPS accuracy received (`coords.accuracy` in meters) and ignore sudden coarse cell-tower/Wi-Fi fallbacks (`accuracy > 100m`) once a higher-accuracy lock (`< 40m`) has been established.

&#x20;  - Display the live GPS accuracy (`±Xm`) in the telemetry bar and render a subtle inner GPS accuracy ring around the user on the map.



2\. \*\*Center the Arrow Exactly on User Coordinates \& Snap on GPS Lock:\*\*

&#x20;  - Make the user's MapLibre `Marker` element a fixed `40px × 40px` square with `anchor: 'center'`, and position any Vehicle Number text badge with `position: absolute; top: 44px` so the text label never shifts the arrow's center point away from the true `\[lng, lat]` coordinates.

&#x20;  - In the 60fps marker interpolation loop, snap immediately (`currentLat = targetLat`, `currentLng = targetLng`) on the first GPS fix or whenever the position shifts by more than `50 meters` (e.g., when upgrading from a coarse fix to hardware GPS), and only lerp small continuous movements.



3\. \*\*Make the Detection Zone Circle Visibly Grow \& Shrink (`0m–2000m`):\*\*

&#x20;  - Store `zoneRadius` in `zoneRadiusRef.current` so the 60fps animation loop never overwrites the GeoJSON polygon with a stale `1000m` closure value.

&#x20;  - When `zoneRadius` changes via the slider, immediately update the MapLibre GeoJSON `Polygon` source (`zone-source`) in true meters (`degLng = radius / (111320 \* Math.cos(lat \* Math.PI / 180))`, `degLat = radius / 110574`) AND smoothly adjust the map zoom level (`idealZoom = clamp(16.2 - Math.log2(radius / 150), 12.5, 16.5)`) so the growing and shrinking circle perimeter remains clearly visible on screen.

