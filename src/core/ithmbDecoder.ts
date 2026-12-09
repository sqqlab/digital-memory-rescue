/**
 * Binary pixel decoders for both modern JPEG-wrapped `.ithmb` files
 * and classic uncompressed raw pixel `.ithmb` packs (`RGB565LE`, `RGB565BE`, `UYVY`, `RGBA8888`).
 *
 * Pure TypeScript with zero DOM/React dependencies so every byte operation is unit-testable.
 */

import {
  CLASSIC_FORMAT_TABLE,
  ClassicFormatSpec,
  PixelEncoding,
  RawPixelEncoding,
  frameByteSize,
  parseCorrelationIdFromFilename,
} from './formats';
import { ParsedPhotoDatabase, PhotoDbImage, PhotoThumbnailRef, normalizeCachePath } from './photoDatabase';

export interface DecodedJpegFrame {
  kind: 'jpeg';
  width: number;
  height: number;
  jpegBytes: Uint8Array;
  encoding: 'jpeg';
}

export interface DecodedRgbaFrame {
  kind: 'rgba';
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  encoding: Exclude<PixelEncoding, 'jpeg'>;
}

export type DecodedPixelFrame = DecodedJpegFrame | DecodedRgbaFrame;

export interface DecodedPhotoItem {
  id: string;
  sourceFileName: string;
  sourceRelativePath: string;
  frameIndex: number;
  suggestedName: string;
  originalFilename: string | null;
  albumNames: string[];
  formatLabel: string;
  deviceHint?: string;
  frame: DecodedPixelFrame;
}

export interface DecodeFileResult {
  items: DecodedPhotoItem[];
  warning?: string;
  unrecognizedRaw?: boolean;
}

/**
 * Checks whether bytes begin with a JPEG SOI marker (`FF D8 FF`).
 */
export function isJpegBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/**
 * Extracts pixel dimensions (`width`, `height`) from a JPEG header (SOF0/SOF1/SOF2)
 * without needing a browser `Image` decoder.
 */
export function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!isJpegBytes(bytes)) return null;
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];
    // Standalone markers without length
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) break;

    // SOF0 (0xC0), SOF1 (0xC1), SOF2 (0xC2), SOF3 (0xC3)
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (offset + 7 <= bytes.length) {
        const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        return { width, height };
      }
      break;
    }

    offset += segLen;
  }
  return null;
}

/**
 * Decodes 16-bit RGB565 (little-endian or big-endian) into RGBA8888.
 */
