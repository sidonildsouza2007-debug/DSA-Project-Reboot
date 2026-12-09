# VANET / V2X Real-Time Node & Zone Alert System

A full-stack Vehicular Ad-Hoc Network (VANET) / V2X Real-Time Node & Zone Alert System built for a Data Structures and Algorithms (DSA) project.

## Project Structure

```
.
├── server/
│   ├── dsa/
│   │   ├── Quadtree.js        # O(log N + K) 2D Spatial Index
│   │   ├── VectorMath.js      # Haversine, velocity vectors, CPA & forward-cone checks
│   │   └── MinHeap.js         # Custom binary Min-Heap alert priority queue
│   ├── tests/
│   │   └── dsa.test.js        # Unit tests for Quadtree, VectorMath, and MinHeap
│   ├── alertEngine.js         # Zone evaluation & alert ranking pipeline
│   ├── server.js              # Express + Socket.io real-time telemetry server
│   └── package.json
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   └── V2XMap.tsx     # Interactive Leaflet map with OpenStreetMap tiles
│   │   ├── utils/
│   │   │   └── speechAlert.ts # Web Speech API engine with 15s per-entity cooldown
│   │   ├── App.tsx            # Dark-mode telemetry dashboard & Dual Operating Modes
│   │   ├── types.ts           # TypeScript node & alert interfaces
│   │   ├── index.css          # Tailwind CSS + Leaflet styles
│   │   └── main.tsx
│   ├── .env.example
│   ├── index.html
│   ├── vite.config.ts
│   └── package.json
└── README.md
```

## Local Run Instructions

### 1. Start the Backend Server
```bash
cd server
npm install
npm test        # Run DSA unit tests
npm start       # Starts server on http://localhost:3001
```

### 2. Start the Frontend Client
```bash
cd client
npm install
npm run dev     # Starts Vite dev server on http://localhost:5173
```
Open `http://localhost:5173` in your browser. Use **Simulation Mode** to click on the map and spawn vehicles, emergency vehicles, traffic signals, and traffic signs, or switch to **Live GPS Mode** on a mobile device.

## Cloud Deployment Instructions

### Backend (Render / Railway)
1. Create a new **Web Service** pointing to the `server/` directory.
2. **Build Command:** `npm install`
3. **Start Command:** `npm start`
4. **Environment Variables:** `PORT` (automatically provided by Render/Railway).
5. Copy your deployed backend URL (e.g., `https://vanet-v2x-server.onrender.com`).

### Frontend (Vercel / Netlify)
1. Create a new project pointing to the `client/` directory.
2. **Build Command:** `npm run build`
3. **Output Directory:** `dist`
4. **Environment Variables:**
   - `VITE_SERVER_URL`: Your deployed backend URL (e.g., `https://vanet-v2x-server.onrender.com`).
5. Deploy! HTTPS is automatically enabled, which is required for mobile `navigator.geolocation.watchPosition` and `window.speechSynthesis`.
