/**
 * Directional "Time-to-Reach" Vector Math & Geospatial Algorithms.
 */

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Compute exact surface distance in meters between two lat/lng coordinates using Haversine formula.
 */
export function haversineDistance(lat1, lng1, lat2, lng2) {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Compute compass bearing (0° = North, 90° = East) from point A to point B.
 */
export function bearingDegrees(lat1, lng1, lat2, lng2) {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLambda = (lng2 - lng1) * DEG_TO_RAD;

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x);
  return (theta * RAD_TO_DEG + 360) % 360;
}

/**
 * Convert (latB, lngB) into local 2D Cartesian meters (East, North) relative to (latA, lngA).
 */
export function latLngToLocalMeters(latA, lngA, latB, lngB) {
  const dy = (latB - latA) * 111320;
  const dx = (lngB - lngA) * 111320 * Math.cos(latA * DEG_TO_RAD);
  return { dx, dy };
}

/**
 * Convert speed (m/s) and compass heading (0° = North, 90° = East) to 2D Cartesian velocity vector.
 */
export function velocityVector(speedMs, headingDeg) {
  const rad = headingDeg * DEG_TO_RAD;
  return {
    vx: speedMs * Math.sin(rad),
    vy: speedMs * Math.cos(rad),
  };
}

/**
 * Closest Point of Approach (CPA) between ego vehicle A and target vehicle B.
 * Returns { converging, tCPA, dCPA }.
 */
export function computeCPA(nodeA, nodeB, thresholdMeters = 15) {
  const { dx, dy } = latLngToLocalMeters(nodeA.lat, nodeA.lng, nodeB.lat, nodeB.lng);
  const vA = velocityVector(nodeA.speed || 0, nodeA.heading || 0);
  const vB = velocityVector(nodeB.speed || 0, nodeB.heading || 0);

  const vRelX = vB.vx - vA.vx;
  const vRelY = vB.vy - vA.vy;

  const dot = dx * vRelX + dy * vRelY;
  // Moving apart or parallel
  if (dot >= 0) {
    return { converging: false, tCPA: Infinity, dCPA: Infinity };
  }

  const vRelSq = vRelX * vRelX + vRelY * vRelY;
  if (vRelSq < 1e-6) {
    return { converging: false, tCPA: Infinity, dCPA: Math.hypot(dx, dy) };
  }

  const tCPA = -dot / vRelSq;
  const cpaX = dx + vRelX * tCPA;
  const cpaY = dy + vRelY * tCPA;
  const dCPA = Math.hypot(cpaX, cpaY);

  return {
    converging: dCPA < thresholdMeters,
    tCPA,
    dCPA,
  };
}

/**
 * Check if target bearing falls within ±coneHalfAngle degrees of ego vehicle's heading.
 */
export function isInForwardCone(headingDeg, bearingDeg, coneHalfAngle = 20) {
  const diff = ((bearingDeg - headingDeg + 540) % 360) - 180;
  return Math.abs(diff) <= coneHalfAngle;
}

/**
 * Classify target bearing relative to ego vehicle's heading into
 * FRONT, RIGHT, LEFT, or BACK quadrants.
 */
export function getRelativeDirection(egoHeadingDeg, targetBearingDeg) {
  const delta = ((targetBearingDeg - egoHeadingDeg + 540) % 360) - 180;
  if (delta >= -45 && delta <= 45) return 'FRONT';
  if (delta > 45 && delta < 135) return 'RIGHT';
  if (delta < -45 && delta > -135) return 'LEFT';
  return 'BACK';
}
