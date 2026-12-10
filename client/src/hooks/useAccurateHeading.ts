import { useEffect, useRef, useState } from 'react';

const ALPHA = 0.14;
const DEADBAND_DEG = 0.3;
const MIN_GPS_DISPLACEMENT_M = 3;
const GPS_PRIORITY_WINDOW_MS = 3000;

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function getCardinalDirection(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return CARDINALS[idx];
}

function shortestAngleDelta(current: number, target: number): number {
  return ((target - current + 540) % 360) - 180;
}

function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) *
      Math.cos(lat2 * toRad) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function forwardBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = Math.PI / 180;
  const φ1 = lat1 * toRad;
  const φ2 = lat2 * toRad;
  const Δλ = (lng2 - lng1) * toRad;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) -
    Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Computes 3D tilt-compensated compass heading from Euler angles (alpha, beta, gamma)
 * and screen orientation angle. Switches from top-edge (+Y) to back-camera (-Z)
 * when |cos(beta)| < 0.25 to prevent gimbal lock on upright car mounts.
 */
function computeTiltCompensatedHeading(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  screenAngleDeg: number
): number {
  const toRad = Math.PI / 180;
  const α = alphaDeg * toRad;
  const β = betaDeg * toRad;
  const γ = gammaDeg * toRad;

  const cA = Math.cos(α);
  const sA = Math.sin(α);
  const cB = Math.cos(β);
  const sB = Math.sin(β);
  const cG = Math.cos(γ);
  const sG = Math.sin(γ);

  let east: number;
  let north: number;

  if (Math.abs(cB) < 0.4) {
    // Upright or car-mounted: project back-camera vector (-Z) onto Earth East/North plane
    east = -cA * sG - sA * sB * cG;
    north = -sA * sG + cA * sB * cG;
  } else {
    // Flat: project top edge (+Y) onto Earth East/North plane
    east = -sA * cB;
    north = cA * cB;
  }

  let heading = (Math.atan2(east, north) * 180) / Math.PI;
  heading = (heading + screenAngleDeg + 360) % 360;
  return heading;
}

/**
 * High-accuracy sensor-fused heading hook:
 * 1. GPS Course-Over-Ground when moving >= 3m (ignores magnetometer for 3s).
 * 2. 3D tilt-compensated absolute compass when stationary.
 * 3. Circular low-pass smoothing at 60fps.
 */
export function useAccurateHeading(
  gpsLat: number | null,
  gpsLng: number | null,
  gpsHeading: number | null,
  gpsSpeedMs: number,
  gpsAccuracy: number | null = null,
  compassOffset = 0
) {
  const targetHeadingRef = useRef<number>(0);
  const currentUnwrappedRef = useRef<number>(0);
  const lastGpsFixRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastGpsMoveTimeRef = useRef<number>(0);
  const compassOffsetRef = useRef<number>(compassOffset);

  useEffect(() => {
    compassOffsetRef.current = compassOffset;
  }, [compassOffset]);

  const [heading, setHeading] = useState<number>(0);
  const [unwrappedHeading, setUnwrappedHeading] = useState<number>(0);

  // 1. GPS Course-Over-Ground (Only when genuinely moving, never on stationary jitter)
  useEffect(() => {
    if (
      gpsLat === null ||
      gpsLng === null ||
      !Number.isFinite(gpsLat) ||
      !Number.isFinite(gpsLng)
    ) {
      return;
    }

    const prev = lastGpsFixRef.current;
    if (!prev) {
      lastGpsFixRef.current = { lat: gpsLat, lng: gpsLng };
      return;
    }

    const dist = haversineDistanceMeters(prev.lat, prev.lng, gpsLat, gpsLng);
    const minDisplacement = Math.max(10, (gpsAccuracy ?? 10) * 0.9);
    if (gpsSpeedMs > 2.2 || dist > minDisplacement) {
      lastGpsFixRef.current = { lat: gpsLat, lng: gpsLng };
      lastGpsMoveTimeRef.current = Date.now();

      if (gpsSpeedMs > 2.2 && gpsHeading !== null && !Number.isNaN(gpsHeading)) {
        targetHeadingRef.current = gpsHeading;
      } else {
        targetHeadingRef.current = forwardBearingDeg(
          prev.lat,
          prev.lng,
          gpsLat,
          gpsLng
        );
      }
    }
  }, [gpsLat, gpsLng, gpsHeading, gpsSpeedMs, gpsAccuracy]);

  // 2. 3D Tilt-Compensated Absolute Compass (When Stationary)
  useEffect(() => {
    const handleOrientation = (
      event: DeviceOrientationEvent & { webkitCompassHeading?: number }
    ) => {
      // Ignore magnetometer within 3s of >= 3m GPS displacement
      if (Date.now() - lastGpsMoveTimeRef.current < GPS_PRIORITY_WINDOW_MS) {
        return;
      }

      let rawHeading: number | null = null;

      if (typeof event.webkitCompassHeading === 'number') {
        // iOS Safari true compass heading
        rawHeading = event.webkitCompassHeading;
      } else if (event.absolute === true && event.alpha !== null) {
        // Android Chrome: strictly require event.absolute === true
        const screenAngle =
          typeof window !== 'undefined' && window.screen?.orientation?.angle
            ? window.screen.orientation.angle
            : 0;
        const beta = event.beta ?? 0;
        const gamma = event.gamma ?? 0;
        rawHeading = computeTiltCompensatedHeading(
          event.alpha,
          beta,
          gamma,
          screenAngle
        );
      }

      if (rawHeading !== null && !Number.isNaN(rawHeading)) {
        targetHeadingRef.current = (rawHeading + compassOffsetRef.current + 360) % 360;
      }
    };

    window.addEventListener(
      'deviceorientationabsolute',
      handleOrientation as EventListener,
      true
    );
    window.addEventListener(
      'deviceorientation',
      handleOrientation as EventListener,
      true
    );

    return () => {
      window.removeEventListener(
        'deviceorientationabsolute',
        handleOrientation as EventListener,
        true
      );
      window.removeEventListener(
        'deviceorientation',
        handleOrientation as EventListener,
        true
      );
    };
  }, []);

  // 3. 60fps Circular Low-Pass Smoothing
  useEffect(() => {
    let rafId: number;

    const tick = () => {
      const currentWrapped = ((currentUnwrappedRef.current % 360) + 360) % 360;
      const delta = shortestAngleDelta(currentWrapped, targetHeadingRef.current);

      if (Math.abs(delta) > DEADBAND_DEG) {
        currentUnwrappedRef.current += delta * ALPHA;
        const nextWrapped = ((currentUnwrappedRef.current % 360) + 360) % 360;
        setHeading(Math.round(nextWrapped) % 360);
        setUnwrappedHeading(currentUnwrappedRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return {
    heading,
    cardinal: getCardinalDirection(heading),
    unwrappedHeading,
    unwrappedHeadingRef: currentUnwrappedRef,
  };
}
