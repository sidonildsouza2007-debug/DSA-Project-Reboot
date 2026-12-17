import { haversineMeters } from './routeGraph';

export type SignalPhase = 'RED' | 'GREEN' | 'YELLOW';

interface PhaseNode {
  phase: SignalPhase;
  durationSec: number;
  next: PhaseNode;
  prev: PhaseNode;
}

/**
 * Circular Doubly Linked List managing RED ⇄ GREEN ⇄ YELLOW ⇄ RED cycling
 * with configurable phase durations, countdown timer, and manual override.
 */
export class SignalPhaseRing {
  private current: PhaseNode;
  private remainingSec: number;

  constructor(redSec = 15, greenSec = 15, yellowSec = 4) {
    const red = { phase: 'RED' as SignalPhase, durationSec: redSec } as PhaseNode;
    const green = { phase: 'GREEN' as SignalPhase, durationSec: greenSec } as PhaseNode;
    const yellow = { phase: 'YELLOW' as SignalPhase, durationSec: yellowSec } as PhaseNode;

    red.next = green;
    red.prev = yellow;
    green.next = yellow;
    green.prev = red;
    yellow.next = red;
    yellow.prev = green;

    this.current = red;
    this.remainingSec = red.durationSec;
  }

  getPhase(): SignalPhase {
    return this.current.phase;
  }

  getRemainingSeconds(): number {
    return Math.max(0, Math.ceil(this.remainingSec));
  }

  updateDurations(redSec: number, greenSec: number, yellowSec: number): void {
    let ptr = this.current;
    for (let i = 0; i < 3; i++) {
      if (ptr.phase === 'RED') ptr.durationSec = Math.max(3, redSec);
      if (ptr.phase === 'GREEN') ptr.durationSec = Math.max(3, greenSec);
      if (ptr.phase === 'YELLOW') ptr.durationSec = Math.max(2, yellowSec);
      ptr = ptr.next;
    }
  }

  setPhase(phase: SignalPhase): void {
    let ptr = this.current;
    for (let i = 0; i < 3; i++) {
      if (ptr.phase === phase) {
        this.current = ptr;
        this.remainingSec = ptr.durationSec;
        return;
      }
      ptr = ptr.next;
    }
  }

  tick(deltaSec = 1): { phase: SignalPhase; remainingSeconds: number } {
    this.remainingSec -= deltaSec;
    if (this.remainingSec <= 0) {
      this.current = this.current.next;
      this.remainingSec = this.current.durationSec;
    }
    return {
      phase: this.current.phase,
      remainingSeconds: this.getRemainingSeconds(),
    };
  }
}

export interface ApproachCorridorEntry {
  id: string;
  facingAngle: number;
  halfConeDeg: number;
  lat: number;
  lng: number;
}

interface IntervalBSTNode {
  low: number;
  high: number;
  maxHigh: number;
  entry: ApproachCorridorEntry;
  left: IntervalBSTNode | null;
  right: IntervalBSTNode | null;
}

export function absAngleDiff(a: number, b: number): number {
  const diff = Math.abs(((a - b + 540) % 360) - 180);
  return diff;
}

