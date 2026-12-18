import { MutableRefObject, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Compass, Crosshair } from 'lucide-react';
import { AnyNode } from '../types';
import { computeZoneRadii, metersToScreenRadius, ZoneLevel } from '../utils/zonePhysics';
import {
  computeSafestRoute,
  GraphNode,
  haversineMeters as routeHaversineMeters,
  SafeRouteResult,
} from '../dsa/routeGraph';
import { DestinationInfo, DestinationSearch, RouteStats } from './DestinationSearch';
import { CompassHud, SpeedometerHud } from './MapHudOverlays';

interface V2XMapProps {
  egoLat: number;
  egoLng: number;
  egoHeading: number;
  unwrappedHeading: number;
  unwrappedHeadingRef?: MutableRefObject<number>;
  zoneRadius: number;
  egoSpeedKmh?: number;
  gpsAccuracy?: number | null;
  vehicleNumber?: string;
  nearbyEntities: AnyNode[];
  headingUp: boolean;
  onToggleHeadingUp?: () => void;
  activeZoneLevel?: ZoneLevel | null;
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

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Generates a GeoJSON FeatureCollection containing:
 * 1. A 64-point circular Polygon (`shape: 'circle'`)
 * 2. An axis-aligned rectangular Polygon (`shape: 'quadtree-box'`)
 * Returns an empty FeatureCollection when `radiusMeters <= 0`.
 */
function createCircleCoords(
  lng: number,
  lat: number,
  radiusMeters: number,
  steps = 64,
  reverse = false
): [number, number][] {
  const degLng = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));
  const degLat = radiusMeters / 110574;
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const idx = reverse ? steps - i : i;
    const theta = (idx / steps) * 2 * Math.PI;
    coords.push([lng + degLng * Math.cos(theta), lat + degLat * Math.sin(theta)]);
  }
  return coords;
}

function createZoneGeoJSON(
  lng: number,
  lat: number,
  greenZoneMax: number,
  speedMs = 0,
  steps = 64
): GeoJSON.FeatureCollection {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    !Number.isFinite(greenZoneMax) ||
    greenZoneMax <= 0
  ) {
    return {
      type: 'FeatureCollection',
      features: [],
    };
  }

  const normalizedMax = greenZoneMax <= 5 ? greenZoneMax * 1000 : greenZoneMax;
  const { redRadius, yellowRadius, greenRadius } = computeZoneRadii(speedMs, normalizedMax);

  const degLng = greenRadius / (111320 * Math.cos((lat * Math.PI) / 180));
  const degLat = greenRadius / 110574;

  const minLng = lng - degLng;
  const maxLng = lng + degLng;
  const minLat = lat - degLat;
  const maxLat = lat + degLat;

  const boxCoords: [number, number][] = [
    [minLng, minLat],
    [maxLng, minLat],
    [maxLng, maxLat],
    [minLng, maxLat],
    [minLng, minLat],
  ];

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { zone: 'GREEN' },
        geometry: {
          type: 'Polygon',
          coordinates: [createCircleCoords(lng, lat, greenRadius, steps, false)],
        },
      },
      {
        type: 'Feature',
        properties: { zone: 'YELLOW' },
        geometry: {
          type: 'Polygon',
          coordinates: [createCircleCoords(lng, lat, yellowRadius, steps, false)],
        },
      },
      {
        type: 'Feature',
        properties: { zone: 'RED' },
        geometry: {
          type: 'Polygon',
          coordinates: [createCircleCoords(lng, lat, redRadius, steps, false)],
        },
      },
      {
        type: 'Feature',
        properties: { zone: 'QUADTREE' },
        geometry: {
          type: 'Polygon',
          coordinates: [boxCoords],
        },
      },
    ],
  };
}

