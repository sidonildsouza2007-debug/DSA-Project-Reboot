import { Component, ErrorInfo, ReactNode } from 'react';
import { hardReloadApp } from '../utils/hardReload';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-slate-900/60 backdrop-blur-xl border border-rose-400/35 p-6 space-y-4 shadow-2xl">
            <h1 className="text-lg font-bold text-rose-400">
              Vehicle Detection and Accident Prevention
            </h1>
            <p className="text-xs text-slate-300">
              A startup or rendering error occurred: <span className="font-mono text-rose-300">{this.state.errorMessage}</span>
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => hardReloadApp(false)}
                className="flex-1 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs py-2.5 px-3 transition"
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={() => hardReloadApp(true)}
                className="flex-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 font-semibold text-xs py-2.5 px-3 transition"
              >
                Reset Data &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
