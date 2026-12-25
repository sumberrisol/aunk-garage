import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: 'light' | 'dark' | 'auto';
          language?: string;
          size?: 'normal' | 'compact' | 'flexible';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => void;
          'timeout-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const FALLBACK_TEST_SITE_KEY = '1x00000000000000000000AA';

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`
    );
    if (existing) {
      if (window.turnstile) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          turnstileScriptPromise = null;
          reject(new Error('Gagal memuat skrip Cloudflare Turnstile.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener(
      'error',
      () => {
        turnstileScriptPromise = null;
        script.remove();
        reject(new Error('Gagal memuat skrip Cloudflare Turnstile.'));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export type TurnstileMode = 'live' | 'test' | 'misconfigured';

interface TurnstileWidgetProps {
  onTokenChange: (token: string) => void;
  onModeDetected?: (mode: TurnstileMode) => void;
  resetKey?: number;
  action?: string;
}

export function TurnstileWidget({
  onTokenChange,
  onModeDetected,
  resetKey = 0,
  action = 'booking_submit',
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const onModeDetectedRef = useRef(onModeDetected);

  const [siteKey, setSiteKey] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    onModeDetectedRef.current = onModeDetected;
  }, [onModeDetected]);

  // Fetch active Turnstile public config from server (falls back gracefully if unavailable)
  useEffect(() => {
    let active = true;
    const envSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();

    fetch('/api/turnstile/config')
      .then((res) => {
        if (!res.ok) throw new Error('config fetch failed');
        return res.json() as Promise<{
          siteKey?: string;
          mode?: TurnstileMode;
        }>;
      })
      .then((data) => {
        if (!active) return;
        if (data.mode) onModeDetectedRef.current?.(data.mode);
        if (data.mode === 'misconfigured') {
          setSiteKey('');
          setLoading(false);
          setLoadError('Konfigurasi Turnstile belum lengkap di server.');
          return;
        }
        const resolvedKey = (data.siteKey || envSiteKey || FALLBACK_TEST_SITE_KEY).trim();
        setSiteKey(resolvedKey);
      })
      .catch(() => {
        if (!active) return;
        setSiteKey(envSiteKey || FALLBACK_TEST_SITE_KEY);
        onModeDetectedRef.current?.(envSiteKey ? 'live' : 'test');
      });

    return () => {
      active = false;
    };
  }, [retryCount]);

  // Render widget once siteKey and Turnstile script are ready
  useEffect(() => {
    if (!siteKey) return;
    let active = true;
    setLoading(true);
    setLoadError('');

    loadTurnstileScript()
      .then(() => {
        if (!active || !containerRef.current || !window.turnstile) return;

        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // Ignore already removed widget
          }
          widgetIdRef.current = null;
        }

        const id = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: 'light',
          language: 'id',
          size: 'normal',
          callback: (token: string) => {
            onTokenChangeRef.current(token);
            setLoadError('');
          },
          'expired-callback': () => {
            onTokenChangeRef.current('');
          },
          'timeout-callback': () => {
            onTokenChangeRef.current('');
          },
          'error-callback': () => {
            onTokenChangeRef.current('');
            setLoadError('Verifikasi keamanan gagal dimuat. Silakan muat ulang.');
          },
        });
        widgetIdRef.current = id;
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        onTokenChangeRef.current('');
        setLoadError('Tidak dapat memuat verifikasi Cloudflare Turnstile. Periksa koneksi atau pemblokir iklan.');
      });

    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, retryCount]);

  // Reset single-use token whenever parent increments resetKey
  useEffect(() => {
    if (resetKey === 0) return;
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors
      }
    }
  }, [resetKey]);

  return (
    <div className="space-y-2">
      <div className="min-h-[65px] flex items-center">
        {loading && !loadError && (
          <p className="text-xs text-[#52524E]">Memuat verifikasi keamanan...</p>
        )}
        <div ref={containerRef} className={loading && !loadError ? 'hidden' : 'block'} />
      </div>
      {loadError && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#B91C1C]">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
            className="inline-flex items-center gap-1 font-semibold underline hover:text-[#991B1B] cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Muat ulang
          </button>
        </div>
      )}
    </div>
  );
}