function createUserMarkerElement(vehicleNumber?: string): {
  root: HTMLDivElement;
  arrowEl: HTMLDivElement;
} {
  const root = document.createElement('div');
  root.style.cssText =
    'position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;pointer-events:none;';

  // Translucent accuracy halo
  const halo = document.createElement('div');
  halo.style.cssText =
    'position:absolute;inset:2px;border-radius:9999px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);';
  root.appendChild(halo);

  // Inner rotatable container (NEVER rotate .maplibregl-marker directly)
  const arrowEl = document.createElement('div');
  arrowEl.style.cssText =
    'width:40px;height:40px;display:flex;align-items:center;justify-content:center;position:relative;will-change:transform;';
  arrowEl.innerHTML = `
    <svg width="40" height="40" viewBox="0 0 56 56" style="position:absolute;inset:0;pointer-events:none;">
      <defs>
        <linearGradient id="fovGrad" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45" />
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d="M28 28 L10 4 A26 26 0 0 1 46 4 Z" fill="url(#fovGrad)" />
    </svg>
    <svg width="24" height="24" viewBox="0 0 24 24" style="filter:drop-shadow(0 0 8px rgba(56,189,248,0.9));position:relative;z-index:2;">
      <polygon points="12,2 21,20 12,16 3,20" fill="#38bdf8" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round" />
      <polygon points="12,2 21,20 12,16" fill="#7dd3fc" opacity="0.7" />
    </svg>
  `;
  root.appendChild(arrowEl);

  if (vehicleNumber) {
    const badge = document.createElement('div');
    badge.style.cssText =
      'position:absolute;top:44px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.85);color:#e2e8f0;font-size:10px;font-family:monospace;padding:1px 5px;border-radius:4px;border:1px solid rgba(56,189,248,0.4);white-space:nowrap;';
    badge.textContent = vehicleNumber;
    root.appendChild(badge);
  }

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
  egoSpeedKmh = 0,
  gpsAccuracy,
  vehicleNumber,
  nearbyEntities,
  headingUp,
  onToggleHeadingUp,
  activeZoneLevel,
}: V2XMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [autoFollow, setAutoFollow] = useState(true);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [destination, setDestination] = useState<DestinationInfo | null>(null);
  const [routeDistanceMeters, setRouteDistanceMeters] = useState<number | null>(null);
  const [routeEtaSeconds, setRouteEtaSeconds] = useState<number | null>(null);
  const [routeStats, setRouteStats] = useState<RouteStats | null>(null);
  const [routeToast, setRouteToast] = useState<string | null>(null);
  const [zoneSrcOk, setZoneSrcOk] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [svgScreenCenter, setSvgScreenCenter] = useState<{ x: number; y: number; zoom: number } | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);
  const routeCoordsRef = useRef<[number, number][]>([]);
  const routeResultRef = useRef<SafeRouteResult | null>(null);
  const ensureLayersRef = useRef<(() => void) | null>(null);
  const warnedZoneMissingRef = useRef(false);
  const styleReadyRef = useRef(false);
  const hasInitialFixRef = useRef(false);
  const autoFollowRef = useRef(true);
  const headingUpRef = useRef(headingUp);
  const zoneRadiusRef = useRef(zoneRadius);
  const egoSpeedMsRef = useRef(egoSpeedKmh / 3.6);
  const localHeadingRef = useRef(egoHeading);
  const centerAnchorRef = useRef({
    lng: egoLng,
    lat: egoLat,
    heading: egoHeading,
    speedMs: egoSpeedKmh / 3.6,
  });
  const isNavigatingRef = useRef(false);
  const lastRerouteAtRef = useRef(0);
  const svgGreenRef = useRef<SVGCircleElement | null>(null);
  const svgYellowRef = useRef<SVGCircleElement | null>(null);
  const svgRedRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    localHeadingRef.current = egoHeading;
  }, [egoHeading]);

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

  useEffect(() => {
    egoSpeedMsRef.current = egoSpeedKmh / 3.6;
  }, [egoSpeedKmh]);

  const syncZoneSource = (latVal = egoLat, lngVal = egoLng, radVal = zoneRadiusRef.current, speedVal = egoSpeedMsRef.current) => {
    const map = mapRef.current;
    if (!map) return;
    const safeLat = Number.isFinite(latVal) ? latVal : 12.9716;
    const safeLng = Number.isFinite(lngVal) ? lngVal : 77.5946;
    const safeRad = radVal === 0 ? 0 : Math.min(2000, Math.max(50, radVal));
    const safeSpeed = Number.isFinite(speedVal) ? speedVal : 0;

    const zSrc = map.getSource('zone-source') as maplibregl.GeoJSONSource | undefined;
    const cSrc = map.getSource('zone-centers-source') as maplibregl.GeoJSONSource | undefined;
    if (zSrc) {
      const data = createZoneGeoJSON(safeLng, safeLat, safeRad, safeSpeed);
      zSrc.setData(data);
      setZoneSrcOk(data.features.length > 0 || safeRad === 0);
    } else {
      setZoneSrcOk(false);
    }
    if (cSrc) {
      const radii = computeZoneRadii(safeSpeed, safeRad);
      cSrc.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {
              redR: Math.round(radii.redRadius),
              yellowR: Math.round(radii.yellowRadius),
              greenR: Math.round(radii.greenRadius),
            },
            geometry: { type: 'Point', coordinates: [safeLng, safeLat] },
          },
        ],
      });
    }
  };

  // Immediately resize zone-source GeoJSON when zoneRadius, egoSpeedKmh, ego coordinates, or mapLoaded change
  useEffect(() => {
    if (!mapLoaded) return;
    syncZoneSource(egoLat, egoLng, zoneRadius, egoSpeedKmh / 3.6);
  }, [zoneRadius, egoSpeedKmh, egoLat, egoLng, mapLoaded]);

  // Smoothly adjust map zoom when zoneRadius changes so the circle perimeter remains visible
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || zoneRadius <= 0) return;
    const idealZoom = Math.min(16.5, Math.max(12.5, 16.2 - Math.log2(zoneRadius / 150)));
    map.easeTo({ zoom: idealZoom, duration: 300 });
  }, [zoneRadius, mapLoaded]);

  // Update inner GPS accuracy ring GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const accSource = map.getSource('gps-accuracy-source') as maplibregl.GeoJSONSource | undefined;
    if (!accSource) return;
    if (!gpsAccuracy || gpsAccuracy <= 0) {
      accSource.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    const degLng = gpsAccuracy / (111320 * Math.cos((egoLat * Math.PI) / 180));
    const degLat = gpsAccuracy / 110574;
    const coords: [number, number][] = [];
    for (let i = 0; i <= 48; i++) {
      const theta = (i / 48) * 2 * Math.PI;
      coords.push([egoLng + degLng * Math.cos(theta), egoLat + degLat * Math.sin(theta)]);
    }
    accSource.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [coords] },
        },
      ],
    });
  }, [gpsAccuracy, egoLat, egoLng, mapLoaded]);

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
            id: 'background',
            type: 'background',
            paint: {
              'background-color': '#0b1220',
            },
          },
          {
            id: 'osm-basemap',
            type: 'raster',
            source: 'osm',
            paint: {
              'raster-brightness-min': 0.05,
              'raster-brightness-max': 0.62,
              'raster-saturation': -0.65,
              'raster-contrast': 0.18,
            },
          },
        ],
      },
      center: [egoLng, egoLat],
      zoom: 14.5,
      bearing: headingUp ? egoHeading : 0,
      pitch: 0,
    });

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(mapContainerRef.current);

    const handleWindowResize = () => map.resize();
    window.addEventListener('resize', handleWindowResize);
    map.resize();

    map.on('error', (ev) => {
      console.warn('[V2XMap] MapLibre tile/render error:', ev?.error || ev);
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('dragstart', (e) => {
      if (e.originalEvent) {
        setAutoFollow(false);
      }
    });

    const ensureZoneAndRouteLayers = () => {
      if (!styleReadyRef.current) return;

      if (!map.getSource('zone-source')) {
        map.addSource('zone-source', {
          type: 'geojson',
          data: createZoneGeoJSON(egoLng, egoLat, zoneRadiusRef.current, egoSpeedMsRef.current),
        });
      }

      if (!map.getSource('zone-centers-source')) {
        map.addSource('zone-centers-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: { redR: 80, yellowR: 250, greenR: 1000 },
                geometry: { type: 'Point', coordinates: [egoLng, egoLat] },
              },
            ],
          },
        });
      }

      if (!map.getSource('destination-route-source')) {
        map.addSource('destination-route-source', {
          type: 'geojson',
          data:
            routeCoordsRef.current.length >= 2
              ? {
                  type: 'FeatureCollection',
                  features: [
                    {
                      type: 'Feature',
                      properties: {},
                      geometry: { type: 'LineString', coordinates: routeCoordsRef.current },
                    },
                  ],
                }
              : { type: 'FeatureCollection', features: [] },
        });
      }

      if (!map.getLayer('zone-green-fill')) {
        map.addLayer({
          id: 'zone-green-fill',
          type: 'fill',
          source: 'zone-source',
          filter: ['==', ['get', 'zone'], 'GREEN'],
          paint: {
            'fill-color': '#22c55e',
            'fill-opacity': 0.18,
          },
        });
      }

      if (!map.getLayer('zone-green-line')) {
        map.addLayer({
          id: 'zone-green-line',
          type: 'line',
          source: 'zone-source',
          filter: ['==', ['get', 'zone'], 'GREEN'],
          paint: {
            'line-color': '#22c55e',
            'line-width': 2.5,
          },
        });
      }

      if (!map.getLayer('zone-yellow-fill')) {
        map.addLayer({
          id: 'zone-yellow-fill',
          type: 'fill',
          source: 'zone-source',
          filter: ['==', ['get', 'zone'], 'YELLOW'],
          paint: {
            'fill-color': '#eab308',
            'fill-opacity': 0.24,
          },
        });
      }

      if (!map.getLayer('zone-yellow-line')) {
        map.addLayer({
          id: 'zone-yellow-line',
          type: 'line',
          source: 'zone-source',
          filter: ['==', ['get', 'zone'], 'YELLOW'],
          paint: {
            'line-color': '#facc15',
            'line-width': 2.5,
          },
        });
      }

      if (!map.getLayer('zone-red-fill')) {
        map.addLayer({
          id: 'zone-red-fill',
          type: 'fill',
          source: 'zone-source',
          filter: ['==', ['get', 'zone'], 'RED'],
          paint: {
            'fill-color': '#ef4444',
            'fill-opacity': 0.34,
          },
        });
      }

      if (!map.getLayer('zone-red-line')) {
        map.addLayer({
          id: 'zone-red-line',
          type: 'line',
          source: 'zone-source',
          filter: ['==', ['get', 'zone'], 'RED'],
          paint: {
            'line-color': '#ef4444',
            'line-width': 3,
          },
        });
      }

      if (!map.getLayer('quadtree-box-outline')) {
        map.addLayer({
          id: 'quadtree-box-outline',
          type: 'line',
          source: 'zone-source',
          filter: ['==', ['get', 'zone'], 'QUADTREE'],
          paint: {
            'line-color': '#cbd5e1',
            'line-width': 1.5,
            'line-dasharray': [4, 4],
          },
        });
      }

      if (!map.getLayer('destination-route-casing')) {
        map.addLayer({
          id: 'destination-route-casing',
          type: 'line',
          source: 'destination-route-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#0f172a',
            'line-width': 7,
            'line-opacity': 0.85,
          },
        });
      }

      if (!map.getLayer('destination-route-line')) {
        map.addLayer({
          id: 'destination-route-line',
          type: 'line',
          source: 'destination-route-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#38bdf8',
            'line-width': 4,
            'line-opacity': 0.92,
            'line-dasharray': [2, 1.5],
          },
        });
      }

      const stackOrder = [
        'zone-green-fill',
        'zone-green-line',
        'zone-yellow-fill',
        'zone-yellow-line',
        'zone-red-fill',
        'zone-red-line',
        'quadtree-box-outline',
        'destination-route-casing',
        'destination-route-line',
      ];
      for (const layerId of stackOrder) {
        if (map.getLayer(layerId)) {
          map.moveLayer(layerId);
        }
      }
    };

    ensureLayersRef.current = ensureZoneAndRouteLayers;
    map.on('style.load', () => {
      styleReadyRef.current = true;
      ensureZoneAndRouteLayers();
      syncZoneSource();
    });

    map.on('moveend', () => {
      syncZoneSource();
      const pt = map.project([egoLng, egoLat]);
      setSvgScreenCenter({ x: pt.x, y: pt.y, zoom: map.getZoom() });
    });

    map.on('move', () => {
      const pt = map.project([egoLng, egoLat]);
      setSvgScreenCenter({ x: pt.x, y: pt.y, zoom: map.getZoom() });
    });

    map.once('idle', () => {
      styleReadyRef.current = true;
      ensureZoneAndRouteLayers();
      const safeSpeedMs = Number.isFinite(egoSpeedMsRef.current) ? egoSpeedMsRef.current : 0;
      const zSrc = map.getSource('zone-source') as maplibregl.GeoJSONSource | undefined;
      if (zSrc) {
        zSrc.setData(createZoneGeoJSON(egoLng, egoLat, zoneRadiusRef.current, safeSpeedMs));
      }
      const rSrc = map.getSource('destination-route-source') as maplibregl.GeoJSONSource | undefined;
      if (rSrc && routeCoordsRef.current.length >= 2) {
        rSrc.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: routeCoordsRef.current },
            },
          ],
        });
      }
    });

    map.on('load', () => {
      styleReadyRef.current = true;
      map.resize();
      ensureZoneAndRouteLayers();

      ensureZoneAndRouteLayers();

      map.addSource('gps-accuracy-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'gps-accuracy-fill',
        type: 'fill',
        source: 'gps-accuracy-source',
        paint: {
          'fill-color': '#38bdf8',
          'fill-opacity': 0.12,
        },
      });

      map.addLayer({
        id: 'gps-accuracy-outline',
        type: 'line',
        source: 'gps-accuracy-source',
        paint: {
          'line-color': '#38bdf8',
          'line-width': 1,
          'line-opacity': 0.45,
        },
      });

      setMapLoaded(true);
    });

    // Create User (Ego) Marker
    const { root, arrowEl } = createUserMarkerElement(vehicleNumber);
    const egoMarker = new maplibregl.Marker({ element: root, anchor: 'center' })
      .setLngLat([egoLng, egoLat])
      .addTo(map);

    egoStateRef.current.marker = egoMarker;
    egoStateRef.current.arrowEl = arrowEl;

    mapRef.current = map;

    return () => {
      window.removeEventListener('resize', handleWindowResize);
      resizeObserver.disconnect();
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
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

      const category = e.nodeCategory || e.nodeType || e.type || 'VEHICLE';

      if (category === 'SIGNAL' || category === 'TRAFFIC_SIGNAL') {
        isStatic = true;
        const bg =
          e.signalState === 'RED'
            ? '#ef4444'
            : e.signalState === 'YELLOW'
            ? '#eab308'
            : '#22c55e';
        root = createStaticMarkerElement(bg, '🚦', e.signalState);
      } else if (category === 'SIGN' || category === 'TRAFFIC_SIGN') {
        isStatic = true;
        root = createStaticMarkerElement('#f59e0b', '⚠', e.signType || 'SIGN');
      } else {
        const isEmergency = category === 'EMERGENCY';
        const isThreat = Boolean(e.isThreat);
        const color = isEmergency ? '#ef4444' : isThreat ? '#f97316' : '#10b981';
        const label = `${e.vehicleNumber || 'NODE'} · ${e.vehicleType || 'Car'}`;
        const created = createVehicleMarkerElement(color, label, isThreat, isEmergency);
        root = created.root;
        arrowEl = created.arrowEl;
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
        // Snap immediately on first GPS fix or >50m jump; lerp small continuous movements
        const distJump = haversineMeters(
          ego.currentLat,
          ego.currentLng,
          ego.targetLat,
          ego.targetLng
        );
        if (!hasInitialFixRef.current || distJump > 50) {
          ego.currentLat = ego.targetLat;
          ego.currentLng = ego.targetLng;
          hasInitialFixRef.current = true;
        } else {
          ego.currentLat = lerp(ego.currentLat, ego.targetLat, 0.18);
          ego.currentLng = lerp(ego.currentLng, ego.targetLng, 0.18);
        }
        ego.marker.setLngLat([ego.currentLng, ego.currentLat]);

        // Read 60fps smoothed heading directly from ref
        const rawUnwrapped = unwrappedHeadingRef
          ? unwrappedHeadingRef.current
          : unwrappedHeading;
        const wrappedHeading = ((rawUnwrapped % 360) + 360) % 360;

        // Update shared centerAnchorRef as sole source of truth
        centerAnchorRef.current = {
          lng: ego.currentLng,
          lat: ego.currentLat,
          heading: wrappedHeading,
          speedMs: egoSpeedMsRef.current,
        };
        const anchor = centerAnchorRef.current;

        // Heading-Up map rotation via jumpTo (never easeTo/flyTo on continuous ticks)
        if (autoFollowRef.current) {
          map.jumpTo({
            center: [anchor.lng, anchor.lat],
            bearing: headingUpRef.current ? wrappedHeading : 0,
          });
        }

        // Update zone circle & Quadtree bounding box GeoJSON
        const zoneSource = map.getSource('zone-source') as maplibregl.GeoJSONSource | undefined;
        if (zoneSource) {
          zoneSource.setData(
            createZoneGeoJSON(
              anchor.lng,
              anchor.lat,
              zoneRadiusRef.current,
              anchor.speedMs
            )
          );
        }

        // Update SVG ring overlay directly at 60fps so node stays dead-center
        const pt = map.project([anchor.lng, anchor.lat]);
        const z = map.getZoom();
        const radii = computeZoneRadii(anchor.speedMs, zoneRadiusRef.current);
        const updateSvgCircle = (el: SVGCircleElement | null, rMeters: number) => {
          if (!el) return;
          el.setAttribute('cx', String(pt.x));
          el.setAttribute('cy', String(pt.y));
          el.setAttribute('r', String(metersToScreenRadius(rMeters, anchor.lat, z)));
        };
        updateSvgCircle(svgGreenRef.current, radii.greenRadius);
        updateSvgCircle(svgYellowRef.current, radii.yellowRadius);
        updateSvgCircle(svgRedRef.current, radii.redRadius);

        // Off-route (>60m) silent reroute check during active navigation
        if (
          isNavigatingRef.current &&
          routeCoordsRef.current.length >= 2 &&
          Date.now() - lastRerouteAtRef.current > 6000
        ) {
          let minDist = Infinity;
          for (let i = 0; i < routeCoordsRef.current.length; i += 2) {
            const [cLng, cLat] = routeCoordsRef.current[i];
            const d = haversineMeters(anchor.lat, anchor.lng, cLat, cLng);
            if (d < minDist) minDist = d;
          }
          if (minDist > 60 && destination) {
            lastRerouteAtRef.current = Date.now();
            computeSafestRoute(
              anchor.lat,
              anchor.lng,
              destination.lat,
              destination.lng,
              buildHazardPenaltyFn()
            ).then((res) => {
              applyRouteResult(res);
              if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.speak(new SpeechSynthesisUtterance('Rerouting.'));
              }
            });
          }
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

  const buildHazardPenaltyFn = () => {
    const hazards = nearbyEntities.filter((n) => {
      if (n.type === 'EMERGENCY') return true;
      const dist = n.distance ?? Infinity;
      return dist <= zoneRadiusRef.current;
    });
    return (_from: GraphNode, to: GraphNode) => {
      let penalty = 0;
      for (const h of hazards) {
        const d = routeHaversineMeters(to.lat, to.lng, h.lat, h.lng);
        if (d < 120) penalty += 25;
        else if (d < 250) penalty += 10;
      }
      return penalty;
    };
  };

  const applyRouteResult = (result: SafeRouteResult) => {
    const map = mapRef.current;
    routeResultRef.current = result;
    routeCoordsRef.current = result.coordinates;
    setRouteDistanceMeters(result.totalDistanceMeters);
    setRouteEtaSeconds(result.totalDurationSeconds);
    setRouteStats({
      nodesCount: result.nodes.length,
      visitedCount: result.visitedCount,
      hazardsAvoided: result.totalHazardPenalty > 0 ? Math.max(1, Math.round(result.totalHazardPenalty / 10)) : 0,
      source: result.source,
    });
    if (map) {
      ensureLayersRef.current?.();
      const src = map.getSource('destination-route-source') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (src) {
        src.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: result.coordinates },
            },
          ],
        });
      }
    }
  };

  const handleSelectDestination = async (dest: DestinationInfo) => {
    setDestination(dest);
    setRouteToast(null);
    const map = mapRef.current;
    if (!map) return;

    if (!destMarkerRef.current) {
      const el = document.createElement('div');
      el.innerHTML = `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 36 14 36C14 36 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="#0ea5e9"/>
        <circle cx="14" cy="14" r="6" fill="#0f172a"/>
        <circle cx="14" cy="14" r="3" fill="#38bdf8"/>
      </svg>`;
      destMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([dest.lng, dest.lat])
        .addTo(map);
    } else {
      destMarkerRef.current.setLngLat([dest.lng, dest.lat]);
    }

    const result = await computeSafestRoute(
      egoLat,
      egoLng,
      dest.lat,
      dest.lng,
      buildHazardPenaltyFn()
    );
    applyRouteResult(result);
    autoFollowRef.current = false;
    setAutoFollow(false);
    map.flyTo({ center: [dest.lng, dest.lat], zoom: 15, duration: 700 });
  };

  const handleStartNavigation = async () => {
    const map = mapRef.current;
    if (!map || !destination) return;
    if (!routeResultRef.current || routeCoordsRef.current.length < 2) {
      const result = await computeSafestRoute(
        egoLat,
        egoLng,
        destination.lat,
        destination.lng,
        buildHazardPenaltyFn()
      );
      applyRouteResult(result);
    }
    isNavigatingRef.current = true;
    setIsNavigating(true);
    autoFollowRef.current = true;
    setAutoFollow(true);
    map.stop();
    map.easeTo({
      center: [egoLng, egoLat],
      zoom: Math.max(map.getZoom(), 16.5),
      bearing: headingUp ? egoHeading : 0,
      pitch: 52,
      duration: 600,
    });
  };

  const handleShowRoute = async () => {
    const map = mapRef.current;
    if (!map) return;
    if (!Number.isFinite(egoLat) || !Number.isFinite(egoLng)) {
      setRouteToast('Waiting for valid GPS location...');
      return;
    }
    if (!destination) {
      setRouteToast('Select a destination first.');
      return;
    }
    setRouteToast(null);

    if (!routeResultRef.current || routeCoordsRef.current.length < 2) {
      const result = await computeSafestRoute(
        egoLat,
        egoLng,
        destination.lat,
        destination.lng,
        buildHazardPenaltyFn()
      );
      applyRouteResult(result);
    } else {
      ensureLayersRef.current?.();
    }

    autoFollowRef.current = false;
    setAutoFollow(false);

    const bounds = new maplibregl.LngLatBounds([egoLng, egoLat], [egoLng, egoLat]);
    bounds.extend([destination.lng, destination.lat]);
    routeCoordsRef.current.forEach((c) => bounds.extend(c));

    if (!bounds.isEmpty()) {
      map.resize();
      const rect = mapContainerRef.current?.getBoundingClientRect();
      const w = rect?.width ?? 360;
      const h = rect?.height ?? 360;
      const safePad = Math.max(20, Math.min(56, Math.floor(Math.min(w, h) * 0.14)));
      map.fitBounds(bounds, {
        padding: safePad,
        bearing: 0,
        maxZoom: 16,
        duration: 500,
      });
    }
  };

  const handleClearDestination = () => {
    isNavigatingRef.current = false;
    setIsNavigating(false);
    setDestination(null);
    mapRef.current?.easeTo({ pitch: 0, duration: 400 });
    setRouteDistanceMeters(null);
    setRouteEtaSeconds(null);
    setRouteStats(null);
    setRouteToast(null);
    routeCoordsRef.current = [];
    routeResultRef.current = null;
    destMarkerRef.current?.remove();
    destMarkerRef.current = null;
    const map = mapRef.current;
    const src = map?.getSource('destination-route-source') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (src) {
      src.setData({ type: 'FeatureCollection', features: [] });
    }
  };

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

  const { redRadius, yellowRadius, greenRadius } = computeZoneRadii(
    egoSpeedKmh / 3.6,
    zoneRadius
  );

  const stopOverlayPropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      <div
        ref={mapContainerRef}
        className="absolute inset-0 w-full h-full"
      />

      {/* SVG Ring Overlay Fallback (always visible, pointer-events-none) */}
      {greenRadius > 0 && (
        <svg className="pointer-events-none absolute inset-0 z-10 w-full h-full overflow-visible">
          <circle
            ref={svgGreenRef}
            cx={svgScreenCenter?.x ?? 0}
            cy={svgScreenCenter?.y ?? 0}
            r={svgScreenCenter ? metersToScreenRadius(greenRadius, egoLat, svgScreenCenter.zoom) : 0}
            fill="rgba(34, 197, 94, 0.08)"
            stroke="#22c55e"
            strokeWidth={1.5}
          />
          <circle
            ref={svgYellowRef}
            cx={svgScreenCenter?.x ?? 0}
            cy={svgScreenCenter?.y ?? 0}
            r={svgScreenCenter ? metersToScreenRadius(yellowRadius, egoLat, svgScreenCenter.zoom) : 0}
            fill="rgba(234, 179, 8, 0.12)"
            stroke="#facc15"
            strokeWidth={2}
          />
          <circle
            ref={svgRedRef}
            cx={svgScreenCenter?.x ?? 0}
            cy={svgScreenCenter?.y ?? 0}
            r={svgScreenCenter ? metersToScreenRadius(redRadius, egoLat, svgScreenCenter.zoom) : 0}
            fill="rgba(239, 68, 68, 0.18)"
            stroke="#ef4444"
            strokeWidth={2.5}
          />
        </svg>
      )}

      {/* Turn-by-Turn Navigation HUD Banner */}
      {isNavigating && destination && (
        <div className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-md rounded-xl bg-emerald-950/95 border border-emerald-500/50 px-3.5 py-2.5 shadow-2xl backdrop-blur-md flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-emerald-300 truncate">
              Head toward {destination.name}
            </div>
            <div className="text-[11px] font-mono text-slate-200">
              {routeDistanceMeters !== null
                ? routeDistanceMeters >= 1000
                  ? `${(routeDistanceMeters / 1000).toFixed(1)} km`
                  : `${Math.round(routeDistanceMeters)} m`
                : '--'}
              {' • '}
              {routeEtaSeconds !== null ? `${Math.max(1, Math.round(routeEtaSeconds / 60))} min` : '--'}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleLocateMe}
              className="px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 text-[11px] font-semibold"
            >
              Recenter
            </button>
            <button
              type="button"
              onClick={handleClearDestination}
              className="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-[11px] font-semibold"
            >
              Exit Nav
            </button>
          </div>
        </div>
      )}

      {/* Unified Floating Overlays Grid */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3">
        {routeToast && (
          <div className="pointer-events-auto self-center rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-xs text-amber-200 shadow-lg backdrop-blur-md">
            {routeToast}
          </div>
        )}
        {/* Top Row: Search Bar + Compass HUD */}
        <div className="flex items-start gap-2">
          <DestinationSearch
            destination={destination}
            routeDistanceMeters={routeDistanceMeters}
            routeEtaSeconds={routeEtaSeconds}
            routeStats={routeStats}
            isNavigating={isNavigating}
            onSelectDestination={handleSelectDestination}
            onShowRoute={handleShowRoute}
            onStartNavigation={handleStartNavigation}
            onClearDestination={handleClearDestination}
          />
          <CompassHud
            currentHeadingRef={unwrappedHeadingRef ?? localHeadingRef}
            headingDeg={egoHeading}
            isHeadingUp={headingUp}
            onToggleHeadingUp={onToggleHeadingUp}
          />
        </div>

        {/* Bottom Row: Speedometer HUD + R/Y/G Pill + Locate Me / Heading-Up */}
        <div className="flex items-end justify-between gap-2">
          <SpeedometerHud
            speedKmh={egoSpeedKmh}
            activeZoneLevel={activeZoneLevel}
          />

          <div className="hidden sm:flex items-center gap-2 rounded-full bg-slate-900/90 border border-slate-700/80 px-3 py-1.5 text-[11px] font-mono text-slate-200 shadow-lg backdrop-blur-sm">
            <span className="text-slate-300">Zones: 3 rings</span>
            <span className="text-slate-500">|</span>
            <span className="text-red-400 font-semibold">{Math.round(redRadius)}</span>
            <span className="text-slate-500">/</span>
            <span className="text-yellow-400 font-semibold">{Math.round(yellowRadius)}</span>
            <span className="text-slate-500">/</span>
            <span className="text-emerald-400 font-semibold">{Math.round(greenRadius)}m</span>
            <span className="text-slate-500">|</span>
            <span className={zoneSrcOk ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
              src: {zoneSrcOk ? 'OK' : 'ERR'}
            </span>
          </div>

          <div
            className="pointer-events-auto shrink-0 flex flex-col gap-2"
            onPointerDown={stopOverlayPropagation}
            onTouchStart={stopOverlayPropagation}
            onMouseDown={stopOverlayPropagation}
          >
            {onToggleHeadingUp && (
              <button
                type="button"
                onClick={onToggleHeadingUp}
                title={headingUp ? 'Switch to North-Up' : 'Switch to Heading-Up'}
                className={`flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold shadow-lg border transition-colors ${
                  headingUp
                    ? 'bg-slate-900/90 text-sky-300 border-sky-500/40 hover:bg-slate-800'
                    : 'bg-slate-900/90 text-slate-200 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{headingUp ? 'Heading-Up' : 'North-Up'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleLocateMe}
              title="Locate Me"
              className={`flex items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold shadow-lg border transition-colors ${
                autoFollow
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-slate-900/90 text-slate-100 border-slate-700 hover:bg-slate-800'
              }`}
            >
              <Crosshair className="h-4 w-4" />
              <span>Locate Me</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
