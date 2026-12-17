import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  AlertTriangle,
  Car,
  Compass,
  Edit3,
  Navigation,
  Radio,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { V2XMap } from './components/V2XMap';
import { AnyNode, RelativeDirection, VehicleTypeOption, ZoneAlert } from './types';
import { speakTopAlert } from './utils/speechAlert';
import { evaluateNodeZone, ZoneLevel } from './utils/zonePhysics';
import { useAccurateHeading } from './hooks/useAccurateHeading';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
const STORAGE_KEY = 'vanet_v2x_vehicle_profile';

const VEHICLE_TYPES: VehicleTypeOption[] = [
  'Car',
  'Two-Wheeler / Bike',
  'Bus / Truck',
  'Ambulance',
  'Fire Truck',
  'Police',
];

const DIR_BADGE_STYLES: Record<RelativeDirection, string> = {
  FRONT: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  RIGHT: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  LEFT: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  BACK: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export default function App() {
  const socketRef = useRef<Socket | null>(null);

  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [headingUp, setHeadingUp] = useState(true);

  // Vehicle Registration Profile (persisted in localStorage)
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleTypeOption>('Car');
  const [showModal, setShowModal] = useState(false);
  const [formNumber, setFormNumber] = useState('');
  const [formType, setFormType] = useState<VehicleTypeOption>('Car');

  // Live GPS + Compass state
  const [egoLat, setEgoLat] = useState<number | null>(null);
  const [egoLng, setEgoLng] = useState<number | null>(null);
  const [egoSpeedMs, setEgoSpeedMs] = useState(0);
  const [egoSpeedKmh, setEgoSpeedKmh] = useState(0);
  const [gpsHeading, setGpsHeading] = useState<number | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [compassOffset, setCompassOffset] = useState(0);
  const bestAccuracyRef = useRef<number>(Infinity);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [zoneRadius, setZoneRadius] = useState(1000);
  const zoneRadiusRef = useRef(zoneRadius);
  useEffect(() => {
    zoneRadiusRef.current = zoneRadius;
  }, [zoneRadius]);

  const {
    heading: egoHeading,
    cardinal: egoCardinal,
    unwrappedHeading,
    unwrappedHeadingRef,
  } = useAccurateHeading(egoLat, egoLng, gpsHeading, egoSpeedMs, gpsAccuracy, compassOffset);

  // Zone data from server
  const [nearbyEntities, setNearbyEntities] = useState<AnyNode[]>([]);
  const [alerts, setAlerts] = useState<ZoneAlert[]>([]);
  const lastAlertStateRef = useRef<Map<string, { distance: number; level: ZoneLevel }>>(
    new Map()
  );
  const [totalNodes, setTotalNodes] = useState(0);

  const isMovingRef = useRef(false);

  // Load saved vehicle profile on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.vehicleNumber) {
          setVehicleNumber(parsed.vehicleNumber);
          setVehicleType(parsed.vehicleType || 'Car');
          return;
        }
      }
    } catch {
      // ignore parse errors
    }
    setShowModal(true);
  }, []);

  // Connect to Socket.io server
  useEffect(() => {
    const socket = io(SERVER_URL, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on(
      'zone:update',
      (data: { nearbyEntities: AnyNode[]; alerts: ZoneAlert[]; totalNodes: number }) => {
        setNearbyEntities(data.nearbyEntities);
        setAlerts(data.alerts);
        setTotalNodes(data.totalNodes);
      }
    );

    return () => {
      socket.disconnect();
    };
  }, []);

  // Speed-aware voice alert trigger (integrated with 150m rule & zone escalation)
  useEffect(() => {
    if (egoLat === null || egoLng === null) return;

    const lastMap = lastAlertStateRef.current;
    const activeIds = new Set<string>();
    const rank: Record<ZoneLevel, number> = { GREEN: 0, YELLOW: 1, RED: 2 };

    for (const node of nearbyEntities) {
      const dist = node.distance ?? Infinity;
      if (dist > zoneRadius) continue;
      activeIds.add(node.id);

      const { zoneLevel, closingSpeedKmh, tCPA } = evaluateNodeZone(
        node,
        egoLat,
        egoLng,
        egoSpeedKmh,
        egoHeading,
        zoneRadius
      );

      const prev = lastMap.get(node.id);
      const isEmergencyGreen = node.type === 'EMERGENCY' && zoneLevel === 'GREEN';
      const isThreat = zoneLevel === 'RED' || zoneLevel === 'YELLOW' || isEmergencyGreen;

      if (!isThreat) continue;

      const isFirstEntry = !prev;
      const isEscalation = prev !== undefined && rank[zoneLevel] > rank[prev.level];
      const closed150m =
        prev !== undefined &&
        (zoneLevel === 'RED' || zoneLevel === 'YELLOW') &&
        prev.distance - dist >= 150;

      if (isFirstEntry || isEscalation || closed150m) {
        lastMap.set(node.id, { distance: dist, level: zoneLevel });

        if (!muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const vehicleLabel =
            node.type === 'VEHICLE'
              ? `${node.vehicleType || 'Vehicle'} ${node.vehicleNumber}`
              : node.type === 'EMERGENCY'
              ? `${node.vehicleType || node.emergencyType} ${node.vehicleNumber}`
              : node.type === 'TRAFFIC_SIGNAL'
              ? `Traffic Signal`
              : node.signType.replace(/_/g, ' ');
          const dir = (node.relativeDirection || 'FRONT').toLowerCase();
          const etaText = tCPA !== null ? `${tCPA}` : 'a few';

          let text = '';
          if (zoneLevel === 'RED') {
            text = `Critical danger! ${vehicleLabel} closing fast from your ${dir} at ${closingSpeedKmh} kilometers per hour, ${Math.round(
              dist
            )} meters away, impact in ${etaText} seconds.`;
          } else if (zoneLevel === 'YELLOW') {
            text = `Caution: ${vehicleLabel} approaching from your ${dir}, ${Math.round(
              dist
            )} meters away, arriving in ${etaText} seconds.`;
          } else {
            text = `Emergency vehicle ${vehicleLabel} detected in your green zone, ${Math.round(
              dist
            )} meters away.`;
          }

          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.rate = 1.05;
          utterance.pitch = zoneLevel === 'RED' ? 1.15 : 1.0;
          window.speechSynthesis.speak(utterance);
        }
        break;
      }
    }

    // Delete nodes that exited greenRadius
    for (const id of Array.from(lastMap.keys())) {
      if (!activeIds.has(id)) {
        lastMap.delete(id);
      }
    }
  }, [nearbyEntities, egoLat, egoLng, egoSpeedKmh, egoHeading, zoneRadius, muted]);

  // Speak highest-priority alert when alerts update
  useEffect(() => {
    if (alerts.length > 0 && nearbyEntities.length === 0) {
      speakTopAlert(alerts, muted);
    }
  }, [alerts, muted, nearbyEntities.length]);

  // Live GPS: navigator.geolocation.watchPosition
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const acc = pos.coords.accuracy;
        if (bestAccuracyRef.current < 40 && acc > 100) {
          return;
        }
        if (acc < bestAccuracyRef.current) {
          bestAccuracyRef.current = acc;
        }

        setGpsError(null);
        setGpsAccuracy(Math.round(acc));
        setEgoLat(pos.coords.latitude);
        setEgoLng(pos.coords.longitude);

        const speedMs = pos.coords.speed ?? 0;
        setEgoSpeedMs(speedMs);
        setEgoSpeedKmh(Math.round(speedMs * 3.6));
        setGpsHeading(
          pos.coords.heading !== null && !Number.isNaN(pos.coords.heading)
            ? pos.coords.heading
            : null
        );
      },
      (err) => {
        setGpsError(`GPS Error: ${err.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // Emit immediate zone radius update whenever slider changes
  useEffect(() => {
    if (!socketRef.current?.connected) return;
    socketRef.current.emit('update_zone_radius', { zoneRadius });
  }, [zoneRadius]);

  // Emit telemetry to server whenever ego state changes
  useEffect(() => {
    if (!socketRef.current?.connected || !vehicleNumber || egoLat === null || egoLng === null) return;
    socketRef.current.emit('telemetry:update', {
      vehicleNumber,
      vehicleType,
      lat: egoLat,
      lng: egoLng,
      speed: egoSpeedKmh / 3.6,
      heading: egoHeading,
      zoneRadius,
    });
  }, [connected, vehicleNumber, vehicleType, egoLat, egoLng, egoSpeedKmh, egoHeading, zoneRadius]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = formNumber.trim().toUpperCase();
    if (!trimmed) return;

    // Request iOS Safari compass permission on user gesture if supported
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      DevOrient.requestPermission().catch(() => {});
    }

    setVehicleNumber(trimmed);
    setVehicleType(formType);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ vehicleNumber: trimmed, vehicleType: formType }));
    setShowModal(false);
  };

  const openEditModal = () => {
    setFormNumber(vehicleNumber);
    setFormType(vehicleType);
    setShowModal(true);
  };

  const topAlert = alerts[0] ?? null;
  const activeZoneLevel: ZoneLevel | null =
    egoLat !== null && egoLng !== null && nearbyEntities.length > 0
      ? nearbyEntities.reduce<ZoneLevel | null>((highest, node) => {
          const { zoneLevel } = evaluateNodeZone(
            node,
            egoLat,
            egoLng,
            egoSpeedKmh,
            egoHeading,
            zoneRadius
          );
          if (zoneLevel === 'RED' || highest === 'RED') return 'RED';
          if (zoneLevel === 'YELLOW' || highest === 'YELLOW') return 'YELLOW';
          return 'GREEN';
        }, null)
      : null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Vehicle Registration Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[2000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-sky-500/15 text-sky-400">
                <Car className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold">Vehicle Registration</h2>
                <p className="text-xs text-slate-400">
                  Enter your vehicle details to broadcast live V2X telemetry.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Vehicle Number
              </label>
              <input
                type="text"
                required
                placeholder="e.g., KA-19-AB-1234"
                value={formNumber}
                onChange={(e) => setFormNumber(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm uppercase focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Vehicle Type
              </label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as VehicleTypeOption)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-sky-500"
              >
                {VEHICLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {(formType === 'Ambulance' || formType === 'Fire Truck' || formType === 'Police') && (
                <p className="text-[11px] text-rose-400 mt-1.5">
                  Emergency vehicle selected: your node will broadcast high-priority alerts to nearby vehicles.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition"
            >
              Start Live V2X Tracking
            </button>
          </form>
        </div>
      )}

      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sky-500/15 text-sky-400">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight">VANET / V2X Zone Alert System</h1>
            <p className="text-xs text-slate-400">
              {vehicleNumber ? `${vehicleType} • ${vehicleNumber}` : 'Unregistered Node'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${
              connected
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400'}`} />
            {connected ? `Live (${totalNodes} nodes)` : 'Disconnected'}
          </span>

          {/* Heading-Up vs North-Up Toggle */}
          <button
            onClick={() => setHeadingUp((h) => !h)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
              headingUp
                ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                : 'bg-slate-800 text-slate-300 border-slate-700'
            }`}
          >
            <Compass className="w-4 h-4" />
            {headingUp ? 'Heading-Up' : 'North-Up'}
          </button>

          {/* Edit Details */}
          <button
            onClick={openEditModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Details
          </button>

          {/* Mute Toggle */}
          <button
            onClick={() => setMuted((m) => !m)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
              muted
                ? 'bg-slate-800 text-slate-400 border-slate-700'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            }`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {muted ? 'Muted' : 'Voice On'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        {/* Map + Top Alert Banner */}
        <section className="lg:col-span-8 flex flex-col gap-3 min-h-[450px]">
          {gpsError && (
            <div className="px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
              {gpsError} — Ensure location permissions are enabled on HTTPS.
            </div>
          )}

          {topAlert && (
            <div
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${
                topAlert.priority === 1
                  ? 'bg-rose-500/15 border-rose-500/50 text-rose-200'
                  : topAlert.priority === 2
                  ? 'bg-orange-500/15 border-orange-500/50 text-orange-200'
                  : 'bg-amber-500/15 border-amber-500/50 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider opacity-80">
                    Priority {topAlert.priority} Alert
                  </span>
                  <p className="text-sm font-semibold">{topAlert.message}</p>
                </div>
              </div>
              {topAlert.timeToReach !== null && Number.isFinite(topAlert.timeToReach) && (
                <span className="text-sm font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-950/60">
                  {topAlert.timeToReach}s
                </span>
              )}
            </div>
          )}

          <div className="flex-1">
            {egoLat !== null && egoLng !== null ? (
              <V2XMap
                egoLat={egoLat}
                egoLng={egoLng}
                egoHeading={egoHeading}
                unwrappedHeading={unwrappedHeading}
                unwrappedHeadingRef={unwrappedHeadingRef}
                zoneRadius={zoneRadius}
                egoSpeedKmh={egoSpeedKmh}
                gpsAccuracy={gpsAccuracy}
                vehicleNumber={vehicleNumber}
                nearbyEntities={nearbyEntities}
                headingUp={headingUp}
                onToggleHeadingUp={() => setHeadingUp((prev) => !prev)}
                activeZoneLevel={activeZoneLevel}
              />
            ) : (
              <div className="w-full h-full min-h-[420px] rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center text-sm text-slate-400">
                Acquiring live GPS coordinates...
              </div>
            )}
          </div>
        </section>

        {/* Control Panel & Telemetry */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          {/* Ego Telemetry & Zone Radius */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <Car className="w-4 h-4 text-sky-400" />
              Live Vehicle Telemetry
            </h2>

            <div
              className="relative z-30 pointer-events-auto"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Detection Zone Radius</span>
                <span className="font-mono text-sky-400 font-semibold">{zoneRadius} m</span>
              </div>
              <input
                type="range"
                min={0}
                max={2000}
                step={50}
                value={zoneRadius}
                onChange={(e) => setZoneRadius(Number(e.target.value))}
                className="w-full accent-sky-500 cursor-pointer"
              />
            </div>

            <div
              className="relative z-30 pointer-events-auto"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Compass Calibration Offset</span>
                <span className="font-mono text-sky-400 font-semibold">{compassOffset > 0 ? `+${compassOffset}` : compassOffset}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={compassOffset}
                onChange={(e) => setCompassOffset(Number(e.target.value))}
                className="w-full accent-sky-500 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                <div className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Navigation className="w-3 h-3" /> Speed
                </div>
                <div className="text-base font-mono font-bold">{egoSpeedKmh} km/h</div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                <div className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Compass className="w-3 h-3" /> Heading
                </div>
                <div className="text-base font-mono font-bold">{egoHeading}° {egoCardinal}</div>
              </div>
            </div>

            <div className="text-xs font-mono text-slate-400 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between">
              <span>
                {egoLat !== null && egoLng !== null
                  ? `${egoLat.toFixed(5)}, ${egoLng.toFixed(5)}`
                  : 'Waiting for GPS...'}
              </span>
              {gpsAccuracy !== null && (
                <span className="text-sky-400 font-semibold">±{gpsAccuracy}m</span>
              )}
            </div>
          </div>

          {/* Active Nodes in Zone */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex-1 flex flex-col min-h-[240px]">
            <h2 className="text-sm font-bold text-slate-200 flex items-center justify-between mb-2">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Active Nodes in Zone
              </span>
              <span className="text-xs font-mono text-slate-400">{nearbyEntities.length}</span>
            </h2>

            <div className="space-y-2 overflow-y-auto max-h-[340px] pr-1">
              {nearbyEntities.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No live nodes detected within {zoneRadius}m.
                </p>
              ) : (
                nearbyEntities.map((node) => {
                  const evalResult =
                    egoLat !== null && egoLng !== null
                      ? evaluateNodeZone(
                          node,
                          egoLat,
                          egoLng,
                          egoSpeedKmh,
                          egoHeading,
                          zoneRadius
                        )
                      : null;
                  const level = evalResult?.zoneLevel ?? 'GREEN';
                  const zoneBadgeClass =
                    level === 'RED'
                      ? 'bg-red-500/20 text-red-300 border-red-500/40'
                      : level === 'YELLOW'
                      ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';

                  return (
                    <div
                      key={node.id}
                      className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${zoneBadgeClass}`}
                          >
                            {level}
                          </span>
                          <span className="font-semibold text-slate-200">
                            {node.type === 'VEHICLE' &&
                              `${node.vehicleType || 'Car'} • ${node.vehicleNumber}`}
                            {node.type === 'EMERGENCY' &&
                              `${node.vehicleType || node.emergencyType} • ${node.vehicleNumber}`}
                            {node.type === 'TRAFFIC_SIGNAL' &&
                              `Signal: ${node.state} (${node.remainingSeconds}s)`}
                            {node.type === 'TRAFFIC_SIGN' && node.signType.replace(/_/g, ' ')}
                          </span>
                          {node.relativeDirection && (
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                                DIR_BADGE_STYLES[node.relativeDirection]
                              }`}
                            >
                              {node.relativeDirection}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 font-mono">
                          {node.distance}m • {node.bearing}°
                        </div>
                      </div>
                      {node.timeToReach !== null && node.timeToReach !== undefined && (
                        <span className="px-2 py-1 rounded bg-amber-500/15 text-amber-300 font-mono font-bold shrink-0">
                          {node.timeToReach}s
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
