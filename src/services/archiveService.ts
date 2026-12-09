/**
 * Browser-side archive intake, pixel-to-Blob rendering, format transcoding,
 * OS Save As dialog support, and local ZIP export service.
 * Strictly zero network requests — every byte stays inside browser RAM.
 */

import { zipSync } from 'fflate';
import { RawPixelEncoding } from '../core/formats';
import { DecodedPhotoItem, decodeIthmbBuffer, decodeManualRawFile } from '../core/ithmbDecoder';
import { ParsedPhotoDatabase, isPhotoDatabaseBuffer, parsePhotoDatabase } from '../core/photoDatabase';
import { planZipExport } from '../core/exportPlanner';
import { buildExportFilename, sanitizeFilename, stripImageExtension } from '../core/filenames';

export type ExportFormat = 'original' | 'jpg' | 'png';

export interface IntakeFileEntry {
  name: string;
  relativePath: string;
  readBytes: () => Promise<Uint8Array>;
}

export interface RecoveredPhoto {
  id: string;
  sourceFileName: string;
  sourceRelativePath: string;
  frameIndex: number;
  /** Mutable user-edited display base name (extension-free for clean inline editing) */
  displayName: string;
  /** Initial extension-free display name for tracking whether the user renamed this photo */
  initialDisplayName: string;
  originalSuggestedName: string;
  originalFilename: string | null;
  albumNames: string[];
  formatLabel: string;
  deviceHint?: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/png';
  previewUrl: string;
  exportBytes: Uint8Array;
}

export interface ArchiveDiagnostics {
  sourceLabel: string;
  hasPhotoDatabase: boolean;
  dbImageRecordCount: number;
  dbAlbumCount: number;
  ithmbFileCount: number;
  jfifCount: number;
  classicRawCount: number;
  elapsedMs: number;
  warnings: string[];
}

export interface UnrecognizedRawFile {
  id: string;
  fileName: string;
  relativePath: string;
  bytes: Uint8Array;
}

export interface ProcessedArchive {
  photos: RecoveredPhoto[];
  albums: string[];
  unrecognizedRawFiles: UnrecognizedRawFile[];
  diagnostics: ArchiveDiagnostics;
}

export interface SaveResult {
  fileName: string;
  cancelled: boolean;
  usedNativePicker: boolean;
}

export interface ZipExportResult {
  totalFilesWritten: number;
  duplicateCopies: number;
  zipFileName: string;
  cancelled: boolean;
  usedNativePicker: boolean;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}

