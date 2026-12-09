import { useEffect, useMemo, useRef, useState } from 'react';
import { RawPixelEncoding, suggestClassicPresetsForSize } from '../core/formats';
import { decodeManualRawFrame } from '../core/ithmbDecoder';
import { UnrecognizedRawFile } from '../services/archiveService';

interface ManualTuningLabModalProps {
  file: UnrecognizedRawFile;
  onClose: () => void;
  onRecover: (params: {
    file: UnrecognizedRawFile;
    width: number;
    height: number;
    encoding: RawPixelEncoding;
    byteOffset: number;
  }) => Promise<void>;
}

const COLOR_STYLE_OPTIONS: Array<{ value: RawPixelEncoding; label: string; hint: string }> = [
  { value: 'rgb565le', label: 'Standard iPod Color', hint: 'most iPod Video, Classic, and Nano' },
  { value: 'rgb565be', label: 'Early iPod Photo Color', hint: '2004-2005 iPod Photo' },
  { value: 'uyvy', label: 'iPod TV-Out Color', hint: '720×480 TV output' },
  { value: 'rgba8888', label: '32-bit Full Color', hint: 'rare uncompressed format' },
];

export function ManualTuningLabModal({ file, onClose, onRecover }: ManualTuningLabModalProps) {
  const presets = useMemo(
    () => suggestClassicPresetsForSize(file.bytes.byteLength),
    [file.bytes.byteLength]
  );
  const initialPreset = presets[0] ?? {
    width: 220,
    height: 176,
    encoding: 'rgb565le' as RawPixelEncoding,
    exactDivisor: false,
  };

  const [width, setWidth] = useState<number>(initialPreset.width);
  const [height, setHeight] = useState<number>(initialPreset.height);
  const [encoding, setEncoding] = useState<RawPixelEncoding>(initialPreset.encoding);
  const [byteOffset, setByteOffset] = useState<number>(0);
  const [frameIndex, setFrameIndex] = useState<number>(0);
  const [showManualFineTune, setShowManualFineTune] = useState<boolean>(!initialPreset.exactDivisor);
  const [isRecovering, setIsRecovering] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const preview = useMemo(
    () =>
      decodeManualRawFrame(file.bytes, {
        width,
        height,
        encoding,
        byteOffset,
        frameIndex,
      }),
    [file.bytes, width, height, encoding, byteOffset, frameIndex]
  );

  // Paint decoded RGBA buffer straight onto the live inspection canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const copy = new Uint8ClampedArray(preview.rgba.length);
    copy.set(preview.rgba);
    ctx.putImageData(new ImageData(copy, width, height), 0, 0);
  }, [preview, width, height]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const totalFrames = preview?.totalFrames ?? 0;
  const clampedFrame = preview?.clampedFrameIndex ?? 0;

  const handleApplyPreset = (p: { width: number; height: number; encoding: RawPixelEncoding }) => {
    setWidth(p.width);
    setHeight(p.height);
    setEncoding(p.encoding);
    setByteOffset(0);
    setFrameIndex(0);
  };

  const handleRecoverClick = async () => {
    if (totalFrames <= 0 || isRecovering) return;
    setIsRecovering(true);
    try {
      await onRecover({ file, width, height, encoding, byteOffset });
    } finally {
      setIsRecovering(false);
    }
  };

  const recoverLabel = isRecovering
    ? 'Recovering…'
    : `Recover ${totalFrames} Photo${totalFrames === 1 ? '' : 's'}`;

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tuning-lab-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tuning-lab-window">
        <div className="lightbox-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
            <span className="lab-pill">Classic Photo Helper</span>
            <strong id="tuning-lab-title" className="lab-filename">
              {file.fileName}
            </strong>
            <span className="lab-filesize">{(file.bytes.byteLength / 1024).toFixed(1)} KB</span>
          </div>
          <button type="button" className="aqua-resin-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        <div className="lab-intro-bar">
          <p>
            This older iPod file doesn&apos;t list its photo size inside. We&apos;ve picked the
            closest match - if the preview looks clear, click{' '}
            <strong>{totalFrames > 0 ? recoverLabel : 'Recover Photos'}</strong>. If it looks
            scrambled, try another iPod model below.
          </p>
        </div>

        <div className="lab-body">
          {/* Left: Live pixel preview canvas */}
          <div className="lab-preview-pane">
            <div className="lab-canvas-stage">
              <canvas ref={canvasRef} className="lab-canvas" aria-label="Live photo preview" />
            </div>

            <div className="lab-preview-bar">
              <span>
                {totalFrames > 0
                  ? `Photo ${clampedFrame + 1} of ${totalFrames} · ${width}×${height}`
                  : 'Adjust width or height so at least 1 photo fits'}
              </span>
              {totalFrames > 1 && (
                <div className="lab-frame-stepper">
                  <button
                    type="button"
                    className="aqua-resin-btn"
                    style={{ padding: '3px 10px', fontSize: 11 }}
                    disabled={clampedFrame <= 0}
                    onClick={() => setFrameIndex((i) => Math.max(0, i - 1))}
                  >
                    ‹ Prev
                  </button>
                  <button
                    type="button"
                    className="aqua-resin-btn"
                    style={{ padding: '3px 10px', fontSize: 11 }}
                    disabled={clampedFrame >= totalFrames - 1}
                    onClick={() => setFrameIndex((i) => Math.min(totalFrames - 1, i + 1))}
                  >
                    Next ›
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: Step 1 presets + collapsed Step 2 fine-tuning */}
          <div className="lab-controls-pane">
            <div className="lab-section">
              <div className="lab-section-title">1. Match Your iPod Model</div>
              <p className="lab-hint">
                Options marked <strong>Best match</strong> fit this file size cleanly. Click any
                model to preview it immediately.
              </p>
              <div className="lab-preset-list">
                {presets.slice(0, 7).map((preset) => {
                  const isActive =
                    width === preset.width &&
                    height === preset.height &&
                    encoding === preset.encoding &&
                    byteOffset === 0;
                  const countText = `${preset.frameCount} ${preset.frameCount === 1 ? 'photo' : 'photos'}`;
                  return (
                    <button
                      key={`${preset.width}x${preset.height}-${preset.encoding}`}
                      type="button"
                      className={`lab-preset-btn ${isActive ? 'active' : ''}`}
                      onClick={() => handleApplyPreset(preset)}
                    >
                      <span className="lab-preset-name">{preset.label}</span>
                      <span className="lab-preset-meta">
                        {preset.exactDivisor ? (
                          <span className="lab-exact-tag">Best match · {countText}</span>
                        ) : (
                          <span>{countText}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lab-section lab-disclosure-section">
              <button
                type="button"
                className="lab-disclosure-btn"
                aria-expanded={showManualFineTune}
                onClick={() => setShowManualFineTune((v) => !v)}
              >
                <span>{showManualFineTune ? '▾' : '▸'}</span>
                <span>Still looks scrambled? Fine-tune manually</span>
              </button>

              {showManualFineTune && (
                <div className="lab-manual-panel">
                  <div className="lab-field-grid">
                    <label className="lab-field">
                      <span>Photo width (px)</span>
                      <input
                        type="number"
                        min={16}
                        max={1280}
                        step={2}
                        value={width}
                        onChange={(e) =>
                          setWidth(Math.max(16, Math.min(1280, Number(e.target.value) || 16)))
                        }
                      />
                    </label>
                    <label className="lab-field">
                      <span>Photo height (px)</span>
                      <input
                        type="number"
                        min={16}
                        max={1280}
                        step={2}
                        value={height}
                        onChange={(e) =>
                          setHeight(Math.max(16, Math.min(1280, Number(e.target.value) || 16)))
                        }
                      />
                    </label>
                  </div>

                  <label className="lab-slider-field">
                    <div className="lab-slider-head">
                      <span>Adjust width - drag if lines slant diagonally</span>
                      <strong>{width}px</strong>
                    </div>
                    <input
                      type="range"
                      min={32}
                      max={720}
                      step={2}
                      value={Math.min(720, width)}
                      onChange={(e) => setWidth(Number(e.target.value))}
                    />
                  </label>

                  <label className="lab-field">
                    <span>Color style - switch if colors look neon or inverted</span>
                    <select
                      value={encoding}
                      onChange={(e) => setEncoding(e.target.value as RawPixelEncoding)}
                    >
                      {COLOR_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.hint})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="lab-slider-field">
                    <div className="lab-slider-head">
                      <span>Image start shift - slide if photo wraps sideways</span>
                      <strong>{byteOffset} B</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.min(4096, Math.max(0, file.bytes.byteLength - 4))}
                      step={2}
                      value={byteOffset}
                      onChange={(e) => setByteOffset(Number(e.target.value))}
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lightbox-footer">
          <span style={{ fontFamily: 'var(--font-sans)', fontSize: 12 }}>
            {totalFrames > 1
              ? 'Looks clear? Use Next › to check the other photos, then click Recover.'
              : 'Looks clear? Click Recover to add this photo to your Light Table.'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="aqua-resin-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="mac-aqua-primary"
              disabled={totalFrames <= 0 || isRecovering}
              onClick={() => void handleRecoverClick()}
            >
              <span>{recoverLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
