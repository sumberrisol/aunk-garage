import { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { Check, ExternalLink, MapPin, Share2, X } from 'lucide-react';
import type { WorkshopSettings } from '../lib/types';

interface WorkshopMapModalProps {
  open: boolean;
  brandName: string;
  settings: WorkshopSettings;
  onClose: () => void;
}

export function parseWorkshopCoordinates(
  settings: Pick<WorkshopSettings, 'mapLat' | 'mapLng'>
): { lat: number; lng: number } | null {
  const latStr = (settings.mapLat || '').trim();
  const lngStr = (settings.mapLng || '').trim();
  if (!latStr || !lngStr) return null;
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

export function buildGoogleMapsShareUrl(
  settings: Pick<WorkshopSettings, 'mapLat' | 'mapLng' | 'address' | 'city'>
): string {
  const coords = parseWorkshopCoordinates(settings);
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
  }
  const fullAddress = `${settings.address}, ${settings.city}`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`;
}

function WorkshopMarker({
  position,
  brandName,
  address,
  city,
}: {
  position: { lat: number; lng: number };
  brandName: string;
  address: string;
  city: string;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(true);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={brandName}
        onClick={() => setInfoOpen(true)}
      >
        <Pin background="#C2410C" borderColor="#7C2D12" glyphColor="#FFFFFF" />
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="text-[#141413] space-y-1 p-0.5">
            <p className="text-sm font-bold leading-snug">{brandName}</p>
            <p className="text-xs text-[#52524E] leading-relaxed">
              {address}, {city}
            </p>
            <p className="text-[11px] font-mono-num text-[#787770]">
              {position.lat.toFixed(6)}, {position.lng.toFixed(6)}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function WorkshopMapModal({
  open,
  brandName,
  settings,
  onClose,
}: WorkshopMapModalProps) {
  const [shareFeedback, setShareFeedback] = useState('');
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  useEffect(() => {
    if (!open) return;
    setShareFeedback('');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const coords = parseWorkshopCoordinates(settings);
  const mapsUrl = buildGoogleMapsShareUrl(settings);
  const shareText = `Lokasi ${brandName}: ${settings.address}, ${settings.city}`;

  const handleShare = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `Lokasi ${brandName}`,
          text: shareText,
          url: mapsUrl,
        });
        setShareFeedback('Link lokasi dibagikan.');
        return;
      }
    } catch {
      // User dismissed share sheet or share API failed — fall through to clipboard copy
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(mapsUrl);
        setShareFeedback('Link Google Maps disalin.');
        return;
      }
    } catch {
      // Fallback error message below
    }
    setShareFeedback('Gunakan tombol Buka di Google Maps untuk menyalin link.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workshop-map-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] shrink-0">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[var(--color-brand-accent)] shrink-0" />
              <h2 id="workshop-map-modal-title" className="text-base sm:text-lg font-bold truncate">
                Lokasi {brandName}
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-ink-muted)] leading-snug">
              {settings.address}, {settings.city}
              {coords && (
                <span className="ml-2 font-mono-num text-xs opacity-80">
                  ({coords.lat.toFixed(6)}, {coords.lng.toFixed(6)})
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peta"
            className="inline-flex items-center justify-center w-8 h-8 rounded-[var(--radius-control)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Map Canvas */}
        <div className="relative w-full h-[340px] sm:h-[420px] bg-[var(--bg-surface-muted)] shrink-0">
          {coords && apiKey ? (
            <APIProvider apiKey={apiKey} libraries={['marker']} language="id" region="ID">
              <Map
                mapId="DEMO_MAP_ID"
                defaultCenter={coords}
                defaultZoom={16}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="w-full h-full"
              >
                <WorkshopMarker
                  position={coords}
                  brandName={brandName}
                  address={settings.address}
                  city={settings.city}
                />
              </Map>
            </APIProvider>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
              <MapPin className="w-8 h-8 text-[var(--color-brand-accent)]" />
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-bold text-[var(--text-ink)]">
                  {coords
                    ? 'Peta interaktif sedang tidak tersedia'
                    : 'Koordinat lokasi belum diatur'}
                </p>
                <p className="text-xs text-[var(--text-ink-muted)] leading-relaxed">
                  {coords
                    ? 'Anda tetap dapat membuka lokasi langsung di aplikasi atau situs Google Maps.'
                    : 'Admin dapat mengisi Latitude & Longitude di Panel Admin → Status & Jam Bengkel agar pin peta tampil tepat di sini.'}
                </p>
              </div>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors"
              >
                Buka di Google Maps
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Footer with Share & Close */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors cursor-pointer"
            >
              {shareFeedback.includes('disalin') || shareFeedback.includes('dibagikan') ? (
                <Check className="w-4 h-4" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              Share
            </button>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors"
            >
              Buka Google Maps
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {shareFeedback && (
              <span className="text-xs font-medium text-[#166534]">{shareFeedback}</span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors cursor-pointer ml-auto"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
