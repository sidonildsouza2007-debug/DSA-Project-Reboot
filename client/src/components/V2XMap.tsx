import { MutableRefObject, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Crosshair } from 'lucide-react';
import { AnyNode } from '../types';

interface V2XMapProps {
  egoLat: number;
  egoLng: number;
  egoHeading: number;
  unwrappedHeading: number;
  unwrappedHeadingRef?: MutableRefObject<number>;
  zoneRadius: number;
  nearbyEntities: AnyNode[];
  headingUp: boolean;
}

interface InterpolatedMarkerState {
  currentLat: number;
  currentLng: number;
  currentHeading: number;
  targetLat: number;
  targetLng: number;
  targetHeading: number;
  marker: maplibregl.Marker;
  arrowEl: HTMLDivElement | null;
  isStatic: boolean;
}

function shortestAngleDelta(current: number, target: number): number {
  return ((target - current + 540) % 360) - 180;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Generates a GeoJSON Polygon approximating a circle of `radiusMeters` around `[lng, lat]`.
 */
function createZoneCircleGeoJSON(
  lng: number,
  lat: number,
  radiusMeters: number,
  steps = 64
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const earthRadius = 6371000;
  const latRad = (lat * Math.PI) / 180;
  const dLat = radiusMeters / earthRadius;
  const dLng = dLat / Math.cos(latRad);

  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    const pLat = lat + dLat * Math.sin(theta) * (180 / Math.PI);
    const pLng = lng + dLng * Math.cos(theta) * (180 / Math.PI);
    coords.push([pLng, pLat]);
  }

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

function createUserMarkerElement(): {
  root: HTMLDivElement;
  arrowEl: HTMLDivElement;
} {
  const root = document.createElement('div');
  root.style.cssText =
    'position:relative;width:64px;height:64px;display:flex;align-items:center;justify-content:center;pointer-events:none;';

  // Translucent accuracy halo
  const halo = document.createElement('div');
  halo.style.cssText =
    'position:absolute;inset:8px;border-radius:9999px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);';
  root.appendChild(halo);

  // Inner rotatable container (NEVER rotate .maplibregl-marker directly)
  const arrowEl = document.createElement('div');
  arrowEl.style.cssText =
    'width:56px;height:56px;display:flex;align-items:center;justify-content:center;position:relative;will-change:transform;';
  arrowEl.innerHTML = `
    <svg width="56" height="56" viewBox="0 0 56 56" style="position:absolute;inset:0;pointer-events:none;">
      <defs>
        <linearGradient id="fovGrad" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45" />
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d="M28 28 L10 4 A26 26 0 0 1 46 4 Z" fill="url(#fovGrad)" />
    </svg>
    <svg width="28" height="28" viewBox="0 0 24 24" style="filter:drop-shadow(0 0 8px rgba(56,189,248,0.9));position:relative;z-index:2;">
      <polygon points="12,2 21,20 12,16 3,20" fill="#38bdf8" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round" />
      <polygon points="12,2 21,20 12,16" fill="#7dd3fc" opacity="0.7" />
    </svg>
  `;
  root.appendChild(arrowEl);

  return { root, arrowEl };
}

function createVehicleMarkerElement(
  color: string,
  label: string,
  isThreat: boolean,
  isEmergency: boolean
): { root: HTMLDivElement; arrowEl: HTMLDivElement } {
  const root = document.createElement('div');
  root.style.cssText =
    'position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;pointer-events:none;';

  if (isEmergency) {
    const ring = document.createElement('span');
    ring.style.cssText =
      'position:absolute;inset:-8px;border-radius:9999px;border:2px solid #ef4444;box-shadow:0 0 12px #3b82f6;animation:ping 1s cubic-bezier(0,0,0.2,1) infinite;opacity:0.85;';
    root.appendChild(ring);
  } else if (isThreat) {
    const ring = document.createElement('span');
    ring.style.cssText =
      'position:absolute;inset:-6px;border-radius:9999px;border:2px solid #f97316;animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;opacity:0.75;';
    root.appendChild(ring);
  }

  const arrowEl = document.createElement('div');
  arrowEl.style.cssText =
    'width:28px;height:28px;display:flex;align-items:center;justify-content:center;will-change:transform;';
  arrowEl.innerHTML = `
    <svg width="24" height="24" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.65));">
      <polygon points="12,2 20,20 12,16 4,20" fill="${color}" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round" />
    </svg>
  `;
  root.appendChild(arrowEl);

  const badge = document.createElement('span');
  badge.textContent = label;
  badge.style.cssText =
    'position:absolute;top:32px;white-space:nowrap;font-size:10px;font-weight:700;background:rgba(15,23,42,0.9);color:#f8fafc;padding:1px 6px;border-radius:9999px;border:1px solid #334155;';
  root.appendChild(badge);

  return { root, arrowEl };
}

function createStaticMarkerElement(bg: string, text: string, label = ''): HTMLDivElement {
  const root = document.createElement('div');
  root.style.cssText =
    'position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:none;';
  root.innerHTML = `
    <div style="width:24px;height:24px;border-radius:6px;background:${bg};border:2px solid #0f172a;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#0f172a;box-shadow:0 2px 6px rgba(0,0,0,0.5);">
      ${text}
    </div>
    ${
      label
        ? `<span style="margin-top:2px;white-space:nowrap;font-size:9px;font-weight:700;background:rgba(15,23,42,0.85);color:#f8fafc;padding:1px 4px;border-radius:4px;">${label}</span>`
        : ''
    }
  `;
  return root;
}

export function V2XMap({
  egoLat,
  egoLng,
  egoHeading,
  unwrappedHeading,
  unwrappedHeadingRef,
  zoneRadius,
  nearbyEntities,
  headingUp,
}: V2XMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [autoFollow, setAutoFollow] = useState(true);
  const autoFollowRef = useRef(true);
  const headingUpRef = useRef(headingUp);
  const zoneRadiusRef = useRef(zoneRadius);

  // Imperative 60fps marker state map (never triggers React re-renders)
  const markersRef = useRef<Map<string, InterpolatedMarkerState>>(new Map());
  const egoStateRef = useRef<{
    currentLat: number;
    currentLng: number;
    targetLat: number;
    targetLng: number;
    marker: maplibregl.Marker | null;
    arrowEl: HTMLDivElement | null;
  }>({
    currentLat: egoLat,
    currentLng: egoLng,
    targetLat: egoLat,
    targetLng: egoLng,
    marker: null,
    arrowEl: null,
  });

  useEffect(() => {
    autoFollowRef.current = autoFollow;
  }, [autoFollow]);

  useEffect(() => {
    headingUpRef.current = headingUp;
  }, [headingUp]);

  useEffect(() => {
    zoneRadiusRef.current = zoneRadius;
  }, [zoneRadius]);

  // Immediately resize zone-circle GeoJSON when zoneRadius or ego coordinates change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const zoneSource = map.getSource('zone-circle') as maplibregl.GeoJSONSource | undefined;
    if (zoneSource) {
      zoneSource.setData(createZoneCircleGeoJSON(egoLng, egoLat, zoneRadius));
    }
  }, [zoneRadius, egoLat, egoLng]);

  // Update ego target coordinates on GPS tick
  useEffect(() => {
    egoStateRef.current.targetLat = egoLat;
    egoStateRef.current.targetLng = egoLng;
  }, [egoLat, egoLng]);

  // Initialize MapLibre GL JS map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap contributors',
          },
        },
        layers: [
          {
            id: 'osm-tiles',
            type: 'raster',
            source: 'osm',
            paint: {
              'raster-brightness-max': 0.65,
              'raster-saturation': -0.35,
              'raster-contrast': 0.15,
            },
          },
        ],
      },
      center: [egoLng, egoLat],
      zoom: 17,
      bearing: headingUp ? egoHeading : 0,
      pitch: 0,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('dragstart', () => {
      setAutoFollow(false);
    });

    map.on('load', () => {
      map.addSource('zone-circle', {
        type: 'geojson',
        data: createZoneCircleGeoJSON(egoLng, egoLat, zoneRadiusRef.current),
      });

      map.addLayer({
        id: 'zone-circle-fill',
        type: 'fill',
        source: 'zone-circle',
        paint: {
          'fill-color': '#38bdf8',
          'fill-opacity': 0.08,
        },
      });

      map.addLayer({
        id: 'zone-circle-outline',
        type: 'line',
        source: 'zone-circle',
        paint: {
          'line-color': '#38bdf8',
          'line-width': 2,
          'line-opacity': 0.75,
          'line-dasharray': [3, 3],
        },
      });
    });

    // Create User (Ego) Marker
    const { root, arrowEl } = createUserMarkerElement();
    const egoMarker = new maplibregl.Marker({ element: root, anchor: 'center' })
      .setLngLat([egoLng, egoLat])
      .addTo(map);

    egoStateRef.current.marker = egoMarker;
    egoStateRef.current.arrowEl = arrowEl;

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.marker.remove());
      markersRef.current.clear();
      egoMarker.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync nearbyEntities targets into imperative markersRef without React re-renders
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set<string>();

    nearbyEntities.forEach((entity) => {
      activeIds.add(entity.id);
      const existing = markersRef.current.get(entity.id);

      const e = entity as any;
      if (existing) {
        existing.targetLat = e.lat;
        existing.targetLng = e.lng;
        existing.targetHeading = e.heading ?? 0;
        return;
      }

      let root: HTMLDivElement;
      let arrowEl: HTMLDivElement | null = null;
      let isStatic = false;

      if (e.nodeType === 'VEHICLE' || e.nodeType === 'EMERGENCY') {
        const isEmergency = e.nodeType === 'EMERGENCY';
        const isThreat = Boolean(e.isThreat);
        const color = isEmergency ? '#ef4444' : isThreat ? '#f97316' : '#10b981';
        const label = `${e.vehicleNumber} · ${e.vehicleType}`;
        const created = createVehicleMarkerElement(color, label, isThreat, isEmergency);
        root = created.root;
        arrowEl = created.arrowEl;
      } else if (e.nodeType === 'TRAFFIC_SIGNAL') {
        isStatic = true;
        const bg =
          e.signalState === 'RED'
            ? '#ef4444'
            : e.signalState === 'YELLOW'
            ? '#eab308'
            : '#22c55e';
        root = createStaticMarkerElement(bg, '🚦', e.signalState);
      } else {
        isStatic = true;
        root = createStaticMarkerElement('#f59e0b', '⚠', e.signType || 'SIGN');
      }

      const marker = new maplibregl.Marker({ element: root, anchor: 'center' })
        .setLngLat([e.lng, e.lat])
        .addTo(map);

      markersRef.current.set(e.id, {
        currentLat: e.lat,
        currentLng: e.lng,
        currentHeading: e.heading ?? 0,
        targetLat: e.lat,
        targetLng: e.lng,
        targetHeading: e.heading ?? 0,
        marker,
        arrowEl,
        isStatic,
      });
    });

    // Remove entities that left the zone
    markersRef.current.forEach((state, id) => {
      if (!activeIds.has(id)) {
        state.marker.remove();
        markersRef.current.delete(id);
      }
    });
  }, [nearbyEntities]);

  // 60fps imperative animation loop: lerp positions, shortest-angle heading, jumpTo
  useEffect(() => {
    let rafId: number;

    const tick = () => {
      const map = mapRef.current;
      const ego = egoStateRef.current;

      if (map && ego.marker) {
        // Lerp ego position
        ego.currentLat = lerp(ego.currentLat, ego.targetLat, 0.14);
        ego.currentLng = lerp(ego.currentLng, ego.targetLng, 0.14);
        ego.marker.setLngLat([ego.currentLng, ego.currentLat]);

        // Read 60fps smoothed heading directly from ref
        const rawUnwrapped = unwrappedHeadingRef
          ? unwrappedHeadingRef.current
          : unwrappedHeading;
        const wrappedHeading = ((rawUnwrapped % 360) + 360) % 360;

        // Heading-Up map rotation via jumpTo (never easeTo/flyTo on continuous ticks)
        if (autoFollowRef.current) {
          map.jumpTo({
            center: [ego.currentLng, ego.currentLat],
            bearing: headingUpRef.current ? wrappedHeading : 0,
          });
        }

        // Update zone circle GeoJSON
        const zoneSource = map.getSource('zone-circle') as maplibregl.GeoJSONSource | undefined;
        if (zoneSource) {
          zoneSource.setData(
            createZoneCircleGeoJSON(ego.currentLng, ego.currentLat, zoneRadiusRef.current)
          );
        }

        // Rotate inner user arrow (0deg in Heading-Up, wrappedHeading in North-Up)
        const mapBearing = map.getBearing();
        if (ego.arrowEl) {
          const userVisualRot = headingUpRef.current ? 0 : wrappedHeading - mapBearing;
          ego.arrowEl.style.transform = `rotate(${userVisualRot}deg)`;
        }

        // Interpolate all nearby vehicle markers & inner arrows
        markersRef.current.forEach((state) => {
          state.currentLat = lerp(state.currentLat, state.targetLat, 0.14);
          state.currentLng = lerp(state.currentLng, state.targetLng, 0.14);
          state.marker.setLngLat([state.currentLng, state.currentLat]);

          if (!state.isStatic && state.arrowEl) {
            const delta = shortestAngleDelta(state.currentHeading, state.targetHeading);
            state.currentHeading = (state.currentHeading + delta * 0.15 + 360) % 360;
            const visualRot = state.currentHeading - mapBearing;
            state.arrowEl.style.transform = `rotate(${visualRot}deg)`;
          }
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [unwrappedHeading, unwrappedHeadingRef]);

  const handleLocateMe = () => {
    setAutoFollow(true);
    if (mapRef.current) {
      mapRef.current.flyTo({
        center: [egoLng, egoLat],
        zoom: 17,
        bearing: headingUp ? egoHeading : 0,
        essential: true,
      });
    }
  };

  return (
    <div className="relative h-full w-full">
      <div ref={mapContainerRef} className="h-full w-full rounded-xl overflow-hidden bg-slate-950" />
      <button
        type="button"
        onClick={handleLocateMe}
        title="Locate Me"
        className={`absolute bottom-5 right-4 z-10 flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold shadow-lg border transition-colors ${
          autoFollow
            ? 'bg-sky-500 text-slate-950 border-sky-400'
            : 'bg-slate-900/90 text-slate-100 border-slate-700 hover:bg-slate-800'
        }`}
      >
        <Crosshair className="h-4 w-4" />
        <span>Locate Me</span>
      </button>
    </div>
  );
}
