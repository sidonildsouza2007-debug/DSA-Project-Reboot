Fix the broken Detection Zone Radius control (`0m` to `2000m`, default `1000m`) so increasing or decreasing the slider updates both the map circle and the backend spatial query in real time:



1\. \*\*Fix Slider Input \& Map Touch/Pointer Blocking:\*\*

&#x20;  - Ensure `<input type="range" min={0} max={2000} step={50} value={zoneRadius} onChange={(e) => setZoneRadius(Number(e.target.value))} />` is a properly controlled numeric input.

&#x20;  - Wrap the slider panel in a container with `z-30 pointer-events-auto` and `onPointerDown`, `onTouchStart`, and `onMouseDown` handlers calling `e.stopPropagation()` so MapLibre's pan/drag gestures never block the slider on mobile or desktop.



2\. \*\*Dynamically Resize the MapLibre Zone Circle:\*\*

&#x20;  - Render the detection zone using a GeoJSON `Polygon` source (`zone-circle`) calculated in true meters (`distanceX = radiusMeters / (111320 \* Math.cos(lat \* Math.PI / 180))`, `distanceY = radiusMeters / 110574`) rather than a static pixel radius.

&#x20;  - Add a `useEffect` watching `\[zoneRadius, userLat, userLng]` that calls `map.getSource('zone-circle').setData(createGeoJSONCircle(\[userLng, userLat], zoneRadius))` whenever the slider moves or the user moves.



3\. \*\*Fix Stale Radius in GPS \& Socket Telemetry:\*\*

&#x20;  - Store `zoneRadius` in a `useRef` (`zoneRadiusRef.current = zoneRadius`) so the `watchPosition` callback always sends the latest `zoneRadius` to the server instead of a stale closure value of `1000`.

&#x20;  - Also emit an immediate Socket.io event (`update\_zone\_radius`) whenever `zoneRadius` changes so nearby nodes, threat alerts, and the active zone list recalculate instantly without waiting for the next GPS tick.

