Make a \*\*surgical, non-breaking layout and map-layer fix\*\* to the existing VANET / V2X web application.

\*\*IMPORTANT:\*\* Do NOT delete or rewrite existing backend logic, Socket.io streaming, Quadtree, Min-Heap, GPS (`useRealtimeLocation`), compass (`useAccurateHeading`), 60fps marker loop, vehicle registration, vehicle SVG icons, destination search/route, or Web Speech alerts.



Apply only these three targeted fixes:



1\. \*\*Lock Viewport \& Isolate Scroll (Fix Map Moving Down When Scrolling):\*\*

&#x20;  - Add `html, body, #root { height: 100%; margin: 0; overflow: hidden; overscroll-behavior: none; }` in global CSS.

&#x20;  - Change the root app layout to `fixed inset-0 h-\[100dvh] w-full flex flex-col overflow-hidden overscroll-none` with three distinct bands:

&#x20;    - Compact `<header className="shrink-0 z-30">`.

&#x20;    - Map wrapper `<main className="relative flex-1 min-h-\[42dvh] w-full overflow-hidden">` containing the MapLibre canvas styled `absolute inset-0 w-full h-full`.

&#x20;    - Dedicated details/controls drawer `<section className="shrink-0 max-h-\[38dvh] overflow-y-auto overscroll-contain touch-pan-y">` with `onWheel`, `onTouchMove`, and `onPointerDown` calling `e.stopPropagation()`.

&#x20;  - Add a `ResizeObserver` on the map container that calls `map.resize()` whenever the container changes size, and add a collapse/expand toggle on the bottom panel header if the user wants more map height.



2\. \*\*Eliminate Overlapping "Locate Me" Button \& Zone Details:\*\*

&#x20;  - Move the full \*\*Zone Details\*\*, \*\*RED/YELLOW/GREEN radii breakdown\*\*, \*\*Zone Radius Slider (`0–2000m`)\*\*, and \*\*Nearby Nodes list\*\* into the dedicated scrollable bottom `<section>` outside the map canvas.

&#x20;  - Inside `<main>`, organize all remaining floating overlays inside ONE Flexbox grid container (`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3`):

&#x20;    - Top row (`flex items-start gap-2`): Destination search bar (`pointer-events-auto flex-1 min-w-0`) on the left, Compass HUD (`pointer-events-auto shrink-0`) on the right.

&#x20;    - Bottom row (`flex items-end justify-between gap-2`): Speedometer HUD (`shrink-0`) on the left, optional compact single-line `R/Y/G` pill in the middle (`hidden sm:flex`), and the \*\*"Locate Me" button\*\* + Heading-Up toggle stacked vertically (`pointer-events-auto shrink-0 flex flex-col gap-2`) on the right.

&#x20;  - Stop event propagation (`onPointerDown`, `onTouchStart`, `onMouseDown`) on interactive overlay controls so tapping buttons never drags the map.



3\. \*\*Guarantee Red, Yellow, and Green Zone Circles Are Visible:\*\*

&#x20;  - Guard GeoJSON generation with `Number.isFinite(lat) \&\& Number.isFinite(lng) \&\& greenRadius > 0`, and use \*\*three plain single-ring circle Polygons\*\* (no polygon holes, to avoid WebGL winding-order issues) on `zone-source`:

&#x20;    - `zone-green-fill` / `zone-green-line` (`#22c55e`, fill opacity `0.14`, line width `2`)

&#x20;    - `zone-yellow-fill` / `zone-yellow-line` (`#facc15`, fill opacity `0.22`, line width `2.5`)

&#x20;    - `zone-red-fill` / `zone-red-line` (`#ef4444`, fill opacity `0.30`, line width `3`)

&#x20;    - `quadtree-box-outline` (dashed `#94a3b8`, line width `1.5`)

&#x20;  - Call `ensureZoneLayers()` inside both `map.on('load')` and `map.on('style.load')`, placing all zone layers explicitly \*\*above\*\* `osm-basemap` (no `beforeId` putting them behind tiles, and verify no CSS `filter: invert` is applied on `.maplibregl-canvas`).

&#x20;  - Re-trigger `source.setData(...)` on first valid GPS lock, whenever `zoneRadius` changes, and set a sensible initial zoom (around `14.5`) so the Red and Yellow rings and part of the Green ring are immediately visible around the user arrow.



Output only the modified files/sections and confirm scrolling the bottom panel does not move the map, "Locate Me" and zone details do not overlap on mobile widths, and all three colored zone circles render cleanly on top of the map tiles.

