export interface GraphNode {
  id: string;
  lat: number;
  lng: number;
}

export interface GraphEdge {
  to: string;
  distanceMeters: number;
  travelSeconds: number;
  hazardPenaltySeconds: number;
}

export interface SafeRouteResult {
  nodes: string[];
  coordinates: [number, number][]; // [lng, lat]
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  totalHazardPenalty: number;
  visitedCount: number;
  source: 'osrm-astar' | 'direct-fallback';
}

export type HazardPenaltyFn = (fromNode: GraphNode, toNode: GraphNode) => number;

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export class MinHeap<T> {
  private data: { item: T; priority: number }[] = [];

  get size(): number {
    return this.data.length;
  }

  push(item: T, priority: number): void {
    this.data.push({ item, priority });
    this.bubbleUp(this.data.length - 1);
  }

  pop(): T | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0].item;
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.data[idx].priority >= this.data[parent].priority) break;
      [this.data[idx], this.data[parent]] = [this.data[parent], this.data[idx]];
      idx = parent;
    }
  }

  private sinkDown(idx: number): void {
    const n = this.data.length;
    while (true) {
      let smallest = idx;
      const left = idx * 2 + 1;
      const right = idx * 2 + 2;
      if (left < n && this.data[left].priority < this.data[smallest].priority) {
        smallest = left;
      }
      if (right < n && this.data[right].priority < this.data[smallest].priority) {
        smallest = right;
      }
      if (smallest === idx) break;
      [this.data[idx], this.data[smallest]] = [this.data[smallest], this.data[idx]];
      idx = smallest;
    }
  }
}

export class RoadGraph {
  private nodes = new Map<string, GraphNode>();
  private adj = new Map<string, GraphEdge[]>();

  static makeNodeId(lat: number, lng: number): string {
    return `${lat.toFixed(5)},${lng.toFixed(5)}`;
  }

  addNode(lat: number, lng: number): string {
    const id = RoadGraph.makeNodeId(lat, lng);
    if (!this.nodes.has(id)) {
      this.nodes.set(id, { id, lat, lng });
      this.adj.set(id, []);
    }
    return id;
  }

  addEdge(
    fromId: string,
    toId: string,
    distanceMeters: number,
    travelSeconds: number,
    hazardPenaltySeconds = 0
  ): void {
    const list = this.adj.get(fromId);
    if (!list) return;
    list.push({
      to: toId,
      distanceMeters,
      travelSeconds,
      hazardPenaltySeconds,
    });
  }

  getNode(id: string): GraphNode | undefined {
    return this.nodes.get(id);
  }

  findSafestPathAStar(
    startId: string,
    goalId: string,
    hazardPenaltyFn?: HazardPenaltyFn
  ): {
    nodes: string[];
    coordinates: [number, number][];
    totalDistanceMeters: number;
    totalDurationSeconds: number;
    totalHazardPenalty: number;
    visitedCount: number;
  } | null {
    const goal = this.nodes.get(goalId);
    if (!this.nodes.has(startId) || !goal) return null;

    const gScore = new Map<string, number>([[startId, 0]]);
    const distScore = new Map<string, number>([[startId, 0]]);
    const durScore = new Map<string, number>([[startId, 0]]);
    const hazScore = new Map<string, number>([[startId, 0]]);
    const cameFrom = new Map<string, string>();
    const closed = new Set<string>();

    const open = new MinHeap<string>();
    const startNode = this.nodes.get(startId)!;
    const h0 = haversineMeters(startNode.lat, startNode.lng, goal.lat, goal.lng) / 33.3;
    open.push(startId, h0);

    let visitedCount = 0;

    while (open.size > 0) {
      const current = open.pop()!;
      if (closed.has(current)) continue;
      closed.add(current);
      visitedCount++;

      if (current === goalId) {
        const path: string[] = [];
        let curr: string | undefined = goalId;
        while (curr !== undefined) {
          path.push(curr);
          curr = cameFrom.get(curr);
        }
        path.reverse();

        const coordinates: [number, number][] = path.map((id) => {
          const n = this.nodes.get(id)!;
          return [n.lng, n.lat];
        });

        return {
          nodes: path,
          coordinates,
          totalDistanceMeters: distScore.get(goalId) ?? 0,
          totalDurationSeconds: durScore.get(goalId) ?? 0,
          totalHazardPenalty: hazScore.get(goalId) ?? 0,
          visitedCount,
        };
      }

      const fromNode = this.nodes.get(current)!;
      const edges = this.adj.get(current) ?? [];

      for (const edge of edges) {
        if (closed.has(edge.to)) continue;
        const toNode = this.nodes.get(edge.to);
        if (!toNode) continue;

        const dynamicPenalty = hazardPenaltyFn
          ? hazardPenaltyFn(fromNode, toNode)
          : edge.hazardPenaltySeconds;

        const tentativeG =
          (gScore.get(current) ?? Infinity) + edge.travelSeconds + dynamicPenalty;

        if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
          cameFrom.set(edge.to, current);
          gScore.set(edge.to, tentativeG);
          distScore.set(edge.to, (distScore.get(current) ?? 0) + edge.distanceMeters);
          durScore.set(edge.to, (durScore.get(current) ?? 0) + edge.travelSeconds);
          hazScore.set(edge.to, (hazScore.get(current) ?? 0) + dynamicPenalty);

          const h = haversineMeters(toNode.lat, toNode.lng, goal.lat, goal.lng) / 33.3;
          open.push(edge.to, tentativeG + h);
        }
      }
    }

