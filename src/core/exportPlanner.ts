/**
 * Pure ZIP export path planner.
 * Supports:
 *  - Flat export (default): single folder, every photo written once, collision-safe deduplication.
 *  - Organize by album folders (opt-in): writes each photo under each album it belongs to
 *    (plus `Unfiled/` for photos with no album), noting that playlist-style iPod albums
 *    can create duplicate copies when a photo belongs to multiple albums.
 */

import { deduplicateFilenames, sanitizeFilename } from './filenames';

export interface ExportableEntry {
  id: string;
  filename: string;
  albumNames: string[];
}

export interface PlannedExportFile {
  id: string;
  zipPath: string;
}

export interface ExportPlanSummary {
  files: PlannedExportFile[];
  uniqueSourceCount: number;
  duplicateCopyCount: number;
}

export function planZipExport(
  entries: ExportableEntry[],
  options: {
    organizeByAlbum: boolean;
    rootFolder?: string;
  }
): ExportPlanSummary {
  const root = options.rootFolder ? `${sanitizeFilename(options.rootFolder, 'iPod-Memories')}/` : '';

  if (!options.organizeByAlbum) {
    const safeNames = deduplicateFilenames(entries.map((e) => e.filename));
    return {
      files: entries.map((entry, idx) => ({
        id: entry.id,
        zipPath: `${root}${safeNames[idx]}`,
      })),
      uniqueSourceCount: entries.length,
      duplicateCopyCount: 0,
    };
  }

  // Group entries by album folder name (playlist semantics: an image in 2 albums goes into both)
  const buckets = new Map<string, ExportableEntry[]>();
  for (const entry of entries) {
    const folders =
      entry.albumNames.length > 0
        ? entry.albumNames.map((a) => sanitizeFilename(a, 'Album'))
        : ['Unfiled'];
    for (const folder of folders) {
      const list = buckets.get(folder) ?? [];
      list.push(entry);
      buckets.set(folder, list);
    }
  }

  const files: PlannedExportFile[] = [];
  for (const [folder, bucketEntries] of buckets.entries()) {
    const safeNames = deduplicateFilenames(bucketEntries.map((e) => e.filename));
    bucketEntries.forEach((entry, idx) => {
      files.push({
        id: entry.id,
        zipPath: `${root}${folder}/${safeNames[idx]}`,
      });
    });
  }

  return {
    files,
    uniqueSourceCount: entries.length,
    duplicateCopyCount: Math.max(0, files.length - entries.length),
  };
}