interface FileSystemWritable {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FileSystemFileHandleLike {
  name: string;
  createWritable: () => Promise<FileSystemWritable>;
}

type WindowWithSavePicker = Window & {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandleLike>;
};

/**
 * Resolves the target file extension and MIME type for a photo given the user's ExportFormat.
 */
export function resolveTargetFormat(
  photo: Pick<RecoveredPhoto, 'mimeType'>,
  format: ExportFormat
): { ext: 'jpg' | 'png'; mimeType: 'image/jpeg' | 'image/png' } {
  if (format === 'jpg') return { ext: 'jpg', mimeType: 'image/jpeg' };
  if (format === 'png') return { ext: 'png', mimeType: 'image/png' };
  return photo.mimeType === 'image/png'
    ? { ext: 'png', mimeType: 'image/png' }
    : { ext: 'jpg', mimeType: 'image/jpeg' };
}

/**
 * Returns the exact final filename (with extension) that will be written for a photo.
 */
export function resolveExportFilename(
  photo: Pick<RecoveredPhoto, 'displayName' | 'initialDisplayName' | 'mimeType'>,
  format: ExportFormat
): string {
  const { ext } = resolveTargetFormat(photo, format);
  return buildExportFilename(photo.displayName, ext, photo.initialDisplayName || 'recovered_photo');
}

/**
 * Converts an RGBA8888 Uint8ClampedArray into an encoded PNG Uint8Array using an offscreen Canvas.
 */
async function rgbaToPngBytes(rgba: Uint8ClampedArray, width: number, height: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const copy = new Uint8ClampedArray(rgba.length);
  copy.set(rgba);
  const imgData = new ImageData(copy, width, height);
  ctx.putImageData(imgData, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Transcodes a recovered photo's bytes to JPEG or PNG in browser RAM when requested.
 * Returns original bytes untouched with zero re-compression when formats already match.
 */
async function transcodePhotoBytes(
  photo: RecoveredPhoto,
  targetMime: 'image/jpeg' | 'image/png'
): Promise<Uint8Array> {
  if (photo.mimeType === targetMime) {
    return photo.exportBytes;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Could not decode ${photo.displayName} for format conversion`));
    el.src = photo.previewUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || photo.width || 1;
  canvas.height = img.naturalHeight || photo.height || 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  if (targetMime === 'image/jpeg') {
    // Fill white background before JPEG encoding in case source PNG had transparency
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error(`Conversion to ${targetMime} failed`))),
      targetMime,
      targetMime === 'image/jpeg' ? 0.94 : undefined
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Wraps a browser `FileList` or `File[]` into `IntakeFileEntry[]`.
 */
export function filesToIntakeEntries(files: FileList | File[]): IntakeFileEntry[] {
  return Array.from(files).map((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    return {
      name: file.name,
      relativePath: rel,
      readBytes: async () => new Uint8Array(await file.arrayBuffer()),
    };
  });
}

/**
 * Recursively traverses dropped DataTransferItems (supports dropping an entire `iPod Photo Cache` folder!).
 */
export async function dataTransferToIntakeEntries(dataTransfer: DataTransfer): Promise<IntakeFileEntry[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: IntakeFileEntry[] = [];

  type FsEntry = {
    isFile: boolean;
    isDirectory: boolean;
    name: string;
    fullPath: string;
    file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
    createReader?: () => {
      readEntries: (cb: (list: FsEntry[]) => void, err?: (e: unknown) => void) => void;
    };
  };

  async function walkEntry(entry: FsEntry, parentPath: string): Promise<void> {
    if (entry.isFile && entry.file) {
      const file = await new Promise<File>((resolve, reject) => {
        entry.file!(resolve, reject);
      });
      const relativePath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
      entries.push({
        name: file.name,
        relativePath,
        readBytes: async () => new Uint8Array(await file.arrayBuffer()),
      });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const nextParent = parentPath ? `${parentPath}/${entry.name}` : entry.name;
      while (true) {
        const batch = await new Promise<FsEntry[]>((resolve, reject) => {
          reader.readEntries(resolve, reject);
        });
        if (!batch.length) break;
        for (const child of batch) {
          await walkEntry(child, nextParent);
        }
      }
    }
  }

  let usedFsApi = false;
  for (const item of items) {
    const maybeEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry?.();
    if (maybeEntry) {
      usedFsApi = true;
      await walkEntry(maybeEntry, '');
    }
  }

  if (!usedFsApi && dataTransfer.files?.length) {
    return filesToIntakeEntries(dataTransfer.files);
  }

  return entries;
}

function inferSourceLabel(entries: IntakeFileEntry[]): string {
  if (entries.length === 0) return 'Empty selection';
  const firstSlash = entries[0].relativePath.split('/')[0];
  if (entries.length > 1 && firstSlash && entries.every((e) => e.relativePath.startsWith(`${firstSlash}/`))) {
    return `${firstSlash}/`;
  }
  if (entries.length === 1) return entries[0].name;
  return `${entries.length} local files`;
}

/**
 * Processes an arbitrary set of local files (folder or stray `.ithmb` / `Photo Database`),
 * returning decoded photos with object URLs ready for display and byte buffers ready for export.
 */
export async function processIntakeEntries(
  entries: IntakeFileEntry[],
  customSourceLabel?: string
): Promise<ProcessedArchive> {
  const t0 = performance.now();
  const warnings: string[] = [];

  // 1) Detect and parse `Photo Database` first if present
  let db: ParsedPhotoDatabase | null = null;
  const dbCandidate = entries.find((e) => {
    const lower = e.name.toLowerCase();
    return lower === 'photo database' || lower === 'photo database.ithmb' || lower.endsWith('photo database');
  });

  if (dbCandidate) {
    try {
      const dbBytes = await dbCandidate.readBytes();
      if (isPhotoDatabaseBuffer(dbBytes)) {
        db = parsePhotoDatabase(dbBytes);
      } else {
        warnings.push(`Found "${dbCandidate.name}" but it did not contain a valid Apple Photo Database header.`);
      }
    } catch (err) {
      warnings.push(`Could not read Photo Database: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 2) Filter & sort `.ithmb` files deterministically (skip macOS AppleDouble `._*.ithmb` resource forks!)
  const ithmbEntries = entries
    .filter((e) => {
      const lower = e.name.toLowerCase();
      return lower.endsWith('.ithmb') && !lower.startsWith('._');
    })
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true }));

  if (ithmbEntries.length === 0) {
    warnings.push(
      db
        ? 'Found Photo Database, but no .ithmb files were in your selection. Try selecting the whole iPod Photo Cache folder.'
        : 'No .ithmb files were found in your selection.'
    );
  }

  const photos: RecoveredPhoto[] = [];
  const unrecognizedRawFiles: UnrecognizedRawFile[] = [];
  let jfifCount = 0;
  let classicRawCount = 0;

