import { useRef, useState } from 'react';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { deleteSiteMedia, uploadSiteMedia } from '../lib/firestoreService';
import { compressImageForWeb, formatFileSize } from '../lib/imageCompressor';
import type { SiteMediaDoc, SiteMediaSlot } from '../lib/types';
import { SafeImage } from './SafeImage';

interface ImageUploadFieldProps {
  slot: SiteMediaSlot;
  label: string;
  hint: string;
  currentMedia?: SiteMediaDoc;
  fallbackSrc: string;
  adminUid: string;
  onUploaded: (doc: SiteMediaDoc) => void;
  onDeleted: (slot: SiteMediaSlot) => void;
  isLogo?: boolean;
  presets?: Array<{ label: string; url: string }>;
  onSelectPreset?: (url: string) => void;
  selectedPresetUrl?: string;
}

export function ImageUploadField({
  slot,
  label,
  hint,
  currentMedia,
  fallbackSrc,
  adminUid,
  onUploaded,
  onDeleted,
  isLogo = false,
  presets,
  onSelectPreset,
  selectedPresetUrl,
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const previewSrc = currentMedia?.dataUrl || fallbackSrc;

  const processFile = async (file: File) => {
    setBusy(true);
    setMessage(null);
    try {
      const compressed = await compressImageForWeb(file, slot);
      const saved = await uploadSiteMedia({
        slot,
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        width: compressed.width,
        height: compressed.height,
        sizeBytes: compressed.compressedBytes,
        adminUid,
      });
      onUploaded(saved);
      const ext = compressed.mimeType === 'image/webp' ? 'WebP' : compressed.mimeType === 'image/png' ? 'PNG' : 'JPEG';
      setMessage({
        kind: 'ok',
        text: `Tersimpan (${compressed.width}×${compressed.height} px · ${formatFileSize(compressed.originalBytes)} → ${formatFileSize(compressed.compressedBytes)} ${ext}${compressed.savingsPercent > 0 ? `, hemat ${compressed.savingsPercent}%` : ''}).`,
      });
    } catch (err) {
      console.error(err);
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah gambar.',
      });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleDelete = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await deleteSiteMedia(slot);
      onDeleted(slot);
      setMessage({
        kind: 'ok',
        text: isLogo
          ? 'Logo gambar dihapus, kembali ke logo teks.'
          : 'Foto unggahan dihapus, kembali ke foto bawaan.',
      });
    } catch (err) {
      console.error(err);
      setMessage({ kind: 'err', text: 'Gagal menghapus gambar.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] rounded-[var(--radius-card)] overflow-hidden flex flex-col">
      {/* Preview Area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`relative overflow-hidden transition-colors ${
          isLogo ? 'h-28 p-4 flex items-center justify-center bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]' : 'aspect-[16/9] bg-[var(--bg-band-dark)]'
        } ${dragging ? 'ring-2 ring-inset ring-[var(--color-brand-accent)]' : ''}`}
      >
        {previewSrc ? (
          isLogo ? (
            <img
              src={previewSrc}
              alt={label}
              className="max-h-16 w-auto max-w-[240px] object-contain"
            />
          ) : (
            <SafeImage
              src={previewSrc}
              alt={label}
              className="w-full h-full object-cover"
              fallbackTitle={label}
            />
          )
        ) : (
          <div className="text-center space-y-1">
            <p className="text-xs font-semibold text-[var(--text-ink-muted)]">
              Belum ada logo gambar (memakai logo teks)
            </p>
            <p className="text-[11px] text-[var(--text-ink-muted)]">
              Seret file PNG / WebP / JPG ke sini
            </p>
          </div>
        )}

        {busy && (
          <div className="absolute inset-0 bg-black/55 text-white flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-xs font-semibold">Mengompresi & menyimpan...</span>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[var(--text-ink)]">{label}</p>
            <p className="text-xs text-[var(--text-ink-muted)]">{hint}</p>
          </div>
          {currentMedia && (
            <span className="text-[11px] font-mono-num text-[var(--text-ink-muted)] shrink-0">
              {formatFileSize(currentMedia.sizeBytes)}
            </span>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {currentMedia ? 'Ganti Gambar' : isLogo ? 'Unggah Logo' : 'Unggah Foto'}
          </button>

          {currentMedia && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--border-hairline)] text-[var(--text-ink-muted)] hover:text-[#B91C1C] hover:border-[#FCA5A5] rounded-[var(--radius-control)] transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isLogo ? 'Hapus Logo' : 'Pakai Bawaan'}
            </button>
          )}
        </div>

        {presets && onSelectPreset && !isLogo && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-medium text-[var(--text-ink-muted)]">
              Atau pilih foto bawaan bengkel:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => {
                const isSelected = !currentMedia && selectedPresetUrl === preset.url;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (currentMedia) {
                        setBusy(true);
                        try {
                          await deleteSiteMedia(slot);
                          onDeleted(slot);
                        } finally {
                          setBusy(false);
                        }
                      }
                      onSelectPreset(preset.url);
                      setMessage({ kind: 'ok', text: `Beralih ke foto bawaan "${preset.label}".` });
                    }}
                    className={`px-2 py-1 text-[11px] font-medium border rounded-[var(--radius-control)] transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--color-brand-accent)] bg-[var(--color-brand-accent-soft)] text-[var(--text-ink)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {message && (
          <p
            className={`text-xs font-medium px-2.5 py-1.5 rounded-[var(--radius-control)] border ${
              message.kind === 'ok'
                ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
            }`}
          >
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
