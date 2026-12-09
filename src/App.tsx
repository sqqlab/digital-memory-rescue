import { DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArchiveDiagnostics,
  ExportFormat,
  IntakeFileEntry,
  RecoveredPhoto,
  UnrecognizedRawFile,
  dataTransferToIntakeEntries,
  downloadArchiveZip,
  downloadSinglePhoto,
  filesToIntakeEntries,
  processIntakeEntries,
  recoverManualRawFile,
  resolveExportFilename,
  resolveTargetFormat,
  revokeArchiveUrls,
} from './services/archiveService';
import { RawPixelEncoding } from './core/formats';
import { planZipExport } from './core/exportPlanner';
import { createDemoArchiveEntries } from './services/demoFixtureService';
import { FilmStripLightTable } from './ui/FilmStripLightTable';
import { LightboxModal } from './ui/LightboxModal';
import { DemoWalkthroughBanner } from './ui/DemoWalkthroughBanner';
import { DemoDropStage } from './ui/DemoDropStage';
import { ManualTuningLabModal } from './ui/ManualTuningLabModal';

type PendingReplaceAction =
  | { type: 'folder' }
  | { type: 'files' }
  | { type: 'clear' }
  | { type: 'drop'; entries: IntakeFileEntry[] };

export function App() {
  const [photos, setPhotos] = useState<RecoveredPhoto[]>([]);
  const [albums, setAlbums] = useState<string[]>([]);
  const [unrecognizedRawFiles, setUnrecognizedRawFiles] = useState<UnrecognizedRawFile[]>([]);
  const [activeLabFile, setActiveLabFile] = useState<UnrecognizedRawFile | null>(null);
  const [diagnostics, setDiagnostics] = useState<ArchiveDiagnostics | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'strip' | 'grid'>('strip');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('original');
  const [organizeByAlbum, setOrganizeByAlbum] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Empty-state helper guide & Roll Summary technical details toggles
  const [showUploadGuide, setShowUploadGuide] = useState(true);
  const [showTechDetails, setShowTechDetails] = useState(false);

  // Toolbar dropdown menus (+ Open… and Format:)
  const [openMenuVisible, setOpenMenuVisible] = useState(false);
  const [formatMenuVisible, setFormatMenuVisible] = useState(false);

  // Option A Smart Guardrail state (tracks whether the current real roll was exported since last change)
  const [hasExportedRoll, setHasExportedRoll] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingReplaceAction | null>(null);

  // Interactive Demo Mode (ADR-004)
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [showDemoDropStage, setShowDemoDropStage] = useState(false);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const photosRef = useRef<RecoveredPhoto[]>([]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    return () => {
      revokeArchiveUrls(photosRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Close toolbar popovers on outside click or Escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.toolbar-popover-wrap')) {
        setOpenMenuVisible(false);
        setFormatMenuVisible(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuVisible(false);
        setFormatMenuVisible(false);
        setPendingAction(null);
      }
    };
    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const loadEntries = useCallback(
    async (entries: IntakeFileEntry[], opts: { demo: boolean; label?: string }) => {
      setIsLoading(true);
      try {
        const result = await processIntakeEntries(entries, opts.label);
        revokeArchiveUrls(photosRef.current);
        setPhotos(result.photos);
        setAlbums(result.albums);
        setUnrecognizedRawFiles(result.unrecognizedRawFiles);
        setActiveLabFile(
          result.photos.length === 0 && result.unrecognizedRawFiles.length === 1
            ? result.unrecognizedRawFiles[0]
            : null
        );
        setDiagnostics(result.diagnostics);
        setSelectedAlbum('ALL');
        setOrganizeByAlbum(false);
        setSelectedIds(new Set());
        setLightboxIndex(null);
        setShowTechDetails(false);
        setHasExportedRoll(false);
        setPendingAction(null);
        setShowDemoDropStage(false);
        setIsDemoMode(opts.demo);
        if (opts.demo) {
          showToast('Sample iPod photos recovered - explore freely or open Things to try');
        } else if (result.photos.length > 0) {
          const extraRawNote =
            result.unrecognizedRawFiles.length > 0
              ? ` · ${result.unrecognizedRawFiles.length} classic file${result.unrecognizedRawFiles.length === 1 ? '' : 's'} ready for Classic Photo Helper`
              : '';
          showToast(
            `Recovered ${result.photos.length} photo${result.photos.length === 1 ? '' : 's'}${extraRawNote}`
          );
        } else if (result.unrecognizedRawFiles.length > 0) {
          showToast('Opened Classic Photo Helper for older raw .ithmb file');
        } else {
          showToast('No decodable .ithmb photos found in selection');
        }
      } catch (err) {
        showToast(`Could not read files: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setIsLoading(false);
      }
    },
    [showToast]
  );

  const handleEnterDemo = () => {
    setShowDemoDropStage(true);
  };

  const handleCompleteDemoDrop = useCallback(async () => {
    setIsLoading(true);
    try {
      const demoEntries = await createDemoArchiveEntries();
      await loadEntries(demoEntries, { demo: true, label: 'Sample iPod Photo Cache/' });
    } catch (err) {
      setIsLoading(false);
      setShowDemoDropStage(false);
      showToast(`Could not load Demo Mode: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [loadEntries, showToast]);

  const resetTable = useCallback(
    (toastText: string) => {
      revokeArchiveUrls(photosRef.current);
      setPhotos([]);
      setAlbums([]);
      setUnrecognizedRawFiles([]);
      setActiveLabFile(null);
      setDiagnostics(null);
      setSelectedAlbum('ALL');
      setOrganizeByAlbum(false);
      setSelectedIds(new Set());
      setLightboxIndex(null);
      setHasExportedRoll(false);
      setPendingAction(null);
      setShowDemoDropStage(false);
      setIsDemoMode(false);
      showToast(toastText);
    },
    [showToast]
  );

  const handleExitDemo = () => {
    resetTable('Exited Demo Mode - ready for your own iPod files');
  };

  const handleManualRecover = async (params: {
    file: UnrecognizedRawFile;
    width: number;
    height: number;
    encoding: RawPixelEncoding;
    byteOffset: number;
  }) => {
    try {
      const recovered = await recoverManualRawFile(params);
      setPhotos((prev) => [...prev, ...recovered]);
      setUnrecognizedRawFiles((prev) => prev.filter((f) => f.id !== params.file.id));
      setDiagnostics((prev) => {
        if (!prev) {
          return {
            sourceLabel: params.file.fileName,
            hasPhotoDatabase: false,
            dbImageRecordCount: 0,
            dbAlbumCount: 0,
            ithmbFileCount: 1,
            jfifCount: 0,
            classicRawCount: recovered.length,
            elapsedMs: 1,
            warnings: [],
          };
        }
        return {
          ...prev,
          classicRawCount: prev.classicRawCount + recovered.length,
        };
      });
      setActiveLabFile(null);
      setHasExportedRoll(false);
      showToast(
        `Recovered ${recovered.length} photo${recovered.length === 1 ? '' : 's'} from ${params.file.fileName}`
      );
    } catch (err) {
      showToast(`Manual recovery failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // Option A Smart Guardrail: only interrupt when real (non-demo) photos haven't been exported yet
  const needsReplaceGuardrail = photos.length > 0 && !isDemoMode && !hasExportedRoll;

  const executePendingAction = useCallback(
    async (action: PendingReplaceAction) => {
      setPendingAction(null);
      setOpenMenuVisible(false);
      if (action.type === 'folder') {
        folderInputRef.current?.click();
      } else if (action.type === 'files') {
        filesInputRef.current?.click();
      } else if (action.type === 'clear') {
        resetTable('Light table cleared');
      } else if (action.type === 'drop') {
        await loadEntries(action.entries, { demo: false });
      }
    },
    [loadEntries, resetTable]
  );

  const requestReplaceAction = (action: PendingReplaceAction) => {
    setOpenMenuVisible(false);
    if (needsReplaceGuardrail) {
      setPendingAction(action);
      return;
    }
    void executePendingAction(action);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const entries = await dataTransferToIntakeEntries(e.dataTransfer);
    if (entries.length > 0) {
      requestReplaceAction({ type: 'drop', entries });
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  };

  const handleSelectAlbum = (album: string) => {
    setSelectedAlbum(album);
    setLightboxIndex(null);
    setSelectedIds(new Set());
  };

  const handleRename = (id: string, nextName: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, displayName: nextName } : p)));
    // Editing a name after exporting marks the roll as having unsaved edits again
    if (!isDemoMode) {
      setHasExportedRoll(false);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleInspect = (index: number) => {
    setLightboxIndex(index);
  };

  const visiblePhotos = useMemo(() => {
    if (selectedAlbum === 'ALL') return photos;
    return photos.filter((p) => p.albumNames.includes(selectedAlbum));
  }, [photos, selectedAlbum]);

  const selectedVisiblePhotos = useMemo(
    () => visiblePhotos.filter((p) => selectedIds.has(p.id)),
    [visiblePhotos, selectedIds]
  );

  const renamedCount = useMemo(
    () => photos.filter((p) => p.displayName.trim() !== p.initialDisplayName.trim()).length,
    [photos]
  );

  const isPartialSelection = selectedVisiblePhotos.length > 0;
  const exportTargets = isPartialSelection ? selectedVisiblePhotos : visiblePhotos;
  const useAlbumFolders =
    organizeByAlbum && selectedAlbum === 'ALL' && albums.length > 0 && !isPartialSelection;

  const exportPreview = useMemo(
    () =>
      planZipExport(
        exportTargets.map((p) => ({
          id: p.id,
          filename: resolveExportFilename(p, exportFormat),
          albumNames: p.albumNames,
        })),
        { organizeByAlbum: useAlbumFolders }
      ),
    [exportTargets, exportFormat, useAlbumFolders]
  );

  const handleSaveSingle = async (photo: RecoveredPhoto) => {
    try {
      const res = await downloadSinglePhoto(photo, exportFormat);
      if (res.cancelled) return;
      showToast(
        res.usedNativePicker
          ? `Saved ${res.fileName}`
          : `Downloaded ${res.fileName} - check your browser's Downloads to reveal it`
      );
    } catch (err) {
      showToast(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const runZipExport = async (targets: RecoveredPhoto[], allowAlbumFolders: boolean): Promise<boolean> => {
    if (targets.length === 0) return false;

    // If user selected exactly 1 photo via checkboxes, save it directly instead of wrapping in a 1-file ZIP
    if (targets.length === 1 && isPartialSelection) {
      await handleSaveSingle(targets[0]);
      return true;
    }

    const archiveBase = isPartialSelection
      ? `Selected-${targets.length}-Photos`
      : selectedAlbum === 'ALL'
        ? isDemoMode
          ? 'Sample-iPod-Memories'
          : 'iPod-Memories'
        : `iPod-${selectedAlbum}`;

    setExportProgress({ done: 0, total: targets.length });
    try {
      const summary = await downloadArchiveZip(targets, {
        organizeByAlbum: allowAlbumFolders,
        archiveName: archiveBase,
        format: exportFormat,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });

      if (summary.cancelled) return false;

      if (!isPartialSelection && selectedAlbum === 'ALL') {
        setHasExportedRoll(true);
      }

      const dupNote =
        summary.duplicateCopies > 0
          ? ` (includes ${summary.duplicateCopies} album-playlist ${summary.duplicateCopies === 1 ? 'copy' : 'copies'})`
          : '';
      const destHint = summary.usedNativePicker
        ? `Saved ${summary.totalFilesWritten} file${summary.totalFilesWritten === 1 ? '' : 's'} → ${summary.zipFileName}${dupNote}`
        : `Downloaded ${summary.zipFileName} (${summary.totalFilesWritten} file${summary.totalFilesWritten === 1 ? '' : 's'}${dupNote}) - open Downloads to reveal`;
      showToast(destHint);
      return true;
    } catch (err) {
      showToast(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    } finally {
      setExportProgress(null);
    }
  };

  const handlePrimaryExport = async () => {
    await runZipExport(exportTargets, useAlbumFolders);
  };

  const handleGuardrailExportFirst = async () => {
    const ok = await runZipExport(photos, organizeByAlbum && albums.length > 0);
    if (ok) {
      setHasExportedRoll(true);
      setPendingAction(null);
    }
  };

  const albumCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const alb of albums) {
      map.set(alb, photos.filter((p) => p.albumNames.includes(alb)).length);
    }
    return map;
  }, [albums, photos]);

  const hasPhotos = photos.length > 0;
  const showAlbumExportOption =
    hasPhotos && albums.length > 0 && selectedAlbum === 'ALL' && !isPartialSelection;

  const formatMenuLabel =
    exportFormat === 'original' ? 'Original' : exportFormat === 'jpg' ? 'JPG' : 'PNG';

  const primaryExportLabel = (() => {
    if (exportProgress) {
      return `Preparing ${exportProgress.done}/${exportProgress.total}…`;
    }
    const fmtTag = exportFormat === 'original' ? '' : ` · ${exportFormat.toUpperCase()}`;
    if (selectedVisiblePhotos.length === 1) {
      const { ext } = resolveTargetFormat(selectedVisiblePhotos[0], exportFormat);
      return `↓ Save Selected (1 · .${ext})`;
    }
    if (selectedVisiblePhotos.length > 1) {
      return `↓ Export Selected (${selectedVisiblePhotos.length}${fmtTag} · .zip)`;
    }
    if (selectedAlbum === 'ALL') {
      if (useAlbumFolders && exportPreview.duplicateCopyCount > 0) {
        return `↓ Export Roll (${exportPreview.files.length} files${fmtTag} · .zip)`;
      }
      return `↓ Export Roll (${visiblePhotos.length}${fmtTag} · .zip)`;
    }
    return `↓ Export "${selectedAlbum}" (${visiblePhotos.length}${fmtTag} · .zip)`;
  })();

  return (
    <div className={`desktop-canvas ${hasPhotos ? 'loaded-canvas' : ''}`}>
      {/* Hidden local file pickers */}
      <input
        ref={folderInputRef}
        type="file"
        className="sr-only-input"
        multiple
        webkitdirectory=""
        onChange={async (e) => {
          if (e.target.files?.length) {
            await loadEntries(filesToIntakeEntries(e.target.files), { demo: false });
          }
          e.target.value = '';
        }}
      />
      <input
        ref={filesInputRef}
        type="file"
        className="sr-only-input"
        multiple
        onChange={async (e) => {
          if (e.target.files?.length) {
            await loadEntries(filesToIntakeEntries(e.target.files), { demo: false });
          }
          e.target.value = '';
        }}
      />

      {/* Slim Demo Mode Bar (only visible when user enters Demo Mode) */}
      {isDemoMode && (
        <DemoWalkthroughBanner
          hasMysteryFile={unrecognizedRawFiles.length > 0}
          onOpenMysteryHelper={() => {
            if (unrecognizedRawFiles[0]) {
              setActiveLabFile(unrecognizedRawFiles[0]);
            }
          }}
          onExitDemo={handleExitDemo}
        />
      )}

      {/* Mac OS X Aqua Window Shell */}
      <div
        className={`mac-window ${hasPhotos ? 'loaded-shell' : ''} ${isDragOver ? 'drag-active' : ''}`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        <div className="mac-chrome">
          {/* Title bar with authentic left-side Aqua gel traffic lights */}
          <div className="mac-titlebar">
            <div className="traffic-lights" aria-hidden="true">
              <span className="tl red" />
              <span className="tl amber" />
              <span className="tl green" />
            </div>

            <div className="mac-window-title">
              <span className="proxy-icon" aria-hidden="true" />
              <span>
                Digital Memory Rescue
                {diagnostics ? ` - ${diagnostics.sourceLabel}` : ''}
              </span>
            </div>

            <span className="mac-lozenge" aria-hidden="true" />
          </div>

          {/* Unified Mac OS X Aqua Toolbar */}
          {!hasPhotos ? (
            <div className="mac-toolbar centered">
              <span className="toolbar-tagline">
                Convert old iPod &amp; iTunes photo caches into standard JPG &amp; PNG photos
              </span>
            </div>
          ) : (
            <div className="mac-toolbar">
              <div className="toolbar-left">
                <div className="mac-segmented" role="group" aria-label="View layout">
                  <button
                    type="button"
                    className={`seg-btn ${viewMode === 'strip' ? 'active' : ''}`}
                    onClick={() => setViewMode('strip')}
                  >
                    35mm Strips
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${viewMode === 'grid' ? 'active' : ''}`}
                    onClick={() => setViewMode('grid')}
                  >
                    Compact Grid
                  </button>
                </div>

                {/* Top + Open... menu (always reachable without scrolling to bottom!) */}
                <div className="toolbar-popover-wrap">
                  <button
                    type="button"
                    className="aqua-resin-btn"
                    aria-haspopup="menu"
                    aria-expanded={openMenuVisible}
                    onClick={(e) => {
                      e.stopPropagation();
                      setFormatMenuVisible(false);
                      setOpenMenuVisible((v) => !v);
                    }}
                  >
                    + Open… ▾
                  </button>
                  {openMenuVisible && (
                    <div className="aqua-popover-menu" role="menu">
                      <button
                        type="button"
                        className="aqua-popover-item"
                        role="menuitem"
                        onClick={() => requestReplaceAction({ type: 'folder' })}
                      >
                        <strong>Select Photo Folder…</strong>
                        <span>Open another iPod Photo Cache folder</span>
                      </button>
                      <button
                        type="button"
                        className="aqua-popover-item"
                        role="menuitem"
                        onClick={() => requestReplaceAction({ type: 'files' })}
                      >
                        <strong>Select .ithmb Files…</strong>
                        <span>Open one or more loose .ithmb files</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="toolbar-right">
                <div className="export-cluster">
                  {/* Format Picker: Original / JPG / PNG */}
                  <div className="toolbar-popover-wrap">
                    <button
                      type="button"
                      className="aqua-resin-btn"
                      aria-haspopup="menu"
                      aria-expanded={formatMenuVisible}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuVisible(false);
                        setFormatMenuVisible((v) => !v);
                      }}
                    >
                      Format: <strong>{formatMenuLabel}</strong> ▾
                    </button>
                    {formatMenuVisible && (
                      <div className="aqua-popover-menu align-right" role="menu">
                        <button
                          type="button"
                          className={`aqua-popover-item ${exportFormat === 'original' ? 'selected' : ''}`}
                          role="menuitemradio"
                          aria-checked={exportFormat === 'original'}
                          onClick={() => {
                            setExportFormat('original');
                            setFormatMenuVisible(false);
                          }}
                        >
                          <strong>Original (Recommended)</strong>
                          <span>No re-compression · keeps native JPG/PNG</span>
                        </button>
                        <button
                          type="button"
                          className={`aqua-popover-item ${exportFormat === 'jpg' ? 'selected' : ''}`}
                          role="menuitemradio"
                          aria-checked={exportFormat === 'jpg'}
                          onClick={() => {
                            setExportFormat('jpg');
                            setFormatMenuVisible(false);
                          }}
                        >
                          <strong>All as JPG</strong>
                          <span>Universal photo format · smaller files</span>
                        </button>
                        <button
                          type="button"
                          className={`aqua-popover-item ${exportFormat === 'png' ? 'selected' : ''}`}
                          role="menuitemradio"
                          aria-checked={exportFormat === 'png'}
                          onClick={() => {
                            setExportFormat('png');
                            setFormatMenuVisible(false);
                          }}
                        >
                          <strong>All as PNG</strong>
                          <span>Lossless pixel export</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {showAlbumExportOption && (
                    <div className="album-opt-wrap">
                      <label className="album-opt-label">
                        <input
                          type="checkbox"
                          checked={organizeByAlbum}
                          onChange={(e) => setOrganizeByAlbum(e.target.checked)}
                        />
                        <span>By album</span>
                      </label>
                      <span className="info-trigger">
                        <button
                          type="button"
                          className="info-btn"
                          aria-label="About organizing ZIP exports by album"
                        >
                          i
                        </button>
                        <span className="info-tooltip" role="tooltip">
                          <strong>Why flat export is the default</strong>
                          iPod albums work like playlists - a single photo can belong to multiple
                          albums (e.g., both Pictures and iTunes Photo). Organizing into album
                          folders may place duplicate copies of shared photos into each album
                          folder.
                        </span>
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="mac-aqua-primary"
                    disabled={visiblePhotos.length === 0 || exportProgress !== null}
                    onClick={() => void handlePrimaryExport()}
                  >
                    <span>{primaryExportLabel}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Body: Pinned Mac Source List Sidebar + Scrollable Aqua Clarity Light Table */}
        <div className="mac-body">
          <aside className="mac-sidebar">
            <div>
              <div className="source-heading">Your Photos</div>
              <ul className="source-list">
                <li>
                  <button
                    type="button"
                    className={`source-item ${selectedAlbum === 'ALL' ? 'active' : ''}`}
                    onClick={() => handleSelectAlbum('ALL')}
                  >
                    <span className="source-name">All Recovered</span>
                    <span className="source-pill">{photos.length}</span>
                  </button>
                </li>
                {albums.map((album) => (
                  <li key={album}>
                    <button
                      type="button"
                      className={`source-item ${selectedAlbum === album ? 'active' : ''}`}
                      onClick={() => handleSelectAlbum(album)}
                    >
                      <span className="source-name">{album}</span>
                      <span className="source-pill">{albumCounts.get(album) ?? 0}</span>
                    </button>
                  </li>
                ))}
              </ul>

              {!hasPhotos && (
                <p className="sidebar-empty-hint">
                  Albums from your iPod will appear here automatically once you load a folder.
                </p>
              )}

              {hasPhotos && (
                <div style={{ marginTop: 12, padding: '0 4px' }}>
                  <button
                    type="button"
                    className="aqua-resin-btn"
                    style={{ width: '100%', fontSize: 11.5, padding: '5px 10px' }}
                    onClick={() =>
                      isDemoMode ? handleExitDemo() : requestReplaceAction({ type: 'clear' })
                    }
                  >
                    {isDemoMode ? 'Exit Demo' : 'Clear Table'}
                  </button>
                </div>
              )}
            </div>

            {!hasPhotos ? (
              <div className="privacy-card">
                <div className="privacy-card-title">
                  <span className="privacy-dot" />
                  <span>Private by design</span>
                </div>
                Your photos are converted right inside your browser - even with Wi-Fi turned off.
                Nothing is ever uploaded.
              </div>
            ) : (
              <div className="summary-card">
                <div className="source-heading" style={{ padding: '0 0 6px' }}>
                  Roll Summary
                </div>
                <div className="summary-row">
                  <span>Photos recovered</span>
                  <strong>{photos.length}</strong>
                </div>
                <div className="summary-row">
                  <span>Original names</span>
                  <strong>{diagnostics?.hasPhotoDatabase ? 'Restored ✓' : 'File IDs'}</strong>
                </div>
                <div className="summary-row">
                  <span>Albums found</span>
                  <strong>{albums.length}</strong>
                </div>

                {!isDemoMode && (
                  <div className={`save-state-chip ${hasExportedRoll ? 'saved' : ''}`}>
                    {hasExportedRoll
                      ? '✓ Exported'
                      : renamedCount > 0
                        ? `● Unsaved · ${renamedCount} renamed`
                        : '● Not exported yet'}
                  </div>
                )}

                <button
                  type="button"
                  className="tech-toggle"
                  aria-expanded={showTechDetails}
                  onClick={() => setShowTechDetails((v) => !v)}
                >
                  <span>{showTechDetails ? '▾' : '▸'}</span> Technical details
                </button>
                {showTechDetails && diagnostics && (
                  <div className="tech-details">
                    <div>Photo Database: {diagnostics.hasPhotoDatabase ? 'mhfd ✓' : 'Not paired'}</div>
                    <div>
                      JFIF cache: {diagnostics.jfifCount}{' '}
                      {diagnostics.jfifCount === 1 ? 'file' : 'files'}
                    </div>
                    <div>
                      Classic raw: {diagnostics.classicRawCount}{' '}
                      {diagnostics.classicRawCount === 1 ? 'frame' : 'frames'}
                    </div>
                    <div>Decoded in: {diagnostics.elapsedMs} ms (0 B sent)</div>
                  </div>
                )}
              </div>
            )}
          </aside>

          <main className="mac-stage">
            {diagnostics && diagnostics.warnings.length > 0 && (
              <div className="warning-box" role="status">
                <strong>Archive Notes:</strong>
                <ul>
                  {diagnostics.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {unrecognizedRawFiles.length > 0 && (
              <div className="mystery-lab-banner" role="status">
                <div>
                  <strong>
                    {unrecognizedRawFiles.length} older classic .ithmb file
                    {unrecognizedRawFiles.length === 1 ? ' needs' : 's need'} a quick model match
                  </strong>
                  <p>
                    This file doesn&apos;t list its photo size inside. Open the Classic Photo Helper
                    to preview our best match and add its photos to your Light Table.
                  </p>
                </div>
                <div className="mystery-lab-actions">
                  {unrecognizedRawFiles.map((rawFile) => (
                    <button
                      key={rawFile.id}
                      type="button"
                      className="aqua-resin-btn"
                      onClick={() => setActiveLabFile(rawFile)}
                    >
                      Open {rawFile.fileName}…
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!hasPhotos ? (
              showDemoDropStage ? (
                <DemoDropStage
                  onComplete={() => void handleCompleteDemoDrop()}
                  onCancel={() => setShowDemoDropStage(false)}
                />
              ) : (
              /* PURE UTILITY EMPTY STATE (ADR-004 + Day 3 UX refinements) */
              <section
                className={`empty-light-table ${isDragOver ? 'drag-over' : ''}`}
                aria-label="Drop .ithmb files or iPod photo folder"
              >
                {/* Rolling .ITHMB -> .JPG/.PNG/.ZIP celluloid hero emblem */}
                <div className="empty-film-emblem" aria-hidden="true">
                  <div className="mini-sprockets">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="emblem-center-row">
                    <span className="emblem-input-label">.ITHMB</span>
                    <svg className="emblem-arrow-svg" viewBox="0 0 16 16" fill="none">
                      <path
                        d="M2.5 8H13.5M13.5 8L9.5 4M13.5 8L9.5 12"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="output-reel-window">
                      <div className="output-reel-track">
                        <div className="output-reel-item">.JPG</div>
                        <div className="output-reel-item">.PNG</div>
                        <div className="output-reel-item">.ZIP</div>
                        <div className="output-reel-item">.JPG</div>
                      </div>
                    </div>
                  </div>
                  <div className="mini-sprockets">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                </div>

                <div>
                  <h1 className="empty-title">
                    {isLoading
                      ? 'Developing your iPod photos…'
                      : 'Drop your .ithmb files or iPod photo folder here'}
                  </h1>
                  <p className="empty-desc" style={{ marginTop: 6 }}>
                    Drop the whole folder if you have it - we&apos;ll find every photo inside
                    automatically. Loose <code>.ithmb</code> files work too.
                  </p>
                </div>

                <div className="empty-actions">
                  <button
                    type="button"
                    className="mac-aqua-primary"
                    disabled={isLoading}
                    onClick={() => folderInputRef.current?.click()}
                  >
                    <span>+ Select Photo Folder…</span>
                  </button>
                  <button
                    type="button"
                    className="aqua-resin-btn"
                    disabled={isLoading}
                    onClick={() => filesInputRef.current?.click()}
                  >
                    Select .ithmb Files…
                  </button>
                </div>

                {/* Expandable visual 2-card "What to upload" guide */}
                <div className="guide-wrapper">
                  <button
                    type="button"
                    className="guide-toggle-btn"
                    aria-expanded={showUploadGuide}
                    onClick={() => setShowUploadGuide((v) => !v)}
                  >
                    <span>{showUploadGuide ? '▾' : '▸'}</span> Not sure what to upload? See what to
                    look for
                  </button>

                  {showUploadGuide && (
                    <div className="visual-guide-panel">
                      <div className="guide-card recommended">
                        <div className="guide-card-head">
                          <span className="guide-card-title">1. Whole folder</span>
                          <span className="rec-pill">Best</span>
                        </div>
                        <div className="mini-finder-box">
                          <div className="mac-folder-icon" aria-hidden="true" />
                          <div className="mini-finder-meta">
                            <strong>iPod Photo Cache</strong>
                            <span>Often inside old Pictures backups or an iPod</span>
                          </div>
                        </div>
                        <p>
                          Drop the entire folder to bring back your photos{' '}
                          <strong>with their original filenames and albums</strong>.
                        </p>
                      </div>

                      <div className="guide-card">
                        <div className="guide-card-head">
                          <span className="guide-card-title">2. Individual files</span>
                        </div>
                        <div className="mini-finder-box">
                          <div className="mini-file-stack" aria-hidden="true">
                            <div className="mini-ithmb-doc back">.ithmb</div>
                            <div className="mini-ithmb-doc front">.ithmb</div>
                          </div>
                          <div className="mini-finder-meta">
                            <strong>Any .ithmb file(s)</strong>
                            <span>Single files or subfolders work too</span>
                          </div>
                        </div>
                        <p>
                          Only have loose <code>.ithmb</code> files? Drop them directly - we&apos;ll
                          still recover every image inside.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="empty-demo-row">
                  <span>No .ithmb file handy? See how messy files turn into photos in Demo Mode.</span>
                  <button
                    type="button"
                    className="demo-link-btn"
                    disabled={isLoading}
                    onClick={handleEnterDemo}
                  >
                    ✦ Enter Demo
                  </button>
                </div>
              </section>
              )
            ) : (
              <>
                <div className="stage-header">
                  <div className="stage-title-group">
                    <h2>
                      {selectedAlbum === 'ALL'
                        ? `Contact Sheet · ${visiblePhotos.length} Frame${visiblePhotos.length === 1 ? '' : 's'}`
                        : `Album: ${selectedAlbum} · ${visiblePhotos.length} Frame${visiblePhotos.length === 1 ? '' : 's'}`}
                    </h2>
                    {diagnostics?.hasPhotoDatabase && (
                      <span className="fresh-badge">Original names restored</span>
                    )}
                    {isDemoMode && <span className="fresh-badge">Sample Roll</span>}
                  </div>
                  <span className="stage-note">
                    Check frames for partial export · Click any name to rename · Click photo to zoom
                  </span>
                </div>

                {selectedVisiblePhotos.length > 0 && (
                  <div className="selection-bar" role="status">
                    <strong>
                      {selectedVisiblePhotos.length} photo
                      {selectedVisiblePhotos.length === 1 ? '' : 's'} selected
                    </strong>
                    <div className="selection-bar-actions">
                      {selectedVisiblePhotos.length < visiblePhotos.length && (
                        <button
                          type="button"
                          className="sel-link-btn"
                          onClick={() => setSelectedIds(new Set(visiblePhotos.map((p) => p.id)))}
                        >
                          Select all ({visiblePhotos.length})
                        </button>
                      )}
                      <button
                        type="button"
                        className="sel-link-btn"
                        onClick={() => setSelectedIds(new Set())}
                      >
                        Clear selection
                      </button>
                    </div>
                  </div>
                )}

                <FilmStripLightTable
                  photos={visiblePhotos}
                  viewMode={viewMode}
                  hasPhotoDatabase={Boolean(diagnostics?.hasPhotoDatabase)}
                  selectedIds={selectedIds}
                  onToggleSelect={handleToggleSelect}
                  onRename={handleRename}
                  onInspect={handleInspect}
                  onSaveSingle={(photo) => void handleSaveSingle(photo)}
                />
              </>
            )}
          </main>
        </div>

        {/* Option A: Smart Guardrail Sheet (only appears when replacing/clearing an unexported real roll) */}
        {pendingAction && (
          <div
            className="sheet-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guardrail-sheet-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingAction(null);
            }}
          >
            <div className="mac-sheet">
              <div className="sheet-head">
                <div className="sheet-icon" aria-hidden="true">
                  !
                </div>
                <div>
                  <div className="sheet-title" id="guardrail-sheet-title">
                    {pendingAction.type === 'clear' ? 'Clear current roll?' : 'Replace current roll?'}
                  </div>
                  <div className="sheet-body">
                    You have{' '}
                    <strong>
                      {photos.length} recovered photo{photos.length === 1 ? '' : 's'}
                    </strong>
                    {renamedCount > 0 ? (
                      <>
                        {' '}
                        (including{' '}
                        <strong>
                          {renamedCount} renamed file{renamedCount === 1 ? '' : 's'}
                        </strong>
                        )
                      </>
                    ) : null}{' '}
                    that haven&apos;t been exported yet. Your photos only live in temporary memory
                    and will be cleared if you continue.
                  </div>
                </div>
              </div>
              <div className="sheet-actions">
                <button
                  type="button"
                  className="aqua-resin-btn"
                  onClick={() => setPendingAction(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="sheet-danger-btn"
                  onClick={() => void executePendingAction(pendingAction)}
                >
                  {pendingAction.type === 'clear' ? 'Clear Table' : 'Replace Roll'}
                </button>
                <button
                  type="button"
                  className="mac-aqua-primary"
                  disabled={exportProgress !== null}
                  onClick={() => void handleGuardrailExportFirst()}
                >
                  <span>↓ Export ZIP First</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {lightboxIndex !== null && (
        <LightboxModal
          photos={visiblePhotos}
          activeIndex={lightboxIndex}
          exportFormat={exportFormat}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onRename={handleRename}
          onDownload={(photo) => void handleSaveSingle(photo)}
        />
      )}

      {/* Manual Recovery Lab Modal (Stretch Goal: renamed/orphaned classic raw .ithmb files) */}
      {activeLabFile && (
        <ManualTuningLabModal
          file={activeLabFile}
          onClose={() => setActiveLabFile(null)}
          onRecover={handleManualRecover}
        />
      )}

      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