  // 3) Decode each `.ithmb` file
  for (const entry of ithmbEntries) {
    try {
      const bytes = await entry.readBytes();
      const result = decodeIthmbBuffer(bytes, {
        fileName: entry.name,
        relativePath: entry.relativePath,
        db,
      });

      if (result.unrecognizedRaw) {
        unrecognizedRawFiles.push({
          id: `${entry.relativePath}#raw-${unrecognizedRawFiles.length}`,
          fileName: entry.name,
          relativePath: entry.relativePath,
          bytes,
        });
      } else if (result.warning) {
        warnings.push(result.warning);
      }

      for (const item of result.items) {
        const rendered = await decodedItemToRecoveredPhoto(item);
        if (item.frame.kind === 'jpeg') jfifCount++;
        else classicRawCount++;
        photos.push(rendered);
      }
    } catch (err) {
      warnings.push(`Failed to read ${entry.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Collect ordered unique album names present among actually recovered photos
  const albumSet = new Set<string>();
  if (db) {
    for (const alb of db.albums) {
      if (photos.some((p) => p.albumNames.includes(alb.name))) {
        albumSet.add(alb.name);
      }
    }
  }
  for (const photo of photos) {
    for (const alb of photo.albumNames) albumSet.add(alb);
  }

  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

  return {
    photos,
    albums: Array.from(albumSet),
    unrecognizedRawFiles,
    diagnostics: {
      sourceLabel: customSourceLabel ?? inferSourceLabel(entries),
      hasPhotoDatabase: db !== null,
      dbImageRecordCount: db?.images.length ?? 0,
      dbAlbumCount: db?.albums.length ?? 0,
      ithmbFileCount: ithmbEntries.length,
      jfifCount,
      classicRawCount,
      elapsedMs,
      warnings,
    },
  };
}

async function decodedItemToRecoveredPhoto(item: DecodedPhotoItem): Promise<RecoveredPhoto> {
  const baseName = stripImageExtension(item.suggestedName) || item.suggestedName;

  if (item.frame.kind === 'jpeg') {
    const bytesCopy = new Uint8Array(item.frame.jpegBytes);
    const blob = new Blob([bytesCopy], { type: 'image/jpeg' });
    const previewUrl = URL.createObjectURL(blob);
    return {
      id: item.id,
      sourceFileName: item.sourceFileName,
      sourceRelativePath: item.sourceRelativePath,
      frameIndex: item.frameIndex,
      displayName: baseName,
      initialDisplayName: baseName,
      originalSuggestedName: item.suggestedName,
      originalFilename: item.originalFilename,
      albumNames: item.albumNames,
      formatLabel: item.formatLabel,
      deviceHint: item.deviceHint,
      width: item.frame.width,
      height: item.frame.height,
      mimeType: 'image/jpeg',
      previewUrl,
      exportBytes: bytesCopy,
    };
  }

  const pngBytes = await rgbaToPngBytes(item.frame.rgba, item.frame.width, item.frame.height);
  const pngCopy = new Uint8Array(pngBytes);
  const blob = new Blob([pngCopy], { type: 'image/png' });
  const previewUrl = URL.createObjectURL(blob);
  return {
    id: item.id,
    sourceFileName: item.sourceFileName,
    sourceRelativePath: item.sourceRelativePath,
    frameIndex: item.frameIndex,
    displayName: baseName,
    initialDisplayName: baseName,
    originalSuggestedName: item.suggestedName,
    originalFilename: item.originalFilename,
    albumNames: item.albumNames,
    formatLabel: item.formatLabel,
    deviceHint: item.deviceHint,
    width: item.frame.width,
    height: item.frame.height,
    mimeType: 'image/png',
    previewUrl,
    exportBytes: pngCopy,
  };
}

export function revokeArchiveUrls(photos: RecoveredPhoto[]): void {
  for (const p of photos) {
    URL.revokeObjectURL(p.previewUrl);
  }
}

/**
 * Decodes an unrecognized classic raw `.ithmb` file using parameters chosen in the Manual Tuning Lab
 * and returns ready-to-display `RecoveredPhoto[]` items.
 */
export async function recoverManualRawFile(params: {
  file: UnrecognizedRawFile;
  width: number;
  height: number;
  encoding: RawPixelEncoding;
  byteOffset: number;
}): Promise<RecoveredPhoto[]> {
  const decodedItems = decodeManualRawFile(params.file.bytes, {
    fileName: params.file.fileName,
    relativePath: params.file.relativePath,
    width: params.width,
    height: params.height,
    encoding: params.encoding,
    byteOffset: params.byteOffset,
  });

  const recovered: RecoveredPhoto[] = [];
  for (const item of decodedItems) {
    recovered.push(await decodedItemToRecoveredPhoto(item));
  }
  return recovered;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Opens the native OS "Save As…" dialog (macOS Finder / Windows File Explorer) on browsers
 * that support `showSaveFilePicker`, and gracefully falls back to a standard browser download
 * on Safari/Firefox or embedded webviews.
 */
async function saveBlobWithOsDialog(
  blob: Blob,
  suggestedName: string,
  pickerTypes: SaveFilePickerOptions['types']
): Promise<SaveResult> {
  const picker = (window as WindowWithSavePicker).showSaveFilePicker;
  if (typeof picker === 'function') {
    try {
      const handle = await picker({
        suggestedName,
        types: pickerTypes,
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { fileName: handle.name || suggestedName, cancelled: false, usedNativePicker: true };
    } catch (err) {
      // User clicked Cancel in the native Save As sheet
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { fileName: suggestedName, cancelled: true, usedNativePicker: true };
      }
      // SecurityError / cross-origin / unsupported context -> fall back to normal download
    }
  }

  triggerBlobDownload(blob, suggestedName);
  return { fileName: suggestedName, cancelled: false, usedNativePicker: false };
}

/**
 * Saves a single recovered photo in the user's chosen format (`original`, `jpg`, or `png`),
 * opening the OS Save As dialog where supported.
 */
export async function downloadSinglePhoto(
  photo: RecoveredPhoto,
  format: ExportFormat = 'original'
): Promise<SaveResult> {
  const { ext, mimeType } = resolveTargetFormat(photo, format);
  const fileName = resolveExportFilename(photo, format);
  const bytes = await transcodePhotoBytes(photo, mimeType);
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: mimeType });

  return saveBlobWithOsDialog(blob, fileName, [
    {
      description: ext === 'png' ? 'PNG Image' : 'JPEG Image',
      accept: { [mimeType]: [`.${ext}`] },
    },
  ]);
}

/**
 * Packages the given photos into a local `.zip` archive using `fflate` in store mode (level 0),
 * converting formats on the fly if requested, and opens the OS Save As dialog where supported.
 */
export async function downloadArchiveZip(
  photos: RecoveredPhoto[],
  options: {
    organizeByAlbum: boolean;
    archiveName: string;
    format: ExportFormat;
    onProgress?: (completed: number, total: number) => void;
  }
): Promise<ZipExportResult> {
  const cleanRoot = sanitizeFilename(options.archiveName, 'iPod-Memories').replace(/\.zip$/i, '');
  const zipFileName = `${cleanRoot}.zip`;

  // IMPORTANT: Call `showSaveFilePicker` synchronously at the start of the user gesture
  // BEFORE async canvas transcoding so Chromium never loses user activation!
  const picker = (window as WindowWithSavePicker).showSaveFilePicker;
  let fileHandle: FileSystemFileHandleLike | null = null;
  if (typeof picker === 'function') {
    try {
      fileHandle = await picker({
        suggestedName: zipFileName,
        types: [
          {
            description: 'ZIP Archive',
            accept: { 'application/zip': ['.zip'] },
          },
        ],
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {
          totalFilesWritten: 0,
          duplicateCopies: 0,
          zipFileName,
          cancelled: true,
          usedNativePicker: true,
        };
      }
      fileHandle = null;
    }
  }

  const plan = planZipExport(
    photos.map((p) => ({
      id: p.id,
      filename: resolveExportFilename(p, options.format),
      albumNames: p.albumNames,
    })),
    {
      organizeByAlbum: options.organizeByAlbum,
      rootFolder: cleanRoot,
    }
  );

  // Transcode each unique photo at most once (even if it belongs to multiple albums)
  const bytesById = new Map<string, Uint8Array>();
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const { mimeType } = resolveTargetFormat(p, options.format);
    const bytes = await transcodePhotoBytes(p, mimeType);
    bytesById.set(p.id, bytes);
    options.onProgress?.(i + 1, photos.length);
  }

  const zipTree: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const planned of plan.files) {
    const bytes = bytesById.get(planned.id);
    if (!bytes) continue;
    zipTree[planned.zipPath] = [bytes, { level: 0 }];
  }

  const zipped = zipSync(zipTree);
  const zippedCopy = new Uint8Array(zipped);
  const zipBlob = new Blob([zippedCopy], { type: 'application/zip' });

  if (fileHandle) {
    const writable = await fileHandle.createWritable();
    await writable.write(zipBlob);
    await writable.close();
    return {
      totalFilesWritten: plan.files.length,
      duplicateCopies: plan.duplicateCopyCount,
      zipFileName: fileHandle.name || zipFileName,
      cancelled: false,
      usedNativePicker: true,
    };
  }

  triggerBlobDownload(zipBlob, zipFileName);
  return {
    totalFilesWritten: plan.files.length,
    duplicateCopies: plan.duplicateCopyCount,
    zipFileName,
    cancelled: false,
    usedNativePicker: false,
  };
}
