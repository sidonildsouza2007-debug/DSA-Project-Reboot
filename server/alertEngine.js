import { Quadtree, BoundingBox } from './dsa/Quadtree.js';
import {
  haversineDistance,
  bearingDegrees,
  computeCPA,
  isInForwardCone,
} from './dsa/VectorMath.js';
import { MinHeap } from './dsa/MinHeap.js';

/**
 * Evaluates all entities in the spatial index around an ego vehicle
 * and returns:
 *   - nearbyEntities: all entities within zoneRadius (with distance & bearing)
 *   - alerts: prioritized alerts ordered by Min-Heap
 */
export function evaluateZone(egoNode, allEntities, zoneRadius = 1000) {
  // World-wide bounding box for Quadtree (-180..180 lng, -90..90 lat)
  const qt = new Quadtree(new BoundingBox(0, 0, 180, 90), 8, 14);

  for (const entity of allEntities) {
    if (entity.id === egoNode.id) continue;
    qt.insert(entity);
  }

  const nearby = qt.queryRadius(egoNode.lat, egoNode.lng, zoneRadius, haversineDistance);
  const heap = new MinHeap();
  const nearbyEntities = [];

  for (const target of nearby) {
    const distance = haversineDistance(egoNode.lat, egoNode.lng, target.lat, target.lng);
    const bearing = bearingDegrees(egoNode.lat, egoNode.lng, target.lat, target.lng);

    let timeToReach = null;
    let alertPriority = null;
    let alertMessage = null;

    if (target.type === 'EMERGENCY') {
      alertPriority = 1;
      timeToReach = egoNode.speed > 0.5 ? distance / egoNode.speed : null;
      const label = target.emergencyType || 'Emergency vehicle';
      alertMessage = `Emergency alert: ${label} within ${Math.round(distance)} meters. Please yield.`;
    } else if (target.type === 'VEHICLE') {
      const cpa = computeCPA(egoNode, target, 15);
      if (cpa.converging && cpa.tCPA >= 0 && cpa.tCPA <= 60) {
        alertPriority = 2;
        timeToReach = cpa.tCPA;
        const vehName = target.vehicleNumber || target.id;
        alertMessage = `Caution: Vehicle ${vehName} approaching in ${Math.max(1, Math.round(cpa.tCPA))} seconds.`;
      }
    } else if (target.type === 'TRAFFIC_SIGNAL') {
      const inCone = isInForwardCone(egoNode.heading || 0, bearing, 20);
      if (inCone && (target.state === 'RED' || target.state === 'YELLOW')) {
        alertPriority = 3;
        const speed = Math.max(egoNode.speed || 0, 1);
        timeToReach = distance / speed;
        const stateLabel = target.state === 'RED' ? 'Red' : 'Yellow';
        alertMessage = `${stateLabel} traffic signal ${Math.round(distance)} meters ahead, arrival in ${Math.max(1, Math.round(timeToReach))} seconds.`;
      }
    } else if (target.type === 'TRAFFIC_SIGN') {
      const inCone = isInForwardCone(egoNode.heading || 0, bearing, 20);
      if (inCone) {
        alertPriority = 4;
        const speed = Math.max(egoNode.speed || 0, 1);
        timeToReach = distance / speed;
        const signLabel = (target.signType || 'Traffic sign').replace(/_/g, ' ').toLowerCase();
        alertMessage = `Ahead in ${Math.round(distance)} meters: ${signLabel}.`;
      }
    }

    nearbyEntities.push({
      ...target,
      distance: Math.round(distance),
      bearing: Math.round(bearing),
      timeToReach: timeToReach !== null ? Number(timeToReach.toFixed(1)) : null,
      alertPriority,
    });

    if (alertPriority !== null) {
      heap.push({
        id: target.id,
        type: target.type,
        priority: alertPriority,
        distance: Math.round(distance),
        timeToReach: timeToReach !== null ? Number(timeToReach.toFixed(1)) : Infinity,
        message: alertMessage,
        target,
      });
    }
  }

  // Drain Min-Heap in priority order
  const alerts = [];
  while (!heap.isEmpty()) {
    alerts.push(heap.pop());
  }

  return { nearbyEntities, alerts };
}
