import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet-rotate';
import { Crosshair } from 'lucide-react';
import { AnyNode } from '../types';

interface V2XMapProps {
  egoLat: number;
  egoLng: number;
  egoHeading: number;
  unwrappedHeading: number;
  zoneRadius: number;
  nearbyEntities: AnyNode[];
  headingUp: boolean;
}

function createUserChevronIcon(visualRotation: number) {
  return L.divIcon({
    className: 'custom-v2x-user-icon',
    html: `
      <div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center;">
        <div style="transform:rotate(${visualRotation}deg);width:56px;height:56px;display:flex;align-items:center;justify-content:center;position:relative;">
          <!-- Forward FOV cone beam -->
          <svg width="56" height="56" viewBox="0 0 56 56" style="position:absolute;inset:0;pointer-events:none;">
            <defs>
              <linearGradient id="fovGrad" x1="0%" y1="100%" x2="0%" y2="0%">
                <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45" />
                <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path d="M28 28 L10 4 A26 26 0 0 1 46 4 Z" fill="url(#fovGrad)" />
          </svg>
          <!-- Glowing 3D-style cyan navigation chevron -->
          <svg width="28" height="28" viewBox="0 0 24 24" style="filter:drop-shadow(0 0 6px rgba(56,189,248,0.85));position:relative;z-index:2;">
            <polygon points="12,2 21,20 12,16 3,20" fill="#38bdf8" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round" />
            <polygon points="12,2 21,20 12,16" fill="#7dd3fc" opacity="0.65" />
          </svg>
        </div>
      </div>
    `,
    iconSize: [56, 56],
    iconAnchor: [28, 28],
  });
}

