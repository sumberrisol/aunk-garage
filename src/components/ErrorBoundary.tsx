import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Terjadi kesalahan pada aplikasi.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Maaf, terjadi gangguan saat memuat halaman ini.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) friendly = `Akses data terkendala: ${parsed.error}`;
      } catch {
        friendly = this.state.message;
      }

      return (
        <div className="min-h-screen bg-[#F6F6F4] text-[#141413] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E0DFD9] rounded-lg p-8 space-y-4">
            <div className="flex items-center gap-3 text-[#B91C1C]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="text-lg font-semibold">Terjadi Kendala</h1>
            </div>
            <p className="text-sm text-[#52524E] leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#141413] text-white rounded-md hover:bg-[#2A2A27] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
