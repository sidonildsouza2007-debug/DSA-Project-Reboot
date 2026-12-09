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

// Active nodes stored by id: real connected vehicles + simulated virtual entities
const nodes = new Map();

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', activeNodes: nodes.size, timestamp: Date.now() });
});

// Tick simulated moving vehicles & traffic signal countdowns every 1 second
setInterval(() => {
  const now = Date.now();
  const dt = 1; // 1 second

  for (const [id, node] of nodes.entries()) {
    // Remove stale real-client nodes after 30s of silence
    if (!node.isVirtual && now - (node.timestamp || 0) > 30000) {
      nodes.delete(id);
      continue;
    }

    if (node.isVirtual && (node.type === 'VEHICLE' || node.type === 'EMERGENCY') && node.speed > 0) {
      const rad = ((node.heading || 0) * Math.PI) / 180;
      const dNorth = node.speed * Math.cos(rad) * dt;
      const dEast = node.speed * Math.sin(rad) * dt;
      node.lat += dNorth / 111320;
      node.lng += dEast / (111320 * Math.cos((node.lat * Math.PI) / 180));
      node.timestamp = now;
    }

    if (node.type === 'TRAFFIC_SIGNAL') {
      node.remainingSeconds = (node.remainingSeconds ?? 15) - 1;
      if (node.remainingSeconds <= 0) {
        if (node.state === 'GREEN') {
          node.state = 'YELLOW';
          node.remainingSeconds = 4;
        } else if (node.state === 'YELLOW') {
          node.state = 'RED';
          node.remainingSeconds = 15;
        } else {
          node.state = 'GREEN';
          node.remainingSeconds = 15;
        }
      }
    }
  }

  // Broadcast updated zone state to each connected socket
  const allEntities = Array.from(nodes.values());
  for (const [, socket] of io.sockets.sockets) {
    const ego = nodes.get(socket.id);
    if (!ego) continue;
    const zoneRadius = ego.zoneRadius ?? 1000;
    const { nearbyEntities, alerts } = evaluateZone(ego, allEntities, zoneRadius);
    socket.emit('zone:update', { nearbyEntities, alerts, totalNodes: allEntities.length });
  }
}, 1000);

io.on('connection', (socket) => {
  console.log(`Node connected: ${socket.id}`);

  socket.on('telemetry:update', (payload) => {
    const existing = nodes.get(socket.id) || {};
    const ego = {
      ...existing,
      id: socket.id,
      type: 'VEHICLE',
      vehicleNumber: payload.vehicleNumber || `NODE-${socket.id.slice(0, 4).toUpperCase()}`,
      lat: payload.lat,
      lng: payload.lng,
      speed: payload.speed ?? 0,
      heading: payload.heading ?? 0,
      zoneRadius: payload.zoneRadius ?? 1000,
      timestamp: Date.now(),
      isVirtual: false,
    };
    nodes.set(socket.id, ego);

    const allEntities = Array.from(nodes.values());
    const { nearbyEntities, alerts } = evaluateZone(ego, allEntities, ego.zoneRadius);
    socket.emit('zone:update', { nearbyEntities, alerts, totalNodes: allEntities.length });
  });

  // Simulation Mode: spawn or update virtual nodes
  socket.on('sim:spawn', (entity) => {
    const id = entity.id || `sim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    nodes.set(id, {
      ...entity,
      id,
      isVirtual: true,
      timestamp: Date.now(),
    });
  });

  socket.on('sim:remove', (id) => {
    nodes.delete(id);
  });

  socket.on('sim:clear', () => {
    for (const [id, node] of nodes.entries()) {
      if (node.isVirtual) nodes.delete(id);
    }
  });

  socket.on('disconnect', () => {
    nodes.delete(socket.id);
    console.log(`Node disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`VANET/V2X Server listening on port ${PORT}`);
});
