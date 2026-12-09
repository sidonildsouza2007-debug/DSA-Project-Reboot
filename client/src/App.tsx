import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  AlertTriangle,
  Car,
  Compass,
  Navigation,
  Radio,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { V2XMap } from './components/V2XMap';
import { AnyNode, NodeType, ZoneAlert } from './types';
import { speakTopAlert } from './utils/speechAlert';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

// Default coordinates (Bengaluru, India) for Simulation Mode
const DEFAULT_LAT = 12.9716;
const DEFAULT_LNG = 77.5946;

export default function App() {
  const socketRef = useRef<Socket | null>(null);

  const [connected, setConnected] = useState(false);
  const [mode, setMode] = useState<'GPS' | 'SIMULATION'>('SIMULATION');
  const [muted, setMuted] = useState(false);

  // Ego vehicle state
  const [vehicleNumber, setVehicleNumber] = useState('KA-19-AB-1001');
  const [egoLat, setEgoLat] = useState(DEFAULT_LAT);
  const [egoLng, setEgoLng] = useState(DEFAULT_LNG);
  const [egoSpeedKmh, setEgoSpeedKmh] = useState(36); // 10 m/s
  const [egoHeading, setEgoHeading] = useState(0); // North
  const [zoneRadius, setZoneRadius] = useState(1000);
  const [driveMyNode, setDriveMyNode] = useState(false);

  // Simulation spawn controls
  const [spawnType, setSpawnType] = useState<NodeType>('VEHICLE');
  const [spawnSpeedKmh, setSpawnSpeedKmh] = useState(40);
  const [spawnHeading, setSpawnHeading] = useState(180);

  // Zone data from server
  const [nearbyEntities, setNearbyEntities] = useState<AnyNode[]>([]);
  const [alerts, setAlerts] = useState<ZoneAlert[]>([]);
  const [totalNodes, setTotalNodes] = useState(0);

  // Connect to Socket.io server
  useEffect(() => {
    const socket = io(SERVER_URL, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('zone:update', (data: { nearbyEntities: AnyNode[]; alerts: ZoneAlert[]; totalNodes: number }) => {
      setNearbyEntities(data.nearbyEntities);
      setAlerts(data.alerts);
      setTotalNodes(data.totalNodes);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Speak highest-priority alert when alerts update
  useEffect(() => {
    if (alerts.length > 0) {
      speakTopAlert(alerts, muted);
    }
  }, [alerts, muted]);

  // Live GPS Mode: watchPosition
  useEffect(() => {
    if (mode !== 'GPS' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setEgoLat(pos.coords.latitude);
        setEgoLng(pos.coords.longitude);
        if (pos.coords.speed !== null && !Number.isNaN(pos.coords.speed)) {
          setEgoSpeedKmh(Math.round(pos.coords.speed * 3.6));
        }
        if (pos.coords.heading !== null && !Number.isNaN(pos.coords.heading)) {
          setEgoHeading(Math.round(pos.coords.heading));
        }
      },
      (err) => console.warn('Geolocation error:', err.message),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 5000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [mode]);

  // Simulation Mode: "Drive My Node" auto-move every 1s
  useEffect(() => {
    if (mode !== 'SIMULATION' || !driveMyNode || egoSpeedKmh <= 0) return;

    const timer = setInterval(() => {
      const speedMs = egoSpeedKmh / 3.6;
      const rad = (egoHeading * Math.PI) / 180;
      const dNorth = speedMs * Math.cos(rad);
      const dEast = speedMs * Math.sin(rad);
      setEgoLat((lat) => lat + dNorth / 111320);
      setEgoLng((lng) => lng + dEast / (111320 * Math.cos((egoLat * Math.PI) / 180)));
    }, 1000);

    return () => clearInterval(timer);
  }, [mode, driveMyNode, egoSpeedKmh, egoHeading, egoLat]);

  // Emit telemetry to server whenever ego state changes
  useEffect(() => {
    if (!socketRef.current?.connected) return;
    socketRef.current.emit('telemetry:update', {
      vehicleNumber,
      lat: egoLat,
      lng: egoLng,
      speed: egoSpeedKmh / 3.6,
      heading: egoHeading,
      zoneRadius,
    });
  }, [connected, vehicleNumber, egoLat, egoLng, egoSpeedKmh, egoHeading, zoneRadius]);

  const handleMapClick = (lat: number, lng: number) => {
    if (mode !== 'SIMULATION' || !socketRef.current) return;

    if (spawnType === 'VEHICLE') {
      socketRef.current.emit('sim:spawn', {
        type: 'VEHICLE',
        vehicleNumber: `SIM-${Math.floor(100 + Math.random() * 900)}`,
        lat,
        lng,
        speed: spawnSpeedKmh / 3.6,
        heading: spawnHeading,
      });
    } else if (spawnType === 'EMERGENCY') {
      const types = ['AMBULANCE', 'FIRE', 'POLICE'] as const;
      socketRef.current.emit('sim:spawn', {
        type: 'EMERGENCY',
        vehicleNumber: `EMG-${Math.floor(10 + Math.random() * 90)}`,
        emergencyType: types[Math.floor(Math.random() * types.length)],
        lat,
        lng,
        speed: spawnSpeedKmh / 3.6,
        heading: spawnHeading,
        sirenActive: true,
      });
    } else if (spawnType === 'TRAFFIC_SIGNAL') {
      socketRef.current.emit('sim:spawn', {
        type: 'TRAFFIC_SIGNAL',
        lat,
        lng,
        state: 'RED',
        remainingSeconds: 15,
      });
    } else if (spawnType === 'TRAFFIC_SIGN') {
      const signs = ['SPEED_LIMIT_40', 'SCHOOL_ZONE', 'STOP', 'SHARP_TURN'] as const;
      socketRef.current.emit('sim:spawn', {
        type: 'TRAFFIC_SIGN',
        lat,
        lng,
        signType: signs[Math.floor(Math.random() * signs.length)],
      });
    }
  };

  const topAlert = alerts[0] ?? null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sky-500/15 text-sky-400">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight">VANET / V2X Zone Alert System</h1>
            <p className="text-xs text-slate-400">
              Quadtree Spatial Index • CPA Vector Math • Min-Heap Priority Queue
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
            {connected ? `Connected (${totalNodes} nodes)` : 'Disconnected'}
          </span>

          {/* Mode Switcher */}
          <div className="flex rounded-lg bg-slate-800 p-0.5 border border-slate-700">
            <button
              onClick={() => setMode('SIMULATION')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                mode === 'SIMULATION' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Simulation
            </button>
            <button
              onClick={() => setMode('GPS')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                mode === 'GPS' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Live GPS
            </button>
          </div>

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
            <V2XMap
              egoLat={egoLat}
              egoLng={egoLng}
              egoHeading={egoHeading}
              zoneRadius={zoneRadius}
              nearbyEntities={nearbyEntities}
              mode={mode}
              onMapClick={handleMapClick}
            />
          </div>
        </section>

        {/* Control Panel & Telemetry */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          {/* Ego Telemetry & Zone Radius */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <Car className="w-4 h-4 text-sky-400" />
              Ego Vehicle Telemetry
            </h2>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Vehicle Number</label>
              <input
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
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
                className="w-full accent-sky-500"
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
                <div className="text-base font-mono font-bold">{egoHeading}°</div>
              </div>
            </div>

            <div className="text-xs font-mono text-slate-400 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
              {egoLat.toFixed(5)}, {egoLng.toFixed(5)}
            </div>
          </div>

          {/* Simulation Controls */}
          {mode === 'SIMULATION' && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-200">Simulation Controls</h2>
                <button
                  onClick={() => socketRef.current?.emit('sim:clear')}
                  className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear Virtual
                </button>
              </div>

              <div className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-xs font-medium">Drive My Node (Auto-Move)</span>
                <button
                  onClick={() => setDriveMyNode((d) => !d)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold ${
                    driveMyNode ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {driveMyNode ? 'Moving' : 'Stopped'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400">My Speed ({egoSpeedKmh} km/h)</label>
                  <input
                    type="range"
                    min={0}
                    max={120}
                    value={egoSpeedKmh}
                    onChange={(e) => setEgoSpeedKmh(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">My Heading ({egoHeading}°)</label>
                  <input
                    type="range"
                    min={0}
                    max={359}
                    value={egoHeading}
                    onChange={(e) => setEgoHeading(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-2">
                <label className="block text-xs text-slate-400">Click Map to Spawn:</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['VEHICLE', 'EMERGENCY', 'TRAFFIC_SIGNAL', 'TRAFFIC_SIGN'] as NodeType[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => setSpawnType(t)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        spawnType === t
                          ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t.replace('_', ' ')}
                    </button>
                  ))}
                </div>

                {(spawnType === 'VEHICLE' || spawnType === 'EMERGENCY') && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-400">Spawn Speed ({spawnSpeedKmh} km/h)</label>
                      <input
                        type="range"
                        min={0}
                        max={120}
                        value={spawnSpeedKmh}
                        onChange={(e) => setSpawnSpeedKmh(Number(e.target.value))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400">Spawn Heading ({spawnHeading}°)</label>
                      <input
                        type="range"
                        min={0}
                        max={359}
                        value={spawnHeading}
                        onChange={(e) => setSpawnHeading(Number(e.target.value))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Active Nodes in Zone */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex-1 flex flex-col min-h-[200px]">
            <h2 className="text-sm font-bold text-slate-200 flex items-center justify-between mb-2">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Active Nodes in Zone
              </span>
              <span className="text-xs font-mono text-slate-400">{nearbyEntities.length}</span>
            </h2>

            <div className="space-y-2 overflow-y-auto max-h-[260px] pr-1">
              {nearbyEntities.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No nodes detected within {zoneRadius}m.
                </p>
              ) : (
                nearbyEntities.map((node) => (
                  <div
                    key={node.id}
                    className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-200">
                        {node.type === 'VEHICLE' && node.vehicleNumber}
                        {node.type === 'EMERGENCY' && `${node.emergencyType} (${node.vehicleNumber})`}
                        {node.type === 'TRAFFIC_SIGNAL' && `Signal: ${node.state} (${node.remainingSeconds}s)`}
                        {node.type === 'TRAFFIC_SIGN' && node.signType.replace(/_/g, ' ')}
                      </div>
                      <div className="text-slate-400 font-mono">
                        {node.distance}m • {node.bearing}°
                      </div>
                    </div>
                    {node.timeToReach !== null && node.timeToReach !== undefined && (
                      <span className="px-2 py-1 rounded bg-amber-500/15 text-amber-300 font-mono font-bold">
                        {node.timeToReach}s
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
