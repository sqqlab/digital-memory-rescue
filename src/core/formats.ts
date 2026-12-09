/**
 * Known Apple iPod classic .ithmb pixel formats.
 * Source: Apple iPod Photo / Video / Classic / Nano / Touch specifications (libgpod).
 */

export type PixelEncoding = 'jpeg' | 'rgb565le' | 'rgb565be' | 'uyvy' | 'rgba8888';
export type RawPixelEncoding = Exclude<PixelEncoding, 'jpeg'>;

export interface ClassicFormatSpec {
  correlationId: number;
  width: number;
  height: number;
  encoding: RawPixelEncoding;
  deviceHint: string;
}

export interface ManualPresetSuggestion {
  label: string;
  width: number;
  height: number;
  encoding: RawPixelEncoding;
  frameCount: number;
  exactDivisor: boolean;
}

/**
 * Lookup table keyed by Apple's `correlationId` (the `NNNN` in `FNNNN_1.ithmb`).
 */
export const CLASSIC_FORMAT_TABLE: Record<number, ClassicFormatSpec> = {
  // iPod Photo / Color (4th Gen)
  1009: { correlationId: 1009, width: 42, height: 30, encoding: 'rgb565le', deviceHint: 'iPod Photo (Micro Thumb)' },
  1013: { correlationId: 1013, width: 220, height: 176, encoding: 'rgb565be', deviceHint: 'iPod Photo (Full Screen)' },
  1015: { correlationId: 1015, width: 130, height: 88, encoding: 'rgb565le', deviceHint: 'iPod Photo (Grid Thumb)' },
  1016: { correlationId: 1016, width: 140, height: 140, encoding: 'rgb565le', deviceHint: 'iPod Photo (Artwork)' },
  1017: { correlationId: 1017, width: 56, height: 56, encoding: 'rgb565le', deviceHint: 'iPod Photo (Small Artwork)' },
  1019: { correlationId: 1019, width: 720, height: 480, encoding: 'uyvy', deviceHint: 'iPod Photo (TV Out)' },

  // iPod Video (5th Gen) & iPod Classic
  1024: { correlationId: 1024, width: 320, height: 240, encoding: 'rgb565le', deviceHint: 'iPod Video / Classic (Full Screen)' },
  1027: { correlationId: 1027, width: 100, height: 100, encoding: 'rgb565le', deviceHint: 'iPod Video (Artwork)' },
  1028: { correlationId: 1028, width: 176, height: 132, encoding: 'rgb565le', deviceHint: 'iPod Nano / Video (Screen)' },
  1029: { correlationId: 1029, width: 200, height: 200, encoding: 'rgb565le', deviceHint: 'iPod Video (Medium Artwork)' },
  1031: { correlationId: 1031, width: 42, height: 42, encoding: 'rgb565le', deviceHint: 'iPod Nano (Tiny Thumb)' },
  1032: { correlationId: 1032, width: 42, height: 37, encoding: 'rgb565le', deviceHint: 'iPod Nano (Grid Thumb)' },
  1036: { correlationId: 1036, width: 50, height: 41, encoding: 'rgb565le', deviceHint: 'iPod Video (Grid Thumb)' },

  // iPod Classic / Nano 3G–5G
  1055: { correlationId: 1055, width: 128, height: 128, encoding: 'rgb565le', deviceHint: 'iPod Classic / Nano 3G (Cover)' },
  1056: { correlationId: 1056, width: 128, height: 128, encoding: 'rgb565le', deviceHint: 'iPod Classic (Square Thumb)' },
  1060: { correlationId: 1060, width: 320, height: 240, encoding: 'rgb565le', deviceHint: 'iPod Classic / Nano 3G (Full Screen)' },
  1061: { correlationId: 1061, width: 56, height: 56, encoding: 'rgb565le', deviceHint: 'iPod Classic (List Thumb)' },
  1066: { correlationId: 1066, width: 64, height: 64, encoding: 'rgb565le', deviceHint: 'iPod Classic (Small Square)' },
  1067: { correlationId: 1067, width: 720, height: 480, encoding: 'uyvy', deviceHint: 'iPod Classic (TV Out)' },
  1068: { correlationId: 1068, width: 128, height: 128, encoding: 'rgb565le', deviceHint: 'iPod Nano 4G (Cover)' },
  1071: { correlationId: 1071, width: 240, height: 240, encoding: 'rgb565le', deviceHint: 'iPod Nano 4G (Full)' },
  1074: { correlationId: 1074, width: 50, height: 50, encoding: 'rgb565le', deviceHint: 'iPod Nano 4G (Small)' },
  1078: { correlationId: 1078, width: 80, height: 80, encoding: 'rgb565le', deviceHint: 'iPod Nano 4G (Grid)' },

  // iPhone / iPod Touch early raw formats
  3001: { correlationId: 3001, width: 256, height: 256, encoding: 'rgb565le', deviceHint: 'iPod Touch / iPhone (Artwork)' },
  3004: { correlationId: 3004, width: 56, height: 55, encoding: 'rgb565le', deviceHint: 'iPod Touch / iPhone (Thumb)' },
  3005: { correlationId: 3005, width: 320, height: 320, encoding: 'rgb565le', deviceHint: 'iPod Touch / iPhone (Large)' },
  3006: { correlationId: 3006, width: 160, height: 160, encoding: 'rgb565le', deviceHint: 'iPod Touch / iPhone (Medium)' },
  3007: { correlationId: 3007, width: 80, height: 80, encoding: 'rgb565le', deviceHint: 'iPod Touch / iPhone (Small)' },
  3008: { correlationId: 3008, width: 640, height: 480, encoding: 'rgb565le', deviceHint: 'iPod Touch / iPhone (Full Screen)' },
  3009: { correlationId: 3009, width: 166, height: 166, encoding: 'rgb565le', deviceHint: 'iPod Touch (Square)' },
  3011: { correlationId: 3011, width: 80, height: 79, encoding: 'rgb565le', deviceHint: 'iPod Touch (Grid)' },
  3041: { correlationId: 3041, width: 79, height: 79, encoding: 'rgb565le', deviceHint: 'iPhone / iPad (Thumb)' },
};

