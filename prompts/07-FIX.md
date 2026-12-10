Fix the visual detection zone circle and Quadtree bounding box on the map so they visibly grow and shrink in real time when changing the zone radius slider (0m to 2000m):



1\. \*\*Remove Fixed-Pixel Overlays \& Stale 60fps Loop Overwrites:\*\*

&#x20;  - Do NOT render the detection zone or Quadtree bounding box as a fixed-pixel HTML `<div>` marker or a MapLibre `type: 'circle'` layer (which uses screen pixels instead of meters).

&#x20;  - Store `zoneRadius` in a `useRef` (`zoneRadiusRef.current = zoneRadius`) and make sure any `requestAnimationFrame` loop that updates the zone geometry reads `zoneRadiusRef.current` instead of a stale closure variable so the animation loop does not reset the box/circle back to 1000m every frame.



2\. \*\*Render Both the Zone Circle and Quadtree Bounding Box as True-Meter GeoJSON Polygons:\*\*

&#x20;  - Compute degree offsets from `zoneRadius` in meters (`degLng = radiusMeters / (111320 \* Math.cos(lat \* Math.PI / 180))`, `degLat = radiusMeters / 110574`) and generate a `FeatureCollection` containing:

&#x20;    1. A 64-point circular `Polygon` (`shape: 'circle'`) styled with a translucent cyan `fill` and solid cyan `line` border.

&#x20;    2. An axis-aligned rectangular `Polygon` (`shape: 'quadtree-box'`) spanning `\[lng - degLng, lat - degLat]` to `\[lng + degLng, lat + degLat]` styled with a dashed slate `line` border to visualize the Quadtree spatial query bounds.

&#x20;  - When `zoneRadius === 0`, return an empty `features: \[]` array so the zone and box shrink completely to zero.



3\. \*\*Bind GeoJSON `setData()` to `mapLoaded` and `zoneRadius`:\*\*

&#x20;  - Track `const \[mapLoaded, setMapLoaded] = useState(false)` inside `map.on('load')` and run a `useEffect` watching `\[zoneRadius, userLat, userLng, mapLoaded]` that calls `(map.getSource('zone-source') as maplibregl.GeoJSONSource).setData(...)` immediately whenever the slider moves.

