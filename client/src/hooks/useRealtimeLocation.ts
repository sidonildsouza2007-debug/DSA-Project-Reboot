import { MutableRefObject, useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import { VehicleTypeOption } from '../types';

interface UseRealtimeLocationOptions {
  socketRef: MutableRefObject<Socket | null>;
  vehicleNumber: string;
  vehicleType: VehicleTypeOption;
  smoothHeading: number;
  zoneRadius: number;
}

interface UseRealtimeLocationResult {
  egoLat: number | null;
  egoLng: number | null;
  egoSpeedMs: number;
  egoSpeedKmh: number;
  gpsHeading: number | null;
  gpsAccuracy: number | null;
  fixCount: number;
  gpsError: string | null;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const EMERGENCY_TYPES: VehicleTypeOption[] = ['Ambulance', 'Fire Truck', 'Police'];

export function useRealtimeLocation({
  socketRef,
  vehicleNumber,
  vehicleType,
  smoothHeading,
  zoneRadius,
}: UseRealtimeLocationOptions): UseRealtimeLocationResult {
  const [egoLat, setEgoLat] = useState<number | null>(null);
  const [egoLng, setEgoLng] = useState<number | null>(null);
  const [egoSpeedMs, setEgoSpeedMs] = useState(0);
  const [egoSpeedKmh, setEgoSpeedKmh] = useState(0);
  const [gpsHeading, setGpsHeading] = useState<number | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [fixCount, setFixCount] = useState(0);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const vehicleNumberRef = useRef(vehicleNumber);
  const vehicleTypeRef = useRef(vehicleType);
  const smoothHeadingRef = useRef(smoothHeading);
  const zoneRadiusRef = useRef(zoneRadius);

  useEffect(() => {
    vehicleNumberRef.current = vehicleNumber;
  }, [vehicleNumber]);

  useEffect(() => {
    vehicleTypeRef.current = vehicleType;
  }, [vehicleType]);

  useEffect(() => {
    smoothHeadingRef.current = smoothHeading;
  }, [smoothHeading]);

  useEffect(() => {
    zoneRadiusRef.current = zoneRadius;
  }, [zoneRadius]);

  const bestAccuracyRef = useRef<number>(Infinity);
  const prevFixRef = useRef<{ lat: number; lng: number; time: number } | null>(null);

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }

    let watchId: number | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const startWatch = () => {
      if (unmounted) return;
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = pos.coords.accuracy;
          if (bestAccuracyRef.current < 40 && acc > 100) {
            return;
          }
          if (acc < bestAccuracyRef.current) {
            bestAccuracyRef.current = acc;
          }

          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const now = pos.timestamp || Date.now();

          let speedMs = pos.coords.speed;
          if (speedMs === null || Number.isNaN(speedMs)) {
            if (prevFixRef.current) {
              const dt = (now - prevFixRef.current.time) / 1000;
              const dist = haversineMeters(
                prevFixRef.current.lat,
                prevFixRef.current.lng,
                lat,
                lng
              );
              speedMs = dt > 0.2 && dist >= 1.5 ? dist / dt : 0;
            } else {
              speedMs = 0;
            }
          }
          prevFixRef.current = { lat, lng, time: now };

          const headingVal =
            pos.coords.heading !== null && !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : null;

          setGpsError(null);
          setGpsAccuracy(Math.round(acc));
          setEgoLat(lat);
          setEgoLng(lng);
          setEgoSpeedMs(speedMs);
          setEgoSpeedKmh(Math.round(speedMs * 3.6));
          setGpsHeading(headingVal);
          setFixCount((c) => c + 1);

          const sock = socketRef.current;
          if (sock?.connected && vehicleNumberRef.current) {
            const vType = vehicleTypeRef.current;
            sock.emit('update_location', {
              lat,
              lng,
              speed: speedMs,
              heading: smoothHeadingRef.current,
              vehicleNumber: vehicleNumberRef.current,
              vehicleType: vType,
              nodeType: EMERGENCY_TYPES.includes(vType) ? 'EMERGENCY' : 'VEHICLE',
              zoneRadius: zoneRadiusRef.current,
              timestamp: now,
            });
          }
        },
        (err) => {
          setGpsError(`GPS Error: ${err.message}`);
          if (watchId !== null) {
            navigator.geolocation.clearWatch(watchId);
            watchId = null;
          }
          if (!unmounted) {
            retryTimer = setTimeout(startWatch, 2000);
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
      );
    };

    startWatch();

    return () => {
      unmounted = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, [socketRef]);

  return {
    egoLat,
    egoLng,
    egoSpeedMs,
    egoSpeedKmh,
    gpsHeading,
    gpsAccuracy,
    fixCount,
    gpsError,
  };
}
