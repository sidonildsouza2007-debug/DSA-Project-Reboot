import test from 'node:test';
import assert from 'node:assert/strict';
import { Quadtree, BoundingBox } from '../dsa/Quadtree.js';
import {
  haversineDistance,
  computeCPA,
  isInForwardCone,
  getRelativeDirection,
} from '../dsa/VectorMath.js';
import { MinHeap } from '../dsa/MinHeap.js';

test('Quadtree inserts and queries entities within radius', () => {
  const qt = new Quadtree(new BoundingBox(0, 0, 180, 90), 4, 12);
  qt.insert({ id: 'near', lat: 12.972, lng: 77.595 });
  qt.insert({ id: 'far', lat: 13.5, lng: 77.595 });

  const results = qt.queryRadius(12.9716, 77.5946, 500, haversineDistance);
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'near');
});

test('VectorMath computeCPA detects head-on converging vehicles', () => {
  const ego = { lat: 12.9716, lng: 77.5946, speed: 10, heading: 0 }; // Moving North
  // ~200m North of ego, moving South
  const target = { lat: 12.9734, lng: 77.5946, speed: 10, heading: 180 };

  const cpa = computeCPA(ego, target, 15);
  assert.equal(cpa.converging, true);
  assert.ok(cpa.tCPA > 8 && cpa.tCPA < 12, `Expected tCPA ~10s, got ${cpa.tCPA}`);
  assert.ok(cpa.dCPA < 1, `Expected dCPA ~0m, got ${cpa.dCPA}`);
});

test('VectorMath isInForwardCone checks ±20 degree cone', () => {
  assert.equal(isInForwardCone(0, 15, 20), true);
  assert.equal(isInForwardCone(0, 345, 20), true);
  assert.equal(isInForwardCone(0, 45, 20), false);
});

test('VectorMath getRelativeDirection classifies FRONT, RIGHT, BACK, LEFT', () => {
  assert.equal(getRelativeDirection(90, 100), 'FRONT');
  assert.equal(getRelativeDirection(90, 180), 'RIGHT');
  assert.equal(getRelativeDirection(90, 270), 'BACK');
  assert.equal(getRelativeDirection(90, 0), 'LEFT');
});

test('MinHeap orders alerts by priority then timeToReach', () => {
  const heap = new MinHeap();
  heap.push({ id: 'sign', priority: 4, timeToReach: 5 });
  heap.push({ id: 'veh-slow', priority: 2, timeToReach: 12 });
  heap.push({ id: 'emg', priority: 1, timeToReach: 20 });
  heap.push({ id: 'veh-fast', priority: 2, timeToReach: 4 });

  assert.equal(heap.pop().id, 'emg');
  assert.equal(heap.pop().id, 'veh-fast');
  assert.equal(heap.pop().id, 'veh-slow');
  assert.equal(heap.pop().id, 'sign');
});