/**
 * Extracts Apple's numeric correlation ID from filenames like `F1028_1.ithmb`.
 */
export function parseCorrelationIdFromFilename(filename: string): number | null {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const match = /^F(\d+)_\d+\.ithmb$/i.exec(base);
  if (!match) return null;
  const id = Number.parseInt(match[1], 10);
  return Number.isFinite(id) ? id : null;
}

export function bytesPerPixel(encoding: RawPixelEncoding): number {
  return encoding === 'rgba8888' ? 4 : 2;
}

export function frameByteSize(
  width: number,
  height: number,
  encoding: RawPixelEncoding
): number {
  return width * height * bytesPerPixel(encoding);
}

/**
 * Deduplicated list of common classic iPod dimensions & encodings for the Manual Tuning Lab,
 * ranked by how well each preset matches the given file's exact byte length.
 */
export function suggestClassicPresetsForSize(byteLength: number): ManualPresetSuggestion[] {
  const seen = new Set<string>();
  const suggestions: ManualPresetSuggestion[] = [];

  for (const spec of Object.values(CLASSIC_FORMAT_TABLE)) {
    const key = `${spec.width}x${spec.height}:${spec.encoding}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const perFrame = frameByteSize(spec.width, spec.height, spec.encoding);
    if (perFrame <= 0) continue;
    const frameCount = Math.floor(byteLength / perFrame);
    const exactDivisor = byteLength > 0 && frameCount > 0 && byteLength % perFrame === 0;

    suggestions.push({
      label: `${spec.deviceHint} (${spec.width}×${spec.height})`,
      width: spec.width,
      height: spec.height,
      encoding: spec.encoding,
      frameCount,
      exactDivisor,
    });
  }

  // Exact byte-length matches first (largest resolution first), then other usable presets
  return suggestions.sort((a, b) => {
    if (a.exactDivisor !== b.exactDivisor) return a.exactDivisor ? -1 : 1;
    if ((a.frameCount > 0) !== (b.frameCount > 0)) return a.frameCount > 0 ? -1 : 1;
    return b.width * b.height - a.width * a.height;
  });
}
