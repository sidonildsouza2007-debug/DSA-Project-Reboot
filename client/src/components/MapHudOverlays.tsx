import { MutableRefObject, useEffect, useRef } from 'react';
import { ZoneLevel } from '../utils/zonePhysics';

interface MapHudOverlaysProps {
  currentHeadingRef: MutableRefObject<number>;
  headingDeg: number;
  speedKmh: number;
  isHeadingUp: boolean;
  onToggleHeadingUp?: () => void;
  activeZoneLevel?: ZoneLevel | null;
}

const COMPASS_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

function getCardinalDirection(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  return COMPASS_DIRS[Math.round(norm / 45) % 8];
}

function getZoneStrokeColor(level?: ZoneLevel | null): string {
  if (level === 'RED') return '#ef4444';
  if (level === 'YELLOW') return '#facc15';
  if (level === 'GREEN') return '#22c55e';
  return '#06b6d4';
}

export function CompassHud({
  currentHeadingRef,
  headingDeg,
  isHeadingUp,
  onToggleHeadingUp,
}: Pick<
  MapHudOverlaysProps,
  'currentHeadingRef' | 'headingDeg' | 'isHeadingUp' | 'onToggleHeadingUp'
>) {
  const roseRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<HTMLDivElement | null>(null);
  const headingUpRef = useRef(isHeadingUp);

  useEffect(() => {
    headingUpRef.current = isHeadingUp;
  }, [isHeadingUp]);

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const h = currentHeadingRef.current ?? 0;
      if (roseRef.current) {
        roseRef.current.style.transform = headingUpRef.current
          ? `rotate(${-h}deg)`
          : 'rotate(0deg)';
      }
      if (pointerRef.current) {
        pointerRef.current.style.transform = headingUpRef.current
          ? 'rotate(0deg)'
          : `rotate(${h}deg)`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [currentHeadingRef]);

  const stopPropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const normHeading = Math.round(((headingDeg % 360) + 360) % 360);
  const paddedHeading = String(normHeading).padStart(3, '0');
  const cardinal = getCardinalDirection(normHeading);

  return (
    <button
      type="button"
      onClick={onToggleHeadingUp}
      onPointerDown={stopPropagation}
      onTouchStart={stopPropagation}
      onMouseDown={stopPropagation}
      title={isHeadingUp ? 'Heading-Up (click for North-Up)' : 'North-Up (click for Heading-Up)'}
      className="pointer-events-auto shrink-0 flex flex-col items-center gap-1 rounded-2xl bg-slate-900/85 border border-slate-700/80 p-2 shadow-xl backdrop-blur-md hover:bg-slate-800/90 transition-colors"
    >
      <div className="relative h-12 w-12 flex items-center justify-center">
        {/* Rotating Compass Rose */}
        <div
          ref={roseRef}
          className="absolute inset-0 flex items-center justify-center will-change-transform"
        >
          <span className="absolute top-0.5 text-[9px] font-bold text-red-500">N</span>
          <span className="absolute bottom-0.5 text-[9px] font-bold text-slate-400">S</span>
          <span className="absolute right-1 text-[9px] font-bold text-slate-400">E</span>
          <span className="absolute left-1 text-[9px] font-bold text-slate-400">W</span>

          {/* Red/Slate Needle */}
          <svg width="14" height="28" viewBox="0 0 14 32" className="pointer-events-none">
            <polygon points="7,2 11,16 3,16" fill="#ef4444" />
            <polygon points="7,30 11,16 3,16" fill="#64748b" />
          </svg>
        </div>

        {/* Cyan Heading Pointer (rotates +heading in North-Up mode) */}
        {!isHeadingUp && (
          <div
            ref={pointerRef}
            className="absolute inset-0 flex items-start justify-center will-change-transform pointer-events-none"
          >
            <div className="mt-1 h-2 w-1 rounded-full bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
          </div>
        )}
      </div>

      <span className="text-[10px] font-mono font-semibold text-slate-200 tabular-nums">
        {paddedHeading}° {cardinal}
      </span>
    </button>
  );
}

export function SpeedometerHud({
  speedKmh,
  activeZoneLevel,
}: Pick<MapHudOverlaysProps, 'speedKmh' | 'activeZoneLevel'>) {
  const clampedSpeed = Math.max(0, Math.min(120, speedKmh));
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75;
  const filledLength = (clampedSpeed / 120) * arcLength;
  const strokeColor = getZoneStrokeColor(activeZoneLevel);

  return (
    <div className="pointer-events-none shrink-0 flex flex-col items-center justify-center rounded-2xl bg-slate-900/85 border border-slate-700/80 p-2 shadow-xl backdrop-blur-md">
      <div className="relative h-18 w-18 flex items-center justify-center">
        <svg width="72" height="72" viewBox="0 0 80 80" className="rotate-[135deg]">
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="#1e293b"
            strokeWidth="6"
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="6"
            strokeDasharray={`${filledLength} ${circumference}`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold text-slate-100 tabular-nums leading-none">
            {Math.round(speedKmh)}
          </span>
          <span className="text-[9px] font-medium text-slate-400 mt-0.5">km/h</span>
        </div>
      </div>
    </div>
  );
}