function createVehicleChevronIcon(
  color: string,
  heading: number,
  mapBearing: number,
  label: string,
  isThreat = false,
  isEmergency = false
) {
  const visualRotation = heading + mapBearing;
  const pulseRing = isEmergency
    ? `<span style="position:absolute;inset:-8px;border-radius:9999px;border:2px solid #ef4444;box-shadow:0 0 12px #3b82f6;animation:ping 1s cubic-bezier(0,0,0.2,1) infinite;opacity:0.85;"></span>`
    : isThreat
    ? `<span style="position:absolute;inset:-6px;border-radius:9999px;border:2px solid #f97316;animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;opacity:0.75;"></span>`
    : '';

  return L.divIcon({
    className: 'custom-v2x-icon',
    html: `
      <div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
        ${pulseRing}
        <div style="transform:rotate(${visualRotation}deg);width:26px;height:26px;display:flex;align-items:center;justify-content:center;">
          <svg width="24" height="24" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.6));">
            <polygon points="12,2 20,20 12,16 4,20" fill="${color}" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round" />
          </svg>
        </div>
        <span style="position:absolute;top:28px;white-space:nowrap;font-size:10px;font-weight:700;background:#0f172ae6;color:#f8fafc;padding:1px 6px;border-radius:9999px;border:1px solid #334155;">${label}</span>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

function createStaticIcon(bg: string, text: string, label = '') {
  return L.divIcon({
    className: 'custom-v2x-icon',
    html: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;">
        <div style="width:24px;height:24px;border-radius:6px;background:${bg};border:2px solid #0f172a;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#0f172a;box-shadow:0 2px 6px rgba(0,0,0,0.5);">
          ${text}
        </div>
        ${label ? `<span style="margin-top:2px;white-space:nowrap;font-size:9px;font-weight:700;background:#0f172acc;color:#f8fafc;padding:1px 4px;border-radius:4px;">${label}</span>` : ''}
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export function V2XMap({
  egoLat,
  egoLng,
  egoHeading,
  unwrappedHeading,
  zoneRadius,
  nearbyEntities,
  headingUp,
}: V2XMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const egoMarkerRef = useRef<L.Marker | null>(null);
  const zoneCircleRef = useRef<L.Circle | null>(null);
  const entityLayerRef = useRef<L.LayerGroup | null>(null);
  const [autoFollow, setAutoFollow] = useState(true);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [egoLat, egoLng],
      zoom: 17,
      zoomControl: true,
      rotate: true,
      touchRotate: true,
      bearing: headingUp ? -egoHeading : 0,
    } as L.MapOptions & { rotate?: boolean; touchRotate?: boolean; bearing?: number });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const entityLayer = L.layerGroup().addTo(map);
    const zoneCircle = L.circle([egoLat, egoLng], {
      radius: zoneRadius,
      color: '#38bdf8',
      fillColor: '#0ea5e9',
      fillOpacity: 0.12,
      weight: 2,
      dashArray: '6 4',
    }).addTo(map);

    const egoMarker = L.marker([egoLat, egoLng], {
      icon: createUserChevronIcon(headingUp ? 0 : unwrappedHeading),
      zIndexOffset: 1000,
    }).addTo(map);

    map.on('dragstart', () => {
      setAutoFollow(false);
    });

    mapRef.current = map;
    entityLayerRef.current = entityLayer;
    zoneCircleRef.current = zoneCircle;
    egoMarkerRef.current = egoMarker;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update ego position, heading, zone circle, and map bearing (no animation queue)
  useEffect(() => {
    const map = mapRef.current as (L.Map & { setBearing?: (b: number) => void }) | null;
    if (!map || !egoMarkerRef.current || !zoneCircleRef.current) return;

    const mapBearing = headingUp ? -unwrappedHeading : 0;
    if (typeof map.setBearing === 'function') {
      map.setBearing(mapBearing);
    }

    if (autoFollow) {
      map.setView([egoLat, egoLng], map.getZoom(), { animate: false });
    }

    // In Heading-Up mode, keep user chevron fixed pointing straight UP (0deg)
    egoMarkerRef.current.setLatLng([egoLat, egoLng]);
    egoMarkerRef.current.setIcon(createUserChevronIcon(headingUp ? 0 : unwrappedHeading));
    zoneCircleRef.current.setLatLng([egoLat, egoLng]);
    zoneCircleRef.current.setRadius(zoneRadius);
  }, [egoLat, egoLng, unwrappedHeading, zoneRadius, headingUp, autoFollow]);

  // Update nearby entities
  useEffect(() => {
    if (!entityLayerRef.current) return;
    const layer = entityLayerRef.current;
    layer.clearLayers();
    const mapBearing = headingUp ? -egoHeading : 0;

    for (const entity of nearbyEntities) {
      let marker: L.Marker;
      if (entity.type === 'EMERGENCY') {
        const label = `${entity.vehicleType || entity.emergencyType} • ${entity.vehicleNumber}`;
        marker = L.marker([entity.lat, entity.lng], {
          icon: createVehicleChevronIcon('#ef4444', entity.heading, mapBearing, label, true, true),
        });
      } else if (entity.type === 'VEHICLE') {
        const isThreat = entity.alertPriority === 2;
        const label = `${entity.vehicleType || 'Car'} • ${entity.vehicleNumber}`;
        marker = L.marker([entity.lat, entity.lng], {
          icon: createVehicleChevronIcon(
            isThreat ? '#f97316' : '#22c55e',
            entity.heading,
            mapBearing,
            label,
            isThreat,
            false
          ),
        });
      } else if (entity.type === 'TRAFFIC_SIGNAL') {
        const bg =
          entity.state === 'RED' ? '#ef4444' : entity.state === 'YELLOW' ? '#eab308' : '#22c55e';
        marker = L.marker([entity.lat, entity.lng], {
          icon: createStaticIcon(bg, `${entity.remainingSeconds}s`, 'SIGNAL'),
        });
      } else {
        marker = L.marker([entity.lat, entity.lng], {
          icon: createStaticIcon('#f59e0b', '!', entity.signType.replace(/_/g, ' ')),
        });
      }
      marker.addTo(layer);
    }
  }, [nearbyEntities, egoHeading, headingUp]);

  const handleLocateMe = () => {
    const map = mapRef.current as (L.Map & { setBearing?: (b: number) => void }) | null;
    if (!map) return;
    setAutoFollow(true);
    map.flyTo([egoLat, egoLng], 17, { duration: 0.6 });
    if (typeof map.setBearing === 'function') {
      map.setBearing(headingUp ? -egoHeading : 0);
    }
  };

  return (
    <div className="relative w-full h-full min-h-[420px] rounded-xl overflow-hidden border border-slate-800">
      <div ref={mapContainerRef} className="w-full h-full" />

      {/* Floating Locate Me / Find User Button */}
      <button
        onClick={handleLocateMe}
        title="Locate Me & Re-center"
        className={`absolute bottom-4 right-4 z-[500] p-3 rounded-full shadow-lg border transition ${
          autoFollow
            ? 'bg-sky-500 text-slate-950 border-sky-400 hover:bg-sky-400'
            : 'bg-slate-900/90 text-sky-400 border-slate-700 hover:bg-slate-800'
        }`}
      >
        <Crosshair className="w-5 h-5" />
      </button>
    </div>
  );
}
