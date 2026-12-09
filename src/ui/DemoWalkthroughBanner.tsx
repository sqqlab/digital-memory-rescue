import { useEffect, useRef, useState } from 'react';

interface DemoWalkthroughBannerProps {
  hasMysteryFile: boolean;
  onOpenMysteryHelper: () => void;
  onExitDemo: () => void;
}

export function DemoWalkthroughBanner({
  hasMysteryFile,
  onOpenMysteryHelper,
  onExitDemo,
}: DemoWalkthroughBannerProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const popoverWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (popoverWrapRef.current && target && !popoverWrapRef.current.contains(target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const ideas = [
    {
      title: 'Filter by album',
      desc: 'Click an album like "iTunes Photo" or "Classic 2007 Pack" in the left sidebar.',
    },
    {
      title: 'Rename a messy filename',
      desc: 'Click any name below a frame to fix unreadable IDs like b21c8701a18b87d6.',
    },
    {
      title: 'Inspect a photo up close',
      desc: 'Click any photo to zoom in and step through frames with ← / → keys.',
    },
    {
      title: 'Rescue a renamed classic file',
      desc: hasMysteryFile
        ? 'Open mystery_ipod_2005.ithmb in the Classic Photo Helper to preview and add its 2 hidden photos.'
        : 'Both hidden photos from mystery_ipod_2005.ithmb are now on your Light Table.',
      actionLabel: hasMysteryFile ? 'Open Helper…' : undefined,
      onAction: hasMysteryFile
        ? () => {
            setMenuOpen(false);
            onOpenMysteryHelper();
          }
        : undefined,
    },
    {
      title: 'Choose format & save locally',
      desc: 'Switch between Original, JPG, or PNG, check a few frames, or export the whole roll as a ZIP.',
    },
  ];

  return (
    <section className="demo-banner slim" aria-label="Demo Mode Bar">
      <div className="demo-banner-top">
        <div className="demo-title-group">
          <span className="demo-pill">Demo Mode</span>
          <span className="demo-sub">
            Exploring a sample iPod archive decoded right in your browser.
          </span>
        </div>

        <div className="demo-banner-actions">
          <div className="demo-popover-wrap" ref={popoverWrapRef}>
            <button
              type="button"
              className={`aqua-resin-btn demo-ideas-btn ${menuOpen ? 'open' : ''}`}
              aria-haspopup="true"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              Things to try {menuOpen ? '▴' : '▾'}
            </button>

            {menuOpen && (
              <div className="demo-ideas-popover" role="region" aria-label="Things you can try">
                <div className="demo-ideas-head">
                  <strong>Things you can try</strong>
                  <span>Jump in anywhere, in any order</span>
                </div>
                <ul className="demo-ideas-list">
                  {ideas.map((item) => (
                    <li key={item.title} className="demo-idea-item">
                      <span className="demo-idea-dot" aria-hidden="true" />
                      <div>
                        <strong>{item.title}</strong>
                        <p>{item.desc}</p>
                        {item.actionLabel && item.onAction && (
                          <button
                            type="button"
                            className="demo-inline-action"
                            onClick={item.onAction}
                          >
                            {item.actionLabel}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <button type="button" className="aqua-resin-btn demo-exit-btn" onClick={onExitDemo}>
            ✕ Exit Demo
          </button>
        </div>
      </div>
    </section>
  );
}
