import { useEffect, useState } from 'react';

interface DemoDropStageProps {
  onComplete: () => void;
  onCancel: () => void;
}

const SAMPLE_FILES = [
  {
    name: 'Photo Database',
    sub: 'Names & albums',
    kind: 'db' as const,
    status: 'Reading index…',
    result: '6 names matched',
  },
  {
    name: 'F00 / T149.ithmb',
    sub: 'Hidden cache',
    kind: 'ithmb' as const,
    status: 'Unwrapping…',
    result: 'QQ截图20121215210001.jpg',
  },
  {
    name: 'F18 / T116.ithmb',
    sub: 'Hidden cache',
    kind: 'ithmb' as const,
    status: 'Unwrapping…',
    result: 'b21c8701a18b87d6.jpg',
  },
  {
    name: 'F27 / T176.ithmb',
    sub: 'Hidden cache',
    kind: 'ithmb' as const,
    status: 'Unwrapping…',
    result: 'summer_2009_rooftop.jpg',
  },
  {
    name: 'F1028_1.ithmb',
    sub: 'Classic raw pixels',
    kind: 'raw' as const,
    status: 'Decoding pixels…',
    result: 'classic_ipod_2007.png',
  },
  {
    name: 'mystery_ipod_2005.ithmb',
    sub: 'Renamed classic',
    kind: 'mystery' as const,
    status: 'Needs model match…',
    result: 'Ready for Helper',
  },
];

export function DemoDropStage({ onComplete, onCancel }: DemoDropStageProps) {
  const [phase, setPhase] = useState<'ready' | 'dropping' | 'developing'>('ready');
  const [decodedCount, setDecodedCount] = useState(0);

  useEffect(() => {
    if (phase !== 'dropping') return;
    const t = window.setTimeout(() => setPhase('developing'), 620);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'developing') return;
    const timers: number[] = [];
    SAMPLE_FILES.forEach((_, index) => {
      timers.push(
        window.setTimeout(() => {
          setDecodedCount(index + 1);
        }, 160 + index * 210)
      );
    });
    timers.push(
      window.setTimeout(() => {
        onComplete();
      }, 160 + SAMPLE_FILES.length * 210 + 420)
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [phase, onComplete]);

  const handleStartProcess = () => {
    if (phase !== 'ready') return;
    setDecodedCount(0);
    setPhase('dropping');
  };

  return (
    <section
      className={`empty-light-table demo-drop-stage phase-${phase}`}
      aria-label="Interactive Demo Sample Folder Preview"
    >
      <div className="demo-stage-header">
        <span className="demo-pill">Demo Mode</span>
        <button type="button" className="aqua-resin-btn" onClick={onCancel}>
          ✕ Back
        </button>
      </div>

      <div className="demo-stage-copy">
        <h1 className="empty-title">
          {phase === 'ready'
            ? 'See how messy iPod cache files become viewable photos'
            : phase === 'dropping'
              ? 'Loading Sample iPod Photo Cache onto the Light Table…'
              : 'Developing your sample iPod photos in browser memory…'}
        </h1>
        <p className="empty-desc">
          {phase === 'ready'
            ? 'Inside an old iPod Photo Cache folder, your pictures are hidden as unreadable .ithmb files. Click below to process this sample folder and watch them come back to life.'
            : 'Reading the Photo Database, unwrapping hidden JPEG caches, and decoding raw classic iPod pixels locally.'}
        </p>
      </div>

      <div className={`demo-folder-card ${phase === 'dropping' ? 'is-dropping' : ''}`}>
        <div className="demo-folder-hero">
          <div className="mac-folder-icon large" aria-hidden="true" />
          <div className="demo-folder-meta">
            <span className="demo-folder-kicker">Sample Folder Ready</span>
            <strong>Sample iPod Photo Cache</strong>
            <span>Photo Database + 7 hidden .ithmb files · 8 photos inside</span>
          </div>
          {phase === 'developing' && (
            <span className="demo-developing-pill">
              {decodedCount}/{SAMPLE_FILES.length} processed
            </span>
          )}
        </div>

        <div className="demo-contents-section">
          <div className="demo-contents-label">
            {phase === 'ready' ? 'What is inside this folder' : 'Decoding files inside'}
          </div>
          <div className="demo-file-grid">
            {SAMPLE_FILES.map((item, idx) => {
              const isDone = phase === 'developing' && idx < decodedCount;
              const isWorking = phase === 'developing' && idx === decodedCount;
              return (
                <div
                  key={item.name}
                  className={`demo-file-chip kind-${item.kind} ${isDone ? 'done' : ''} ${isWorking ? 'working' : ''}`}
                >
                  <div className="demo-file-chip-top">
                    <span className="demo-file-icon" aria-hidden="true">
                      {isDone ? '✓' : item.kind === 'db' ? 'DB' : '.ithmb'}
                    </span>
                    <span className="demo-file-name">{item.name}</span>
                  </div>
                  <div className="demo-file-sub">
                    {isDone ? item.result : isWorking ? item.status : item.sub}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {phase === 'ready' ? (
        <div className="empty-actions">
          <button type="button" className="mac-aqua-primary" onClick={handleStartProcess}>
            <span>Process Sample Folder</span>
          </button>
          <button type="button" className="aqua-resin-btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="demo-progress-track" role="status" aria-live="polite">
          <div
            className="demo-progress-fill"
            style={{
              width:
                phase === 'dropping'
                  ? '14%'
                  : `${Math.min(100, Math.round((decodedCount / SAMPLE_FILES.length) * 100))}%`,
            }}
          />
        </div>
      )}
    </section>
  );
}
