import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { AnyNode } from '../types';

interface V2XMapProps {
  egoLat: number;
  egoLng: number;
  egoHeading: number;
  zoneRadius: number;
  nearbyEntities: AnyNode[];
  mode: 'GPS' | 'SIMULATION';
  onMapClick?: (lat: number, lng: number) => void;
}

function createArrowIcon(color: string, heading: number, pulse = false, label = '') {
  const pulseRing = pulse
    ? `<span style="position:absolute;inset:-6px;border-radius:9999px;border:2px solid ${color};animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;opacity:0.75;"></span>`
    : '';
  return L.divIcon({
    className: 'custom-v2x-icon',
    html: `
      <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        ${pulseRing}
        <div style="transform:rotate(${heading}deg);width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="${color}" stroke="#0f172a" stroke-width="2">
            <polygon points="12,2 20,20 12,16 4,20" />
          </svg>
        </div>
        ${label ? `<span style="position:absolute;top:26px;white-space:nowrap;font-size:10px;font-weight:700;background:#0f172acc;color:#f8fafc;padding:1px 4px;border-radius:4px;">${label}</span>` : ''}
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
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
  zoneRadius,
  nearbyEntities,
  mode,
  onMapClick,
}: V2XMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const egoMarkerRef = useRef<L.Marker | null>(null);
  const zoneCircleRef = useRef<L.Circle | null>(null);
  const entityLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [egoLat, egoLng],
      zoom: 15,
      zoomControl: true,
    });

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
      icon: createArrowIcon('#38bdf8', egoHeading, false, 'YOU'),
      zIndexOffset: 1000,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(e.latlng.lat, e.latlng.lng);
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

  // Update ego position, heading, and zone circle
  useEffect(() => {
    if (!mapRef.current || !egoMarkerRef.current || !zoneCircleRef.current) return;
    egoMarkerRef.current.setLatLng([egoLat, egoLng]);
    egoMarkerRef.current.setIcon(createArrowIcon('#38bdf8', egoHeading, false, 'YOU'));
    zoneCircleRef.current.setLatLng([egoLat, egoLng]);
    zoneCircleRef.current.setRadius(zoneRadius);
  }, [egoLat, egoLng, egoHeading, zoneRadius]);

  // Update nearby entities
  useEffect(() => {
    if (!entityLayerRef.current) return;
    const layer = entityLayerRef.current;
    layer.clearLayers();

    for (const entity of nearbyEntities) {
      let marker: L.Marker;
      if (entity.type === 'EMERGENCY') {
        marker = L.marker([entity.lat, entity.lng], {
          icon: createArrowIcon('#ef4444', entity.heading, true, entity.emergencyType),
        });
      } else if (entity.type === 'VEHICLE') {
        const isThreat = entity.alertPriority === 2;
        marker = L.marker([entity.lat, entity.lng], {
          icon: createArrowIcon(isThreat ? '#f97316' : '#22c55e', entity.heading, false, entity.vehicleNumber),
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
  }, [nearbyEntities]);

  return (
    <div className="relative w-full h-full min-h-[380px] rounded-xl overflow-hidden border border-slate-800">
      <div ref={mapContainerRef} className="w-full h-full" />
      {mode === 'SIMULATION' && (
        <div className="absolute bottom-3 left-3 z-[500] bg-slate-900/90 border border-sky-500/40 text-sky-300 text-xs px-3 py-1.5 rounded-lg pointer-events-none">
          Simulation Mode: Click anywhere on the map to spawn selected entity
        </div>
      )}
    </div>
  );
}