export function decodeRgb565(
  raw: Uint8Array,
  width: number,
  height: number,
  littleEndian: boolean
): Uint8ClampedArray {
  const pixelCount = width * height;
  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const maxPixels = Math.min(pixelCount, Math.floor(raw.byteLength / 2));

  for (let i = 0; i < maxPixels; i++) {
    const val = view.getUint16(i * 2, littleEndian);
    const r5 = (val >> 11) & 0x1f;
    const g6 = (val >> 5) & 0x3f;
    const b5 = val & 0x1f;

    // Bit-replicate expansion for accurate 0..255 dynamic range
    const out = i * 4;
    rgba[out] = (r5 << 3) | (r5 >> 2);
    rgba[out + 1] = (g6 << 2) | (g6 >> 4);
    rgba[out + 2] = (b5 << 3) | (b5 >> 2);
    rgba[out + 3] = 255;
  }

  return rgba;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/**
 * Decodes classic Apple TV-out UYVY (4:2:2 YCbCr, 2 bytes/pixel) into RGBA8888.
 * Layout per macropixel (4 bytes -> 2 pixels): [U, Y0, V, Y1]
 */
export function decodeUyvy(raw: Uint8Array, width: number, height: number): Uint8ClampedArray {
  const pixelCount = width * height;
  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const macroCount = Math.min(Math.floor(pixelCount / 2), Math.floor(raw.byteLength / 4));

  for (let m = 0; m < macroCount; m++) {
    const inOff = m * 4;
    const u = raw[inOff] - 128;
    const y0 = raw[inOff + 1] - 16;
    const v = raw[inOff + 2] - 128;
    const y1 = raw[inOff + 3] - 16;

    const c0 = 1.164 * y0;
    const c1 = 1.164 * y1;
    const rDelta = 1.596 * v;
    const gDelta = -0.392 * u - 0.813 * v;
    const bDelta = 2.017 * u;

    const out0 = m * 8;
    rgba[out0] = clampByte(c0 + rDelta);
    rgba[out0 + 1] = clampByte(c0 + gDelta);
    rgba[out0 + 2] = clampByte(c0 + bDelta);
    rgba[out0 + 3] = 255;

    const out1 = out0 + 4;
    rgba[out1] = clampByte(c1 + rDelta);
    rgba[out1 + 1] = clampByte(c1 + gDelta);
    rgba[out1 + 2] = clampByte(c1 + bDelta);
    rgba[out1 + 3] = 255;
  }

  return rgba;
}

export function decodeRawBuffer(
  raw: Uint8Array,
  width: number,
  height: number,
  encoding: Exclude<PixelEncoding, 'jpeg'>
): Uint8ClampedArray {
  switch (encoding) {
    case 'rgb565le':
      return decodeRgb565(raw, width, height, true);
    case 'rgb565be':
      return decodeRgb565(raw, width, height, false);
    case 'uyvy':
      return decodeUyvy(raw, width, height);
    case 'rgba8888': {
      const out = new Uint8ClampedArray(width * height * 4);
      out.set(raw.subarray(0, out.length));
      return out;
    }
  }
}

/**
 * Ensures a clean filename with the right extension for the decoded output format.
 */
export function buildSuggestedFilename(
  originalFilename: string | null,
  sourceFileName: string,
  frameIndex: number,
  ext: 'jpg' | 'png',
  isMultiFrame: boolean
): string {
  const baseSource = sourceFileName.replace(/\.ithmb$/i, '');
  if (originalFilename) {
    const stripped = originalFilename.replace(/\.(jpe?g|png|bmp|gif|tiff?|heic)$/i, '');
    return `${stripped}.${ext}`;
  }
  if (isMultiFrame) {
    const padded = String(frameIndex + 1).padStart(3, '0');
    return `${baseSource}_frame_${padded}.${ext}`;
  }
  return `${baseSource}.${ext}`;
}

function lookupDbEntries(
  db: ParsedPhotoDatabase | null,
  relativePath: string,
  fileName: string
): Array<{ image: PhotoDbImage; thumb: PhotoThumbnailRef }> {
  if (!db) return [];
  const { normalizedKey, basenameKey } = normalizeCachePath(relativePath || fileName);
  const exact = db.byCachePath.get(normalizedKey);
  if (exact && exact.length > 0) return exact;
  return db.byBasename.get(basenameKey) ?? [];
}

/**
 * Decodes an `.ithmb` binary payload (auto-detecting modern JPEG-wrapped vs classic raw packs).
 * Uses `Photo Database` metadata whenever available to restore original filenames, albums, and exact offsets.
 */
export function decodeIthmbBuffer(
  bytes: Uint8Array,
  options: {
    fileName: string;
    relativePath?: string;
    db?: ParsedPhotoDatabase | null;
  }
): DecodeFileResult {
  const { fileName, relativePath = fileName, db = null } = options;

  // Guard against empty files immediately
  if (bytes.byteLength === 0) {
    return {
      items: [],
      warning: `Skipped ${fileName}: file is empty (0 bytes).`,
    };
  }

  const dbEntries = lookupDbEntries(db, relativePath, fileName);

  // Path 1: Modern JPEG-wrapped `.ithmb` (e.g., F00/T149.ithmb)
  if (isJpegBytes(bytes)) {
    const dims = readJpegDimensions(bytes) ?? { width: 0, height: 0 };
    const matched = dbEntries[0];
    const originalFilename = matched?.image.originalFilename ?? null;
    const albumNames = matched?.image.albumNames ?? [];
    const suggestedName = buildSuggestedFilename(originalFilename, fileName, 0, 'jpg', false);

    return {
      items: [
        {
          id: `${relativePath}#0`,
          sourceFileName: fileName,
          sourceRelativePath: relativePath,
          frameIndex: 0,
          suggestedName,
          originalFilename,
          albumNames,
          formatLabel: 'JFIF',
          deviceHint: 'iTunes / iOS Photo Cache',
          frame: {
            kind: 'jpeg',
            width: dims.width,
            height: dims.height,
            jpegBytes: bytes,
            encoding: 'jpeg',
          },
        },
      ],
    };
  }

  // Path 2: Classic raw pixel `.ithmb` pack guided by Photo Database entries
  const corrFromName = parseCorrelationIdFromFilename(fileName);
  const specFromName: ClassicFormatSpec | undefined =
    corrFromName !== null ? CLASSIC_FORMAT_TABLE[corrFromName] : undefined;

  if (dbEntries.length > 0) {
    const items: DecodedPhotoItem[] = [];
    for (let idx = 0; idx < dbEntries.length; idx++) {
      const { image, thumb } = dbEntries[idx];
      const spec = CLASSIC_FORMAT_TABLE[thumb.correlationId] ?? specFromName;
      const width = thumb.width > 0 ? thumb.width : spec?.width ?? 0;
      const height = thumb.height > 0 ? thumb.height : spec?.height ?? 0;
      const encoding: Exclude<PixelEncoding, 'jpeg'> = spec?.encoding ?? 'rgb565le';

      if (width <= 0 || height <= 0) continue;

      const sliceSize = thumb.byteSize > 0 ? thumb.byteSize : frameByteSize(width, height, encoding);
      if (thumb.offset < 0 || sliceSize <= 0 || thumb.offset + sliceSize > bytes.byteLength) continue;

      const slice = bytes.subarray(thumb.offset, thumb.offset + sliceSize);
      const rgba = decodeRawBuffer(slice, width, height, encoding);
      const suggestedName = buildSuggestedFilename(
        image.originalFilename,
        fileName,
        idx,
        'png',
        dbEntries.length > 1
      );

      items.push({
        id: `${relativePath}#${idx}`,
        sourceFileName: fileName,
        sourceRelativePath: relativePath,
        frameIndex: idx,
        suggestedName,
        originalFilename: image.originalFilename,
        albumNames: image.albumNames,
        formatLabel: encoding.toUpperCase(),
        deviceHint: spec?.deviceHint ?? `Classic iPod (F${thumb.correlationId})`,
        frame: {
          kind: 'rgba',
          width,
          height,
          rgba,
          encoding,
        },
      });
    }

    if (items.length > 0) {
      return { items };
    }
  }

  // Path 3: Classic raw `.ithmb` pack without Photo Database, recognized via Apple `F####_1.ithmb` convention
  if (specFromName) {
    const perFrame = frameByteSize(specFromName.width, specFromName.height, specFromName.encoding);
    const frameCount = Math.floor(bytes.byteLength / perFrame);
    if (frameCount > 0) {
      const items: DecodedPhotoItem[] = [];
      for (let idx = 0; idx < frameCount; idx++) {
        const start = idx * perFrame;
        const slice = bytes.subarray(start, start + perFrame);
        const rgba = decodeRawBuffer(slice, specFromName.width, specFromName.height, specFromName.encoding);
        items.push({
          id: `${relativePath}#${idx}`,
          sourceFileName: fileName,
          sourceRelativePath: relativePath,
          frameIndex: idx,
          suggestedName: buildSuggestedFilename(null, fileName, idx, 'png', frameCount > 1),
          originalFilename: null,
          albumNames: [],
          formatLabel: specFromName.encoding.toUpperCase(),
          deviceHint: specFromName.deviceHint,
          frame: {
            kind: 'rgba',
            width: specFromName.width,
            height: specFromName.height,
            rgba,
            encoding: specFromName.encoding,
          },
        });
      }
      return { items };
    }
    return {
      items: [],
      warning: `Skipped ${fileName}: file is smaller than a single ${specFromName.width}×${specFromName.height} frame (${bytes.byteLength.toLocaleString()} bytes found, expected at least ${perFrame.toLocaleString()} bytes).`,
    };
  }

  if (bytes.byteLength < 64) {
    return {
      items: [],
      warning: `Skipped ${fileName}: file is too small (${bytes.byteLength} bytes) to contain a classic raw iPod photo.`,
    };
  }

  return {
    items: [],
    unrecognizedRaw: true,
    warning: `Unrecognized orphaned raw .ithmb format (${fileName}, ${bytes.byteLength} bytes). Pair it with its Photo Database, keep its original F####_1.ithmb filename, or use Classic Photo Helper.`,
  };
}

export interface ManualRawDecodeOptions {
  fileName: string;
  relativePath?: string;
  width: number;
  height: number;
  encoding: RawPixelEncoding;
  byteOffset?: number;
  maxFrames?: number;
}

/**
 * Decodes a single frame at `frameIndex` for fast live preview inside the Manual Tuning Lab.
 */
export function decodeManualRawFrame(
  bytes: Uint8Array,
  options: {
    width: number;
    height: number;
    encoding: RawPixelEncoding;
    byteOffset?: number;
    frameIndex?: number;
  }
): { rgba: Uint8ClampedArray; totalFrames: number; clampedFrameIndex: number } | null {
  const width = Math.max(1, Math.min(2048, Math.floor(options.width)));
  const height = Math.max(1, Math.min(2048, Math.floor(options.height)));
  const byteOffset = Math.max(0, Math.min(bytes.byteLength, Math.floor(options.byteOffset ?? 0)));
  const usableBytes = bytes.byteLength - byteOffset;
  const perFrame = frameByteSize(width, height, options.encoding);
  if (perFrame <= 0 || usableBytes <= 0) return null;

  const totalFrames = Math.max(1, Math.floor(usableBytes / perFrame));
  const clampedFrameIndex = Math.max(0, Math.min(totalFrames - 1, Math.floor(options.frameIndex ?? 0)));
  const start = byteOffset + clampedFrameIndex * perFrame;
  const slice = bytes.subarray(start, Math.min(bytes.byteLength, start + perFrame));
  const rgba = decodeRawBuffer(slice, width, height, options.encoding);
  return { rgba, totalFrames, clampedFrameIndex };
}

/**
 * Decodes all frames from an unrecognized classic raw `.ithmb` file using manual
 * width, height, pixel encoding, and optional header offset chosen in the Manual Tuning Lab.
 */
export function decodeManualRawFile(
  bytes: Uint8Array,
  options: ManualRawDecodeOptions
): DecodedPhotoItem[] {
  const width = Math.max(1, Math.min(2048, Math.floor(options.width)));
  const height = Math.max(1, Math.min(2048, Math.floor(options.height)));
  const byteOffset = Math.max(0, Math.min(bytes.byteLength, Math.floor(options.byteOffset ?? 0)));
  const maxFrames = Math.max(1, Math.min(500, Math.floor(options.maxFrames ?? 200)));
  const perFrame = frameByteSize(width, height, options.encoding);
  const usableBytes = bytes.byteLength - byteOffset;
  if (perFrame <= 0 || usableBytes <= 0) return [];

  const frameCount = Math.min(maxFrames, Math.max(1, Math.floor(usableBytes / perFrame)));
  const relativePath = options.relativePath ?? options.fileName;
  const items: DecodedPhotoItem[] = [];

  for (let idx = 0; idx < frameCount; idx++) {
    const start = byteOffset + idx * perFrame;
    const slice = bytes.subarray(start, Math.min(bytes.byteLength, start + perFrame));
    const rgba = decodeRawBuffer(slice, width, height, options.encoding);
    items.push({
      id: `${relativePath}#manual-${idx}-${Date.now()}`,
      sourceFileName: options.fileName,
      sourceRelativePath: relativePath,
      frameIndex: idx,
      suggestedName: buildSuggestedFilename(null, options.fileName, idx, 'png', frameCount > 1),
      originalFilename: null,
      albumNames: [],
      formatLabel: `${options.encoding.toUpperCase()} (Manual)`,
      deviceHint: `Manual Lab (${width}×${height})`,
      frame: {
        kind: 'rgba',
        width,
        height,
        rgba,
        encoding: options.encoding,
      },
    });
  }

  return items;
}
