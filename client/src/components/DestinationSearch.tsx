import { useEffect, useRef, useState } from 'react';
import { MapPin, Navigation, Search, X } from 'lucide-react';

export interface DestinationInfo {
  name: string;
  lat: number;
  lng: number;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

export interface RouteStats {
  nodesCount: number;
  visitedCount: number;
  hazardsAvoided: number;
  source: 'osrm-astar' | 'direct-fallback';
}

interface DestinationSearchProps {
  destination: DestinationInfo | null;
  routeDistanceMeters: number | null;
  routeEtaSeconds: number | null;
  routeStats?: RouteStats | null;
  isNavigating?: boolean;
  onSelectDestination: (dest: DestinationInfo) => void;
  onShowRoute: () => void;
  onStartNavigation?: () => void;
  onClearDestination: () => void;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

function formatEta(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return `${hrs}h ${rem}m`;
  }
  return `${mins} min`;
}

export function DestinationSearch({
  destination,
  routeDistanceMeters,
  routeEtaSeconds,
  routeStats,
  isNavigating = false,
  onSelectDestination,
  onShowRoute,
  onStartNavigation,
  onClearDestination,
}: DestinationSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
            trimmed
          )}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`Nominatim ${res.status}`);
        const data: NominatimResult[] = await res.json();
        setResults(data);
        setOpen(data.length > 0);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setResults([]);
        }
      } finally {
        setLoading(false);
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query]);

  const stopMapEvents = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="pointer-events-auto flex-1 min-w-0 max-w-md space-y-2"
      onPointerDown={stopMapEvents}
      onTouchStart={stopMapEvents}
      onMouseDown={stopMapEvents}
    >
      <div className="relative flex items-center rounded-xl bg-slate-900/60 border border-white/15 shadow-2xl backdrop-blur-xl">
        <Search className="h-4 w-4 text-slate-400 ml-3 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results.length > 0) {
              e.preventDefault();
              const top = results[0];
              onSelectDestination({
                name: top.display_name.split(',')[0] || top.display_name,
                lat: parseFloat(top.lat),
                lng: parseFloat(top.lon),
              });
              setQuery('');
              setResults([]);
              setOpen(false);
            }
          }}
          placeholder="Search destination & press Enter..."
          className="w-full bg-transparent px-2.5 py-2 text-xs text-slate-100 placeholder-slate-400 focus:outline-none"
        />
        {loading && (
          <span className="text-[10px] text-sky-400 pr-2.5 font-mono">...</span>
        )}
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            className="p-1.5 mr-1 text-slate-400 hover:text-slate-200"
            title="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="rounded-xl bg-slate-900/70 backdrop-blur-xl border border-white/15 shadow-2xl overflow-hidden divide-y divide-white/10 max-h-56 overflow-y-auto">
          {results.map((item) => (
            <li key={item.place_id}>
              <button
                type="button"
                onClick={() => {
                  onSelectDestination({
                    name: item.display_name.split(',')[0] || item.display_name,
                    lat: parseFloat(item.lat),
                    lng: parseFloat(item.lon),
                  });
                  setQuery('');
                  setResults([]);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800/80 flex items-start gap-2 transition-colors"
              >
                <MapPin className="h-3.5 w-3.5 text-sky-400 mt-0.5 shrink-0" />
                <span className="line-clamp-2">{item.display_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {destination && (
        <div className="rounded-xl bg-slate-900/60 border border-sky-400/35 px-3 py-2 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-100 truncate">
              {destination.name}
            </div>
            <div className="text-[11px] font-mono text-sky-300">
              {routeDistanceMeters !== null ? formatDistance(routeDistanceMeters) : '--'}
              {' • '}
              {routeEtaSeconds !== null ? `ETA ${formatEta(routeEtaSeconds)}` : '--'}
            </div>
            {routeStats && (
              <div className="text-[10px] font-mono text-emerald-300/90 mt-0.5">
                {routeStats.source === 'direct-fallback'
                  ? 'Direct Fallback'
                  : `${routeStats.nodesCount} Nodes / ${routeStats.visitedCount} Visited / ${routeStats.hazardsAvoided} Hazards Avoided`}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onShowRoute();
              }}
              onPointerDown={stopMapEvents}
              onTouchStart={stopMapEvents}
              className="pointer-events-auto flex items-center gap-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 px-2 py-1 text-[11px] font-semibold text-sky-300 transition-colors"
              title="Show Direction (Preview)"
            >
              <Navigation className="h-3 w-3" />
              <span>Direction</span>
            </button>
            {onStartNavigation && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartNavigation();
                }}
                onPointerDown={stopMapEvents}
                onTouchStart={stopMapEvents}
                className={`pointer-events-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold border transition-colors ${
                  isNavigating
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                }`}
                title="Start Navigation"
              >
                <span>{isNavigating ? 'Navigating' : 'Start'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClearDestination}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 p-1 text-slate-300 transition-colors"
              title="Exit Route"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
