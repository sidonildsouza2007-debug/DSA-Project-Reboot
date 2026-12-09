/**
 * Spatial Index: 2D Quadtree for geospatial entity lookup in O(log N + K) average time.
 * Coordinates use longitude (x) and latitude (y) in degrees.
 */

export class BoundingBox {
  /**
   * @param {number} lng - Center longitude
   * @param {number} lat - Center latitude
   * @param {number} halfLng - Half-width in degrees longitude
   * @param {number} halfLat - Half-height in degrees latitude
   */
  constructor(lng, lat, halfLng, halfLat) {
    this.lng = lng;
    this.lat = lat;
    this.halfLng = halfLng;
    this.halfLat = halfLat;
  }

  contains(point) {
    return (
      point.lng >= this.lng - this.halfLng &&
      point.lng <= this.lng + this.halfLng &&
      point.lat >= this.lat - this.halfLat &&
      point.lat <= this.lat + this.halfLat
    );
  }

  intersects(range) {
    return !(
      range.lng - range.halfLng > this.lng + this.halfLng ||
      range.lng + range.halfLng < this.lng - this.halfLng ||
      range.lat - range.halfLat > this.lat + this.halfLat ||
      range.lat + range.halfLat < this.lat - this.halfLat
    );
  }
}

export class Quadtree {
  /**
   * @param {BoundingBox} boundary - Spatial boundary of this node
   * @param {number} capacity - Max entities before subdividing
   * @param {number} maxDepth - Max tree depth to prevent infinite subdivision on identical coords
   */
  constructor(boundary, capacity = 8, maxDepth = 12, depth = 0) {
    this.boundary = boundary;
    this.capacity = capacity;
    this.maxDepth = maxDepth;
    this.depth = depth;
    this.entities = [];
    this.divided = false;
    this.nw = null;
    this.ne = null;
    this.sw = null;
    this.se = null;
  }

  subdivide() {
    const { lng, lat, halfLng, halfLat } = this.boundary;
    const hLng = halfLng / 2;
    const hLat = halfLat / 2;
    const nextDepth = this.depth + 1;

    this.nw = new Quadtree(new BoundingBox(lng - hLng, lat + hLat, hLng, hLat), this.capacity, this.maxDepth, nextDepth);
    this.ne = new Quadtree(new BoundingBox(lng + hLng, lat + hLat, hLng, hLat), this.capacity, this.maxDepth, nextDepth);
    this.sw = new Quadtree(new BoundingBox(lng - hLng, lat - hLat, hLng, hLat), this.capacity, this.maxDepth, nextDepth);
    this.se = new Quadtree(new BoundingBox(lng + hLng, lat - hLat, hLng, hLat), this.capacity, this.maxDepth, nextDepth);
    this.divided = true;
  }

  insert(entity) {
    if (!this.boundary.contains(entity)) {
      return false;
    }

    if (this.entities.length < this.capacity || this.depth >= this.maxDepth) {
      this.entities.push(entity);
      return true;
    }

    if (!this.divided) {
      this.subdivide();
    }

    return (
      this.nw.insert(entity) ||
      this.ne.insert(entity) ||
      this.sw.insert(entity) ||
      this.se.insert(entity)
    );
  }

  queryRange(range, found = []) {
    if (!this.boundary.intersects(range)) {
      return found;
    }

    for (const entity of this.entities) {
      if (range.contains(entity)) {
        found.push(entity);
      }
    }

    if (this.divided) {
      this.nw.queryRange(range, found);
      this.ne.queryRange(range, found);
      this.sw.queryRange(range, found);
      this.se.queryRange(range, found);
    }

    return found;
  }

  /**
   * Query all entities within radiusMeters of (lat, lng).
   * Uses a degree bounding box for O(log N + K) Quadtree lookup, then filters by exact Haversine distance.
   */
  queryRadius(lat, lng, radiusMeters, haversineFn) {
    const metersPerDegLat = 111320;
    const metersPerDegLng = Math.max(111320 * Math.cos((lat * Math.PI) / 180), 1e-6);
    const halfLat = radiusMeters / metersPerDegLat;
    const halfLng = radiusMeters / metersPerDegLng;

    const range = new BoundingBox(lng, lat, halfLng, halfLat);
    const candidates = this.queryRange(range);

    if (!haversineFn) return candidates;

    return candidates.filter((entity) => haversineFn(lat, lng, entity.lat, entity.lng) <= radiusMeters);
  }

  clear() {
    this.entities = [];
    this.divided = false;
    this.nw = null;
    this.ne = null;
    this.sw = null;
    this.se = null;
  }
}
