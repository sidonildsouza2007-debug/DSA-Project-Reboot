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
} from 'lucide-react';
import { V2XMap } from './components/V2XMap';
import { AppNavbar, AppTab, NodeMode } from './components/AppNavbar';
import { AnyNode, RelativeDirection, VehicleTypeOption, ZoneAlert } from './types';
import { speakTopAlert } from './utils/speechAlert';
import { computeZoneRadii, evaluateNodeZone, ZoneLevel } from './utils/zonePhysics';
import {
  ApproachLaneQueue,
  SignalPhase,
  SignalPhaseRing,
} from './dsa/signalApproachEngine';
import { hardReloadApp } from './utils/hardReload';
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

  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('map');
  const [nodeRole, setNodeRole] = useState<'VEHICLE' | 'SIGNAL' | 'SIGN'>('VEHICLE');
  const [redSec, setRedSec] = useState(15);
  const [greenSec, setGreenSec] = useState(15);
  const [yellowSec, setYellowSec] = useState(4);
  const phaseRingRef = useRef(new SignalPhaseRing(15, 15, 4));
  const [signalPhase, setSignalPhase] = useState<SignalPhase>('RED');
  const [signalRemaining, setSignalRemaining] = useState(15);
  const [facingAngle, setFacingAngle] = useState(0);
  const [coneWidth, setConeWidth] = useState(60);
  const [triggerRadius, setTriggerRadius] = useState(250);
  const [signType, setSignType] = useState('STOP');
  const [linkedSignalId, setLinkedSignalId] = useState('');
  const [staticAnchor, setStaticAnchor] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    phaseRingRef.current.updateDurations(redSec, greenSec, yellowSec);
  }, [redSec, greenSec, yellowSec]);

  useEffect(() => {
    if (nodeRole !== 'SIGNAL') return;
    const timer = setInterval(() => {
      const next = phaseRingRef.current.tick(1);
      setSignalPhase(next.phase);
      setSignalRemaining(next.remainingSeconds);
    }, 1000);
    return () => clearInterval(timer);
  }, [nodeRole]);

  const currentNodeMode: NodeMode =
    nodeRole === 'SIGNAL'
      ? 'SIGNAL'
      : nodeRole === 'SIGN'
      ? 'SIGN'
      : vehicleType === 'Ambulance' ||
        vehicleType === 'Fire Truck' ||
        vehicleType === 'Police'
      ? 'EMERGENCY'
      : 'VEHICLE';

  const approachQueue =
    egoLat !== null && egoLng !== null && (nodeRole === 'SIGNAL' || nodeRole === 'SIGN')
      ? ApproachLaneQueue.buildFromNodes(
          egoLat,
          egoLng,
          facingAngle,
          triggerRadius,
          nearbyEntities
        ).toArray()
      : [];

  const zoneRadii = computeZoneRadii(egoSpeedKmh / 3.6, zoneRadius);

  // Emit telemetry to server whenever ego state changes
  useEffect(() => {
    if (!socketRef.current?.connected || !vehicleNumber || egoLat === null || egoLng === null) return;
    const pinnedLat = nodeRole === 'SIGNAL' && staticAnchor ? staticAnchor.lat : egoLat;
    const pinnedLng = nodeRole === 'SIGNAL' && staticAnchor ? staticAnchor.lng : egoLng;
    socketRef.current.emit('telemetry:update', {
      vehicleNumber,
      vehicleType,
      nodeCategory: nodeRole === 'SIGNAL' ? 'SIGNAL' : nodeRole === 'SIGN' ? 'SIGN' : undefined,
      lat: pinnedLat,
      lng: pinnedLng,
      speed: nodeRole === 'VEHICLE' ? egoSpeedKmh / 3.6 : 0,
      heading: egoHeading,
      zoneRadius,
      signCode: nodeRole === 'SIGN' ? signType : undefined,
      signalPhase: nodeRole === 'SIGNAL' ? signalPhase : undefined,
      linkedSignalId: nodeRole === 'SIGNAL' && linkedSignalId ? linkedSignalId : undefined,
      facingAngle: nodeRole !== 'VEHICLE' ? facingAngle : undefined,
      staticAnchor: nodeRole === 'SIGNAL' && Boolean(staticAnchor),
    });
  }, [
    connected,
    vehicleNumber,
    vehicleType,
    egoLat,
    egoLng,
    egoSpeedKmh,
    egoHeading,
    zoneRadius,
    nodeRole,
    staticAnchor,
    signType,
    signalPhase,
    linkedSignalId,
    facingAngle,
  ]);
  const stopDrawerPropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100">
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
                <h2 className="text-lg font-bold">Vehicle Detection and Accident Prevention</h2>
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
      <header className="shrink-0 z-30 border-b border-slate-800 bg-slate-900/80 backdrop-blur px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sky-500/15 text-sky-400">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight">Vehicle Detection and Accident Prevention</h1>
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
            {muted ? <Volume2 className="w-4 h-4 opacity-50" /> : <Volume2 className="w-4 h-4" />}
            {muted ? 'Muted' : 'Voice On'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      {/* Map Wrapper */}
      <main className="relative h-[65dvh] min-h-[360px] w-full shrink-0 overflow-hidden">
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
          <div className="absolute inset-0 w-full h-full bg-slate-900 flex items-center justify-center text-sm text-slate-400">
            Acquiring live GPS coordinates...
          </div>
        )}

        {(gpsError || topAlert) && (
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-lg space-y-2">
            {gpsError && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs backdrop-blur-md">
                {gpsError} — Ensure location permissions are enabled on HTTPS.
              </div>
            )}
            {topAlert && (
              <div
                className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between gap-3 shadow-lg backdrop-blur-md ${
                  topAlert.priority === 1
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-100'
                    : topAlert.priority === 2
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-100'
                    : 'bg-sky-500/20 border-sky-500/50 text-sky-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                      Priority {topAlert.priority} Alert
                    </div>
                    <p className="text-xs font-semibold">{topAlert.message}</p>
                  </div>
                </div>
                {topAlert.timeToReach !== null && Number.isFinite(topAlert.timeToReach) && (
                  <span className="px-2 py-0.5 rounded-lg bg-slate-950/60 text-[11px] font-mono font-bold shrink-0">
                    {topAlert.timeToReach}s
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Dedicated Details / Controls Drawer */}
      <section
        onWheel={stopDrawerPropagation}
        onTouchMove={stopDrawerPropagation}
        onPointerDown={stopDrawerPropagation}
        className="shrink-0 bg-slate-900/55 backdrop-blur-xl border-t border-white/15 flex flex-col shadow-2xl"
      >
        <div className="px-4 py-2 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-slate-200">Zone &amp; Telemetry</span>
            <span className="font-mono text-[11px] text-slate-400">
              <span className="text-red-400">R:{Math.round(zoneRadii.redRadius)}m</span>
              {' • '}
              <span className="text-yellow-400">Y:{Math.round(zoneRadii.yellowRadius)}m</span>
              {' • '}
              <span className="text-emerald-400">G:{Math.round(zoneRadii.greenRadius)}m</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDrawerCollapsed((c) => !c)}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 border border-slate-700 transition"
          >
            {drawerCollapsed ? 'Expand' : 'Collapse'}
          </button>
        </div>

        {!drawerCollapsed && (
          <div className="p-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
          {activeTab === 'signal' && (
            <div className="lg:col-span-12 bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-200">
                  Signal / Sign RSU Node Configuration
                </h2>
                <div className="flex gap-1.5">
                  {(['VEHICLE', 'SIGNAL', 'SIGN'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setNodeRole(r)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                        nodeRole === r
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700'
                      }`}
                    >
                      {r === 'VEHICLE' ? 'Vehicle / Emergency' : r === 'SIGNAL' ? 'Traffic Signal' : 'Traffic Sign'}
                    </button>
                  ))}
                </div>
              </div>

              {nodeRole === 'SIGNAL' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex items-center gap-4 bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <div className="flex flex-col gap-1.5 bg-slate-950 p-2 rounded-xl border border-slate-800">
                      <span className={`w-5 h-5 rounded-full ${signalPhase === 'RED' ? 'bg-red-500 shadow-[0_0_12px_#ef4444]' : 'bg-slate-800'}`} />
                      <span className={`w-5 h-5 rounded-full ${signalPhase === 'YELLOW' ? 'bg-yellow-400 shadow-[0_0_12px_#facc15]' : 'bg-slate-800'}`} />
                      <span className={`w-5 h-5 rounded-full ${signalPhase === 'GREEN' ? 'bg-emerald-500 shadow-[0_0_12px_#22c55e]' : 'bg-slate-800'}`} />
                    </div>
                    <div className="space-y-1.5 flex-1">
                      <div className="text-sm font-bold font-mono text-slate-100">
                        {signalPhase} • {signalRemaining}s
                      </div>
                      <div className="flex gap-1.5">
                        {(['RED', 'YELLOW', 'GREEN'] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              phaseRingRef.current.setPhase(p);
                              setSignalPhase(p);
                              setSignalRemaining(phaseRingRef.current.getRemainingSeconds());
                            }}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 border border-slate-700"
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <label className="text-slate-400">
                          R(s)
                          <input type="number" min={3} max={120} value={redSec} onChange={(e) => setRedSec(Number(e.target.value))} className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200" />
                        </label>
                        <label className="text-slate-400">
                          G(s)
                          <input type="number" min={3} max={120} value={greenSec} onChange={(e) => setGreenSec(Number(e.target.value))} className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200" />
                        </label>
                        <label className="text-slate-400">
                          Y(s)
                          <input type="number" min={2} max={30} value={yellowSec} onChange={(e) => setYellowSec(Number(e.target.value))} className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200" />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {nodeRole === 'SIGNAL' && (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-slate-400">Static Anchor: </span>
                    <span className="font-mono text-sky-300">
                      {staticAnchor
                        ? `${staticAnchor.lat.toFixed(5)}, ${staticAnchor.lng.toFixed(5)}`
                        : 'Not locked'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (egoLat !== null && egoLng !== null) {
                          setStaticAnchor({ lat: egoLat, lng: egoLng });
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 font-semibold"
                    >
                      {staticAnchor ? 'Re-Lock Anchor' : 'Lock Static Anchor'}
                    </button>
                    <input
                      type="text"
                      value={linkedSignalId}
                      onChange={(e) => setLinkedSignalId(e.target.value)}
                      placeholder="Linked Signal/Sign ID"
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200 w-40"
                    />
                  </div>
                </div>
              )}

              {nodeRole === 'SIGN' && (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <label className="block text-xs text-slate-400 mb-1">Sign Type (12 Standard Signs)</label>
                  <select
                    value={signType}
                    onChange={(e) => setSignType(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200"
                  >
                    {[
                      'STOP',
                      'GIVE_WAY',
                      'SPEED_LIMIT_40',
                      'SPEED_LIMIT_60',
                      'SCHOOL_ZONE',
                      'PEDESTRIAN_CROSSING',
                      'SHARP_TURN_LEFT',
                      'SHARP_TURN_RIGHT',
                      'NO_OVERTAKING',
                      'RAILWAY_CROSSING',
                      'MERGE_AHEAD',
                      'SLIPPERY_ROAD',
                    ].map((s) => (
                      <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
              )}

              {(nodeRole === 'SIGNAL' || nodeRole === 'SIGN') && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-400">Facing Angle: {facingAngle}°</span>
                      <button
                        type="button"
                        onClick={() => setFacingAngle(Math.round(egoHeading))}
                        className="text-sky-400 hover:underline font-semibold"
                      >
                        Use Current Compass
                      </button>
                    </div>
                    <input type="range" min={0} max={359} value={facingAngle} onChange={(e) => setFacingAngle(Number(e.target.value))} className="w-full accent-sky-500" />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-400">Cone Width: ±{coneWidth}°</span>
                    </div>
                    <input type="range" min={15} max={120} value={coneWidth} onChange={(e) => setConeWidth(Number(e.target.value))} className="w-full accent-sky-500" />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-400">Trigger Radius: {triggerRadius}m</span>
                    </div>
                    <input type="range" min={50} max={600} step={10} value={triggerRadius} onChange={(e) => setTriggerRadius(Number(e.target.value))} className="w-full accent-sky-500" />
                  </div>
                </div>
              )}

              {(nodeRole === 'SIGNAL' || nodeRole === 'SIGN') && (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <div className="text-xs font-bold text-slate-200 mb-2">
                    ApproachLaneQueue ({approachQueue.length} approaching)
                  </div>
                  {approachQueue.length === 0 ? (
                    <p className="text-xs text-slate-500">No vehicles in approach corridor.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {approachQueue.map((v) => (
                        <div key={v.id} className="flex items-center justify-between bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-800">
                          <span className="text-slate-200 font-semibold">{v.vehicleType} • {v.vehicleNumber}</span>
                          <span className="font-mono text-slate-400">{v.speedKmh} km/h • {v.distanceMeters}m • {v.etaSeconds ?? '--'}s</span>
                          {v.violationRisk && (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[10px] font-bold">
                              VIOLATION RISK
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="lg:col-span-12 bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
              <h2 className="text-sm font-bold text-slate-200">Settings &amp; Calibration</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={openEditModal} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold">
                  <Edit3 className="w-3.5 h-3.5" /> Edit Vehicle Number / Type
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel();
                      window.speechSynthesis.speak(new SpeechSynthesisUtterance('Vehicle Detection and Accident Prevention voice test.'));
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 font-semibold"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Test Voice
                </button>
                <button type="button" onClick={() => hardReloadApp(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 font-semibold">
                  Reset Data &amp; Reload
                </button>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">Compass Calibration Offset</span>
                  <span className="font-mono text-sky-400">{compassOffset}°</span>
                </div>
                <input type="range" min={-180} max={180} value={compassOffset} onChange={(e) => setCompassOffset(Number(e.target.value))} className="w-full accent-sky-500" />
              </div>
            </div>
          )}

          {/* Diagnostic Status Pill in Zones & Alerts */}
          <div className="lg:col-span-12 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <span>
              Layer: {egoLat !== null && egoLng !== null ? 'READY' : 'WAITING'} • Features: 4 • R:{Math.round(zoneRadii.redRadius)}m / Y:{Math.round(zoneRadii.yellowRadius)}m / G:{Math.round(zoneRadii.greenRadius)}m
            </span>
            <span className="text-slate-400">
              GPS: {egoLat !== null && egoLng !== null ? `${egoLat.toFixed(5)}, ${egoLng.toFixed(5)}` : 'Acquiring...'}
            </span>
          </div>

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
        </div>
        )}
      </section>
    </div>
  );
}