export function bearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const y = Math.sin(((lng2 - lng1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(((lng2 - lng1) * Math.PI) / 180);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Augmented Interval BST indexing active approach-heading corridors
 * ((facingAngle + 180) % 360 ± halfConeDeg), splitting wrap-around ranges.
 */
export class ApproachIntervalTree {
  private root: IntervalBSTNode | null = null;

  clear(): void {
    this.root = null;
  }

  insertCorridor(entry: ApproachCorridorEntry): void {
    const approachCenter = (entry.facingAngle + 180) % 360;
    const low = approachCenter - entry.halfConeDeg;
    const high = approachCenter + entry.halfConeDeg;

    if (low < 0) {
      this.root = this.insertNode(this.root, 0, high, entry);
      this.root = this.insertNode(this.root, 360 + low, 360, entry);
    } else if (high > 360) {
      this.root = this.insertNode(this.root, low, 360, entry);
      this.root = this.insertNode(this.root, 0, high - 360, entry);
    } else {
      this.root = this.insertNode(this.root, low, high, entry);
    }
  }

  private insertNode(
    node: IntervalBSTNode | null,
    low: number,
    high: number,
    entry: ApproachCorridorEntry
  ): IntervalBSTNode {
    if (!node) {
      return { low, high, maxHigh: high, entry, left: null, right: null };
    }
    if (low < node.low) {
      node.left = this.insertNode(node.left, low, high, entry);
    } else {
      node.right = this.insertNode(node.right, low, high, entry);
    }
    node.maxHigh = Math.max(
      node.high,
      node.left?.maxHigh ?? -Infinity,
      node.right?.maxHigh ?? -Infinity
    );
    return node;
  }

  queryHeading(
    vehicleHeadingDeg: number,
    vehicleLat?: number,
    vehicleLng?: number
  ): ApproachCorridorEntry[] {
    const norm = ((vehicleHeadingDeg % 360) + 360) % 360;
    const results: ApproachCorridorEntry[] = [];
    const seen = new Set<string>();

    const search = (node: IntervalBSTNode | null) => {
      if (!node || norm > node.maxHigh) return;
      if (node.left) search(node.left);
      if (norm >= node.low && norm <= node.high && !seen.has(node.entry.id)) {
        if (vehicleLat !== undefined && vehicleLng !== undefined) {
          const brg = bearingDeg(node.entry.lat, node.entry.lng, vehicleLat, vehicleLng);
          if (absAngleDiff(brg, node.entry.facingAngle) <= 65) {
            seen.add(node.entry.id);
            results.push(node.entry);
          }
        } else {
          seen.add(node.entry.id);
          results.push(node.entry);
        }
      }
      if (node.right && norm >= node.low) search(node.right);
    };

    search(this.root);
    return results;
  }
}

export interface ApproachingVehicleItem {
  id: string;
  vehicleType: string;
  vehicleNumber: string;
  speedKmh: number;
  distanceMeters: number;
  etaSeconds: number | null;
  violationRisk: boolean;
}

/**
 * FIFO Queue tracking incoming vehicles approaching a Signal/Sign RSU node,
 * ordered by distance, computing ETA and Stopping Sight Distance violation risk.
 */
export class ApproachLaneQueue {
  private queue: ApproachingVehicleItem[] = [];

  enqueue(item: ApproachingVehicleItem): void {
    this.queue.push(item);
  }

  sortByDistance(): void {
    this.queue.sort((a, b) => a.distanceMeters - b.distanceMeters);
  }

  toArray(): ApproachingVehicleItem[] {
    return [...this.queue];
  }

  static buildFromNodes(
    signalLat: number,
    signalLng: number,
    facingAngle: number,
    triggerRadiusMeters: number,
    nodes: Array<{
      id: string;
      type: string;
      lat: number;
      lng: number;
      speed?: number;
      vehicleType?: string;
      vehicleNumber?: string;
    }>
  ): ApproachLaneQueue {
    const q = new ApproachLaneQueue();
    for (const n of nodes) {
      if (n.type !== 'VEHICLE' && n.type !== 'EMERGENCY') continue;
      const dist = haversineMeters(signalLat, signalLng, n.lat, n.lng);
      if (dist > triggerRadiusMeters) continue;

      const brg = bearingDeg(signalLat, signalLng, n.lat, n.lng);
      if (absAngleDiff(brg, facingAngle) > 65) continue;

      const speedKmh = Math.max(0, n.speed ?? 0);
      const v = speedKmh / 3.6;
      const ssd = v * 2.0 + (v * v) / 6.8;
      const etaSeconds = v > 0.5 ? Math.round((dist / v) * 10) / 10 : null;
      const violationRisk = dist <= Math.max(30, ssd);

      q.enqueue({
        id: n.id,
        vehicleType: n.vehicleType || 'Vehicle',
        vehicleNumber: n.vehicleNumber || n.id,
        speedKmh: Math.round(speedKmh),
        distanceMeters: Math.round(dist),
        etaSeconds,
        violationRisk,
      });
    }
    q.sortByDistance();
    return q;
  }
}