    return null;
  }
}

export async function computeSafestRoute(
  userLat: number,
  userLng: number,
  destLat: number,
  destLng: number,
  hazardPenaltyFn?: HazardPenaltyFn
): Promise<SafeRouteResult> {
  const graph = new RoadGraph();
  const startId = graph.addNode(userLat, userLng);
  const goalId = graph.addNode(destLat, destLng);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${userLng},${userLat};${destLng},${destLat}?alternatives=true&overview=full&geometries=geojson`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const json = await res.json();
    const routes: Array<{
      distance: number;
      duration: number;
      geometry?: { coordinates?: [number, number][] };
    }> = json?.routes ?? [];

    if (routes.length === 0) throw new Error('No OSRM routes');

    for (const route of routes) {
      const coords = route.geometry?.coordinates;
      if (!coords || coords.length < 2) continue;

      const avgSpeedMs =
        route.duration > 0 ? Math.max(1, route.distance / route.duration) : 13.9;

      let prevId = startId;
      const firstId = graph.addNode(coords[0][1], coords[0][0]);
      if (firstId !== prevId) {
        const d0 = haversineMeters(userLat, userLng, coords[0][1], coords[0][0]);
        graph.addEdge(prevId, firstId, d0, d0 / avgSpeedMs);
        prevId = firstId;
      }

      for (let i = 1; i < coords.length; i++) {
        const [lng, lat] = coords[i];
        const nextId = graph.addNode(lat, lng);
        const [pLng, pLat] = coords[i - 1];
        const segDist = haversineMeters(pLat, pLng, lat, lng);
        graph.addEdge(prevId, nextId, segDist, segDist / avgSpeedMs);
        prevId = nextId;
      }

      if (prevId !== goalId) {
        const [lastLng, lastLat] = coords[coords.length - 1];
        const dEnd = haversineMeters(lastLat, lastLng, destLat, destLng);
        graph.addEdge(prevId, goalId, dEnd, dEnd / avgSpeedMs);
      }
    }

    const best = graph.findSafestPathAStar(startId, goalId, hazardPenaltyFn);
    if (best && best.coordinates.length >= 2) {
      return {
        ...best,
        source: 'osrm-astar',
      };
    }
    throw new Error('A* returned empty path');
  } catch {
    const directDist = haversineMeters(userLat, userLng, destLat, destLng);
    const directDur = directDist / 8.3;
    graph.addEdge(startId, goalId, directDist, directDur);
    const fallback = graph.findSafestPathAStar(startId, goalId, hazardPenaltyFn);
    return {
      nodes: fallback?.nodes ?? [startId, goalId],
      coordinates: fallback?.coordinates ?? [
        [userLng, userLat],
        [destLng, destLat],
      ],
      totalDistanceMeters: fallback?.totalDistanceMeters ?? directDist,
      totalDurationSeconds: fallback?.totalDurationSeconds ?? directDur,
      totalHazardPenalty: fallback?.totalHazardPenalty ?? 0,
      visitedCount: fallback?.visitedCount ?? 2,
      source: 'direct-fallback',
    };
  }
}
