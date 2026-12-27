import { useRef, useState } from 'react';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { compressImageForWeb, formatFileSize } from '../lib/imageCompressor';
import { SafeImage } from './SafeImage';

interface ImageDropFieldProps {
  label: string;
  value: string;
  onChange: (dataUrl: string) => void;
}

export function ImageDropField({ label, value, onChange }: ImageDropFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const processFile = async (file: File) => {
    setBusy(true);
    setMessage(null);
    try {
      const compressed = await compressImageForWeb(file, 'ecuTuning');
      onChange(compressed.dataUrl);
      const ext =
        compressed.mimeType === 'image/webp'
          ? 'WebP'
          : compressed.mimeType === 'image/png'
            ? 'PNG'
            : 'JPEG';
      setMessage({
        kind: 'ok',
        text: `Siap disimpan (${compressed.width}×${compressed.height} px · ${formatFileSize(compressed.originalBytes)} → ${formatFileSize(compressed.compressedBytes)} ${ext}). Klik "Simpan Kartu" untuk menyimpan.`,
      });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses gambar.',
      });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-[var(--text-ink-muted)]">{label}</label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void processFile(file);
        }}
        className={`relative aspect-[16/9] w-full overflow-hidden rounded-[var(--radius-control)] border border-dashed transition-colors ${
          dragging
            ? 'border-[var(--color-brand-accent)] ring-2 ring-[var(--color-brand-accent)] bg-[var(--bg-surface-muted)]'
            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
        }`}
      >
        {value ? (
          <SafeImage
            src={value}
            alt="Pratinjau foto proyek"
            className="w-full h-full object-cover"
            fallbackTitle="Pratinjau foto proyek"
          />
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="w-full h-full flex flex-col items-center justify-center gap-2 text-center px-4 cursor-pointer"
          >
            <Upload className="w-6 h-6 text-[var(--text-ink-muted)]" />
            <span className="text-xs font-semibold text-[var(--text-ink)]">
              Seret &amp; lepas foto ke sini, atau klik untuk pilih
            </span>
            <span className="text-[11px] text-[var(--text-ink-muted)]">
              JPG / PNG / WebP · otomatis dikompresi
            </span>
          </button>
        )}

        {busy && (
          <div className="absolute inset-0 bg-black/55 text-white flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-xs font-semibold">Mengompresi gambar...</span>
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void processFile(file);
        }}
        className="hidden"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] disabled:opacity-60 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {value ? 'Ganti Foto' : 'Unggah Foto'}
        </button>
        {value && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onChange('');
              setMessage(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--border-hairline)] text-[var(--text-ink-muted)] hover:text-[#B91C1C] rounded-[var(--radius-control)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Hapus Foto
          </button>
        )}
      </div>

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
  );
}
