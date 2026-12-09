import { useEffect } from 'react';
import { ExportFormat, RecoveredPhoto, resolveTargetFormat } from '../services/archiveService';

interface LightboxModalProps {
  photos: RecoveredPhoto[];
  activeIndex: number;
  exportFormat: ExportFormat;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onRename: (id: string, nextName: string) => void;
  onDownload: (photo: RecoveredPhoto) => void;
}

export function LightboxModal({
  photos,
  activeIndex,
  exportFormat,
  onClose,
  onNavigate,
  onRename,
  onDownload,
}: LightboxModalProps) {
  const photo = photos[activeIndex];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Do not hijack left/right arrows while user is actively typing in the rename box
      const activeTag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (activeTag === 'input' || activeTag === 'textarea') return;
      if (e.key === 'ArrowLeft' && activeIndex > 0) onNavigate(activeIndex - 1);
      if (e.key === 'ArrowRight' && activeIndex < photos.length - 1) onNavigate(activeIndex + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, photos.length, onClose, onNavigate]);

  if (!photo) return null;

  const { ext } = resolveTargetFormat(photo, exportFormat);

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${photo.displayName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lightbox-window">
        <div className="lightbox-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#396675', whiteSpace: 'nowrap' }}>
              Frame {activeIndex + 1} / {photos.length}
            </span>
            <input
              className="lightbox-name-input"
              value={photo.displayName}
              aria-label="Edit photo name before saving"
              onChange={(e) => onRename(photo.id, e.target.value)}
            />
          </div>
          <button type="button" className="aqua-resin-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        <div className="lightbox-stage">
          {activeIndex > 0 && (
            <button
              type="button"
              className="lb-nav-btn prev"
              aria-label="Previous photo"
              onClick={() => onNavigate(activeIndex - 1)}
            >
              ‹
            </button>
          )}

          <img src={photo.previewUrl} alt={photo.displayName} />

          {activeIndex < photos.length - 1 && (
            <button
              type="button"
              className="lb-nav-btn next"
              aria-label="Next photo"
              onClick={() => onNavigate(activeIndex + 1)}
            >
              ›
            </button>
          )}
        </div>

        <div className="lightbox-footer">
          <div>
            <span>{photo.sourceRelativePath}</span>
            <span> · Source: {photo.formatLabel}</span>
            {photo.width > 0 && photo.height > 0 && (
              <span>
                {' '}
                · {photo.width}×{photo.height}
              </span>
            )}
            {photo.albumNames.length > 0 && <span> · Albums: {photo.albumNames.join(', ')}</span>}
          </div>
          <button type="button" className="mac-aqua-primary" onClick={() => onDownload(photo)}>
            <span>↓ Save as .{ext.toUpperCase()}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
