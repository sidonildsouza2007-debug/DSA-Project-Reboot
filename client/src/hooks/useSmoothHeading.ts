import { useEffect, useRef, useState } from 'react';

const ALPHA = 0.12;
const DEADBAND_DEG = 0.35;

function shortestAngleDelta(current: number, target: number): number {
  return ((target - current + 540) % 360) - 180;
}

/**
 * Smooths compass & GPS heading using a circular exponential low-pass filter
 * inside requestAnimationFrame, eliminating 359°->1° wrap-around glitches and magnetometer jitter.
 */
export function useSmoothHeading(gpsHeading: number | null, gpsSpeedMs: number) {
  const targetHeadingRef = useRef<number>(0);
  const currentUnwrappedRef = useRef<number>(0);
  const gpsActiveRef = useRef<boolean>(false);

  const [heading, setHeading] = useState<number>(0);
  const [unwrappedHeading, setUnwrappedHeading] = useState<number>(0);

  // Use GPS heading only when moving faster than 1.5 m/s
  useEffect(() => {
    if (gpsSpeedMs > 1.5 && gpsHeading !== null && !Number.isNaN(gpsHeading)) {
      gpsActiveRef.current = true;
      targetHeadingRef.current = gpsHeading;
    } else {
      gpsActiveRef.current = false;
    }
  }, [gpsHeading, gpsSpeedMs]);

  // Listen to DeviceOrientationEvent for stationary/turning compass heading
  useEffect(() => {
    const handleOrientation = (
      event: DeviceOrientationEvent & { webkitCompassHeading?: number }
    ) => {
      if (gpsActiveRef.current) return;

      let rawHeading: number | null = null;
      if (typeof event.webkitCompassHeading === 'number') {
        rawHeading = event.webkitCompassHeading;
      } else if (event.alpha !== null) {
        const screenAngle =
          typeof window !== 'undefined' && window.screen?.orientation?.angle
            ? window.screen.orientation.angle
            : 0;
        rawHeading = (360 - event.alpha + screenAngle + 360) % 360;
      }

      if (rawHeading !== null && !Number.isNaN(rawHeading)) {
        targetHeadingRef.current = rawHeading;
      }
    };

    window.addEventListener(
      'deviceorientationabsolute',
      handleOrientation as EventListener,
      true
    );
    window.addEventListener('deviceorientation', handleOrientation as EventListener, true);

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

  // 60fps requestAnimationFrame circular low-pass filter
  useEffect(() => {
    let rafId: number;

    const tick = () => {
      const currentWrapped = ((currentUnwrappedRef.current % 360) + 360) % 360;
      const delta = shortestAngleDelta(currentWrapped, targetHeadingRef.current);

      if (Math.abs(delta) > DEADBAND_DEG) {
        const step = delta * ALPHA;
        currentUnwrappedRef.current += step;
        const nextWrapped = ((currentUnwrappedRef.current % 360) + 360) % 360;
        setHeading(Math.round(nextWrapped));
        setUnwrappedHeading(currentUnwrappedRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return { heading, unwrappedHeading, unwrappedHeadingRef: currentUnwrappedRef };
}
