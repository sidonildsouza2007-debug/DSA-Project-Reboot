import { AnyNode } from '../types';

export type ZoneLevel = 'RED' | 'YELLOW' | 'GREEN';

export interface NodeZoneEvaluation {
  zoneLevel: ZoneLevel;
  closingSpeedKmh: number;
  tCPA: number | null;
  combinedSSD: number;
}

export interface ZoneRadii {
  redRadius: number;
  yellowRadius: number;
  greenRadius: number;
}

export function metersToScreenRadius(
  meters: number,
  lat: number,
  zoom: number
): number {
  if (!Number.isFinite(meters) || meters <= 0) return 0;
  const metersPerPixel =
    (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
  return meters / Math.max(0.01, metersPerPixel);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

/**
 * Stopping Sight Distance (SSD) in meters using standard engineering values:
 * reaction time t_r = 2.0s, deceleration a = 3.4 m/s^2.
 */
export function calculateSSD(speedMs: number): number {
  const safeSpeed = Math.max(0, speedMs);
  return safeSpeed * 2.0 + (safeSpeed * safeSpeed) / (2 * 3.4);
}

/**
 * Computes strictly nested Red, Yellow, and Green zone radii (in meters)
 * from the ego vehicle's current speed (m/s) and outer slider (greenZoneMax, 0-2000m).
 */
export function computeZoneRadii(speedMs: number, greenZoneMax: number): ZoneRadii {
  if (greenZoneMax <= 0) {
    return { redRadius: 0, yellowRadius: 0, greenRadius: 0 };
  }

  const rawRed = clamp(calculateSSD(speedMs) * 1.5 + 30, 80, 300);
  const rawYellow = clamp(rawRed * 2.5, 250, 750);
  const greenRadius = greenZoneMax;

  if (rawYellow >= greenRadius || rawRed >= rawYellow) {
    return {
      redRadius: greenRadius * 0.3,
      yellowRadius: greenRadius * 0.65,
      greenRadius,
    };
  }

  return {
    redRadius: rawRed,
    yellowRadius: rawYellow,
    greenRadius,
  };
}

/**
 * Evaluates a nearby node's live zone severity (RED / YELLOW / GREEN)
 * using both the ego vehicle's speed and the approaching node's speed.
 */
export function evaluateNodeZone(
  node: AnyNode,
  egoLat: number,
  egoLng: number,
  egoSpeedKmh: number,
  egoHeadingDeg: number,
  greenZoneMax: number
): NodeZoneEvaluation {
  const vA = Math.max(0, egoSpeedKmh / 3.6);
  const { redRadius, yellowRadius } = computeZoneRadii(vA, greenZoneMax);

  const nodeSpeedKmh =
    node.type === 'VEHICLE' || node.type === 'EMERGENCY' ? node.speed ?? 0 : 0;
  const nodeHeadingDeg =
    node.type === 'VEHICLE' || node.type === 'EMERGENCY' ? node.heading ?? 0 : 0;
  const vB = Math.max(0, nodeSpeedKmh / 3.6);

  const combinedSSD = calculateSSD(vA) + calculateSSD(vB);
  const dist = node.distance ?? 0;

  // Relative position (East = +x, North = +y) in meters
  const dx = (node.lng - egoLng) * 111320 * Math.cos((egoLat * Math.PI) / 180);
  const dy = (node.lat - egoLat) * 110574;
  const posMag = Math.hypot(dx, dy);

  const radA = (egoHeadingDeg * Math.PI) / 180;
  const radB = (nodeHeadingDeg * Math.PI) / 180;
  const vAx = vA * Math.sin(radA);
  const vAy = vA * Math.cos(radA);
  const vBx = vB * Math.sin(radB);
  const vBy = vB * Math.cos(radB);

  const relVx = vBx - vAx;
  const relVy = vBy - vAy;
  const dotPV = dx * relVx + dy * relVy;
  const isConverging = dotPV < 0 && posMag > 0.1;

  const closingSpeedMs = isConverging ? Math.max(0, -dotPV / posMag) : 0;
  const tCPA =
    isConverging && closingSpeedMs > 0.1
      ? Math.round((dist / closingSpeedMs) * 10) / 10
      : null;

  let zoneLevel: ZoneLevel = 'GREEN';

  const isEmergency = node.type === 'EMERGENCY';
  const isRedOrYellowSignalFront =
    node.type === 'TRAFFIC_SIGNAL' &&
    (node.state === 'RED' || node.state === 'YELLOW') &&
    node.relativeDirection === 'FRONT';

  if (
    dist <= Math.max(redRadius, combinedSSD) ||
    (isConverging && tCPA !== null && tCPA <= 3) ||
    (isEmergency && dist <= yellowRadius)
  ) {
    zoneLevel = 'RED';
  } else if (
    dist <= Math.max(yellowRadius, combinedSSD * 2) ||
    (isConverging && tCPA !== null && tCPA <= 7) ||
    (isRedOrYellowSignalFront && dist <= yellowRadius)
  ) {
    zoneLevel = 'YELLOW';
  }

  return {
    zoneLevel,
    closingSpeedKmh: Math.round(closingSpeedMs * 3.6),
    tCPA,
    combinedSSD,
  };
}
