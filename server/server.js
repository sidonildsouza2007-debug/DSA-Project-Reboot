import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { evaluateZone } from './alertEngine.js';

const PORT = process.env.PORT || 3001;

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

// Active live GPS nodes stored by socket.id
const nodes = new Map();

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', activeNodes: nodes.size, timestamp: Date.now() });
});

// Clean up stale nodes and broadcast zone updates every 1 second
setInterval(() => {
  const now = Date.now();
  for (const [id, node] of nodes.entries()) {
    if (now - (node.timestamp || 0) > 30000) {
      nodes.delete(id);
    }
  }

  const allEntities = Array.from(nodes.values());
  for (const [, socket] of io.sockets.sockets) {
    const ego = nodes.get(socket.id);
    if (!ego) continue;
    const zoneRadius = ego.zoneRadius ?? 1000;
    const { nearbyEntities, alerts } = evaluateZone(ego, allEntities, zoneRadius);
    socket.emit('zone:update', { nearbyEntities, alerts, totalNodes: allEntities.length });
  }
}, 1000);

const EMERGENCY_TYPES = new Set(['Ambulance', 'Fire Truck', 'Police']);

io.on('connection', (socket) => {
  console.log(`Node connected: ${socket.id}`);

  socket.on('telemetry:update', (payload) => {
    const vehicleType = payload.vehicleType || 'Car';
    const isEmergency = EMERGENCY_TYPES.has(vehicleType);

    const ego = {
      id: socket.id,
      type: isEmergency ? 'EMERGENCY' : 'VEHICLE',
      nodeCategory: isEmergency ? 'EMERGENCY' : 'VEHICLE',
      vehicleType,
      emergencyType: isEmergency
        ? vehicleType === 'Ambulance'
          ? 'AMBULANCE'
          : vehicleType === 'Fire Truck'
          ? 'FIRE'
          : 'POLICE'
        : undefined,
      sirenActive: isEmergency,
      vehicleNumber: payload.vehicleNumber || `NODE-${socket.id.slice(0, 4).toUpperCase()}`,
      lat: payload.lat,
      lng: payload.lng,
      speed: payload.speed ?? 0,
      heading: payload.heading ?? 0,
      zoneRadius: payload.zoneRadius ?? 1000,
      timestamp: Date.now(),
    };
    nodes.set(socket.id, ego);

    const allEntities = Array.from(nodes.values());
    const { nearbyEntities, alerts } = evaluateZone(ego, allEntities, ego.zoneRadius);
    socket.emit('zone:update', { nearbyEntities, alerts, totalNodes: allEntities.length });
  });

  socket.on('update_zone_radius', (payload) => {
    const ego = nodes.get(socket.id);
    if (!ego) return;
    ego.zoneRadius = payload?.zoneRadius ?? 1000;
    const allEntities = Array.from(nodes.values());
    const { nearbyEntities, alerts } = evaluateZone(ego, allEntities, ego.zoneRadius);
    socket.emit('zone:update', { nearbyEntities, alerts, totalNodes: allEntities.length });
  });

  socket.on('disconnect', () => {
    nodes.delete(socket.id);
    console.log(`Node disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`Vehicle Detection and Accident Prevention Server listening on port ${PORT}`);
});
