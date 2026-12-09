import { RecoveredPhoto } from '../services/archiveService';

interface FilmStripLightTableProps {
  photos: RecoveredPhoto[];
  viewMode: 'strip' | 'grid';
  hasPhotoDatabase: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onRename: (id: string, nextName: string) => void;
  onInspect: (index: number) => void;
  onSaveSingle: (photo: RecoveredPhoto) => void;
}

const SPROCKET_COUNT = 16;

function SprocketTrack() {
  return (
    <div className="sprocket-track" aria-hidden="true">
      <div className="sprockets">
        {Array.from({ length: SPROCKET_COUNT }, (_, idx) => (
          <span key={idx} className="hole" />
        ))}
      </div>
    </div>
  );
}

function FrameCard({
  photo,
  globalIndex,
  isSelected,
  onToggleSelect,
  onRename,
  onInspect,
  onSaveSingle,
}: {
  photo: RecoveredPhoto;
  globalIndex: number;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  onRename: (id: string, nextName: string) => void;
  onInspect: (index: number) => void;
  onSaveSingle: (photo: RecoveredPhoto) => void;
}) {
  const frameCode = `${String(globalIndex + 1).padStart(2, '0')}A`;
  const resText = photo.width > 0 && photo.height > 0 ? `${photo.width}×${photo.height}` : '';
  const isRenamed = photo.displayName.trim() !== photo.initialDisplayName.trim();

  return (
    <article className={`frame-slot ${isSelected ? 'selected' : ''}`}>
      <div className="frame-rebate-row">
        <label className="frame-check-label">
          <input
            type="checkbox"
            className="frame-checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect(photo.id)}
            aria-label={`Select ${photo.displayName}`}
          />
          <span>{frameCode}</span>
        </label>
        {resText && <span className="frame-dims">{resText}</span>}
      </div>

      <button
        type="button"
        className="frame-thumb"
        onClick={() => onInspect(globalIndex)}
        title="Click to inspect full size"
      >
        <img src={photo.previewUrl} alt={photo.displayName} loading="lazy" />
      </button>

      <div className="frame-action-row">
        <input
          className={`rename-input ${isRenamed ? 'edited' : ''}`}
          value={photo.displayName}
          aria-label={`Rename ${photo.displayName}`}
          title="Click to rename before saving or exporting"
          onChange={(e) => onRename(photo.id, e.target.value)}
        />
        <button
          type="button"
          className="mini-aqua-save"
          onClick={() => onSaveSingle(photo)}
          title="Save this photo"
        >
          Save
        </button>
      </div>
    </article>
  );
}

export function FilmStripLightTable({
  photos,
  viewMode,
  hasPhotoDatabase,
  selectedIds,
  onToggleSelect,
  onRename,
  onInspect,
  onSaveSingle,
}: FilmStripLightTableProps) {
  if (viewMode === 'grid') {
    return (
      <div className="light-table">
        <div className="compact-grid">
          {photos.map((photo, idx) => (
            <FrameCard
              key={photo.id}
              photo={photo}
              globalIndex={idx}
              isSelected={selectedIds.has(photo.id)}
              onToggleSelect={onToggleSelect}
              onRename={onRename}
              onInspect={onInspect}
              onSaveSingle={onSaveSingle}
            />
          ))}
        </div>
      </div>
    );
  }

  // Chunk into authentic 3-frame 35mm film strips
  const strips: Array<{ startIndex: number; items: RecoveredPhoto[] }> = [];
  for (let i = 0; i < photos.length; i += 3) {
    strips.push({ startIndex: i, items: photos.slice(i, i + 3) });
  }

  return (
    <div className="light-table">
      {strips.map((strip, stripIdx) => (
        <div className="film-strip" key={`strip-${stripIdx}`}>
          <SprocketTrack />
          <div className="rebate">
            <span>◀ IPOD PHOTO CACHE</span>
            {strip.items.map((_, offset) => (
              <span key={offset}>{String(strip.startIndex + offset + 1).padStart(2, '0')}A ▸</span>
            ))}
            <span>{hasPhotoDatabase ? 'NAMES RESTORED ▶' : 'RECOVERED ▶'}</span>
          </div>

          <div className="strip-frames">
            {strip.items.map((photo, offset) => (
              <FrameCard
                key={photo.id}
                photo={photo}
                globalIndex={strip.startIndex + offset}
                isSelected={selectedIds.has(photo.id)}
                onToggleSelect={onToggleSelect}
                onRename={onRename}
                onInspect={onInspect}
                onSaveSingle={onSaveSingle}
              />
            ))}
          </div>

          <SprocketTrack />
        </div>
      ))}
    </div>
  );
}
