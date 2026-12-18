import {
  Map as MapIcon,
  Navigation,
  Radio,
  RefreshCw,
  Settings,
  ShieldAlert,
  TrafficCone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { hardReloadApp } from '../utils/hardReload';

export type AppTab = 'map' | 'zones' | 'route' | 'signal' | 'settings';
export type NodeMode = 'VEHICLE' | 'EMERGENCY' | 'SIGNAL' | 'SIGN';

interface AppNavbarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  nodeMode: NodeMode;
  connected: boolean;
  totalNodes: number;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRoleLogin?: () => void;
}

const TABS: { id: AppTab; label: string; icon: typeof MapIcon }[] = [
  { id: 'map', label: 'Live Map', icon: MapIcon },
  { id: 'zones', label: 'Zones & Alerts', icon: ShieldAlert },
  { id: 'route', label: 'Route', icon: Navigation },
  { id: 'signal', label: 'Signal / Sign', icon: TrafficCone },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppNavbar({
  activeTab,
  onSelectTab,
  nodeMode,
  connected,
  totalNodes,
  muted,
  onToggleMute,
  onOpenRoleLogin,
}: AppNavbarProps) {
  const modeBadgeClass =
    nodeMode === 'EMERGENCY'
      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
      : nodeMode === 'SIGNAL'
      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
      : nodeMode === 'SIGN'
      ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
      : 'bg-sky-500/20 text-sky-300 border-sky-500/40';

  return (
    <header className="shrink-0 z-30 border-b border-white/15 bg-slate-900/55 backdrop-blur-xl shadow-lg px-3 py-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-sky-500/15 text-sky-400 shrink-0">
            <Radio className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight truncate">
              Vehicle Detection and Accident Prevention
            </h1>
          </div>
          <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${modeBadgeClass}`}>
            {nodeMode}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full border ${
              connected
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400'}`} />
            {connected ? `${totalNodes}` : 'Off'}
          </span>

          <button
            type="button"
            onClick={onToggleMute}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              muted
                ? 'bg-slate-800 text-slate-400 border-slate-700'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            }`}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{muted ? 'Muted' : 'Voice'}</span>
          </button>

          {onOpenRoleLogin && (
            <button
              type="button"
              onClick={onOpenRoleLogin}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 transition"
            >
              <span>Role Login</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => hardReloadApp(false)}
            title="Clear caches & reload"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reload</span>
          </button>
        </div>
      </div>

      <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border ${
                active
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-slate-800/70 text-slate-300 border-slate-700/70 hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
