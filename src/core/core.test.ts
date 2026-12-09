import { describe, it, expect } from 'vitest';
import {
  extractOriginalFilename,
  isPhotoDatabaseBuffer,
  normalizeCachePath,
  parsePhotoDatabase,
} from './photoDatabase';
import {
  decodeIthmbBuffer,
  decodeManualRawFile,
  decodeManualRawFrame,
  decodeRgb565,
  decodeUyvy,
  isJpegBytes,
  readJpegDimensions,
} from './ithmbDecoder';
import {
  buildExportFilename,
  deduplicateFilenames,
  sanitizeFilename,
  stripImageExtension,
} from './filenames';
import { parseCorrelationIdFromFilename, suggestClassicPresetsForSize } from './formats';
import { buildSyntheticPhotoDatabase } from './syntheticFixtures';
import { planZipExport } from './exportPlanner';

/**
 * Helper: builds a minimal valid JPEG header (SOI + SOF0 with WxH + EOI) for deterministic unit tests.
 */
function makeMinimalJpeg(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x0b, // SOF0
    0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9, // EOI
  ]);
}

/**
 * Helper: encodes an RGBA pixel array into 16-bit RGB565 (little-endian or big-endian).
 */
function encodeRgb565(
  pixels: Array<[number, number, number]>,
  littleEndian = true
): Uint8Array {
  const buf = new Uint8Array(pixels.length * 2);
  const view = new DataView(buf.buffer);
  pixels.forEach(([r, g, b], i) => {
    const packed = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
    view.setUint16(i * 2, packed, littleEndian);
  });
  return buf;
}

describe('formats & path normalization', () => {
  it('parses classic Apple correlation IDs from filenames', () => {
    expect(parseCorrelationIdFromFilename('F1028_1.ithmb')).toBe(1028);
    expect(parseCorrelationIdFromFilename('Thumbs/F3004_2.ithmb')).toBe(3004);
    expect(parseCorrelationIdFromFilename('T149.ithmb')).toBeNull();
    expect(parseCorrelationIdFromFilename('mystery.ithmb')).toBeNull();
  });

  it('normalizes HFS colon paths and forward-slash paths identically', () => {
    expect(normalizeCachePath(':F18:T116.ithmb')).toEqual({
      normalizedKey: 'f18/t116.ithmb',
      basenameKey: 't116.ithmb',
    });
    expect(normalizeCachePath('iPod Photo Cache/F18/T116.ithmb')).toEqual({
      normalizedKey: 'f18/t116.ithmb',
      basenameKey: 't116.ithmb',
    });
  });

  it('extracts CJK and ASCII filenames from Mac HFS paths', () => {
    expect(extractOriginalFilename('Macintosh HD:Users:SherryQi:Pictures:QQ截图20121215210001.jpg')).toBe(
      'QQ截图20121215210001.jpg'
    );
  });
});

describe('JPEG-wrapped .ithmb decoding', () => {
  it('detects JFIF magic bytes and reads exact SOF0 dimensions', () => {
    const jpg = makeMinimalJpeg(1280, 720);
    expect(isJpegBytes(jpg)).toBe(true);
    expect(readJpegDimensions(jpg)).toEqual({ width: 1280, height: 720 });

    const res = decodeIthmbBuffer(jpg, { fileName: 'T149.ithmb', relativePath: 'F00/T149.ithmb' });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].formatLabel).toBe('JFIF');
    expect(res.items[0].suggestedName).toBe('T149.jpg');
    expect(res.items[0].frame).toMatchObject({ kind: 'jpeg', width: 1280, height: 720 });
  });
});

describe('Classic raw pixel .ithmb decoding', () => {
  it('accurately decodes RGB565LE pure primary colors', () => {
    const raw = encodeRgb565(
      [
        [255, 0, 0], // Red
        [0, 255, 0], // Green
        [0, 0, 255], // Blue
        [255, 255, 255], // White
      ],
      true
    );
    const rgba = decodeRgb565(raw, 2, 2, true);
    expect(Array.from(rgba.slice(0, 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(rgba.slice(4, 8))).toEqual([0, 255, 0, 255]);
    expect(Array.from(rgba.slice(8, 12))).toEqual([0, 0, 255, 255]);
    expect(Array.from(rgba.slice(12, 16))).toEqual([255, 255, 255, 255]);
  });

  it('decodes multi-frame classic F1028_1.ithmb pack without a Photo Database', () => {
    // 2 frames of 176x132 RGB565LE
    const singleFramePixels = 176 * 132;
    const twoFrames = new Uint8Array(singleFramePixels * 2 * 2);
    // Fill frame 0 with red (0xF800 LE -> 0x00, 0xF8) and frame 1 with blue (0x001F LE -> 0x1F, 0x00)
    const view = new DataView(twoFrames.buffer);
    for (let i = 0; i < singleFramePixels; i++) {
      view.setUint16(i * 2, 0xf800, true);
      view.setUint16((singleFramePixels + i) * 2, 0x001f, true);
    }

    const res = decodeIthmbBuffer(twoFrames, { fileName: 'F1028_1.ithmb' });
    expect(res.items).toHaveLength(2);
    expect(res.items[0].suggestedName).toBe('F1028_1_frame_001.png');
    expect(res.items[1].suggestedName).toBe('F1028_1_frame_002.png');
    expect(res.items[0].frame.kind).toBe('rgba');
    if (res.items[0].frame.kind === 'rgba' && res.items[1].frame.kind === 'rgba') {
      expect(Array.from(res.items[0].frame.rgba.slice(0, 4))).toEqual([255, 0, 0, 255]);
      expect(Array.from(res.items[1].frame.rgba.slice(0, 4))).toEqual([0, 0, 255, 255]);
    }
  });

  it('decodes UYVY (TV-out YUV422) neutral grey & white cleanly', () => {
    // U=128, Y0=235 (white), V=128, Y1=16 (black)
    const raw = new Uint8Array([128, 235, 128, 16]);
    const rgba = decodeUyvy(raw, 2, 1);
    expect(rgba[0]).toBeGreaterThanOrEqual(250);
    expect(rgba[1]).toBeGreaterThanOrEqual(250);
    expect(rgba[2]).toBeGreaterThanOrEqual(250);
    expect(rgba[4]).toBeLessThanOrEqual(5);
    expect(rgba[5]).toBeLessThanOrEqual(5);
    expect(rgba[6]).toBeLessThanOrEqual(5);
  });

  it('returns a helpful warning and flags unrecognized orphaned raw .ithmb files for Manual Tuning Lab', () => {
    const mystery = new Uint8Array(500);
    const res = decodeIthmbBuffer(mystery, { fileName: 'unknown_dump.ithmb' });
    expect(res.items).toHaveLength(0);
    expect(res.unrecognizedRaw).toBe(true);
    expect(res.warning).toContain('Unrecognized orphaned raw .ithmb');
  });

  it('suggests exact-size classic iPod presets and decodes mystery renamed files manually with byte offset', () => {
    // Build a 2-frame classic iPod Photo (220x176 RGB565BE) file with a 16-byte mystery header
    const singleBytes = 220 * 176 * 2;
    const exactTwoFrames = new Uint8Array(singleBytes * 2);
    const suggestions = suggestClassicPresetsForSize(exactTwoFrames.byteLength);
    expect(suggestions[0]).toMatchObject({
      width: 220,
      height: 176,
      encoding: 'rgb565be',
      frameCount: 2,
      exactDivisor: true,
    });

    // Now test manual decoding with a 4-byte header offset on a tiny 2x2 RGB565BE 2-frame file
    const header = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
    const frame0 = encodeRgb565(
      [
        [255, 0, 0],
        [255, 0, 0],
        [255, 0, 0],
        [255, 0, 0],
      ],
      false
    );
    const frame1 = encodeRgb565(
      [
        [0, 0, 255],
        [0, 0, 255],
        [0, 0, 255],
        [0, 0, 255],
      ],
      false
    );
    const combined = new Uint8Array(header.length + frame0.length + frame1.length);
    combined.set(header, 0);
    combined.set(frame0, header.length);
    combined.set(frame1, header.length + frame0.length);

    const preview = decodeManualRawFrame(combined, {
      width: 2,
      height: 2,
      encoding: 'rgb565be',
      byteOffset: 4,
      frameIndex: 1,
    });
    expect(preview).not.toBeNull();
    expect(preview?.totalFrames).toBe(2);
    expect(Array.from(preview!.rgba.slice(0, 4))).toEqual([0, 0, 255, 255]);

    const recovered = decodeManualRawFile(combined, {
      fileName: 'mystery_2006.ithmb',
      width: 2,
      height: 2,
      encoding: 'rgb565be',
      byteOffset: 4,
    });
    expect(recovered).toHaveLength(2);
    expect(recovered[0].suggestedName).toBe('mystery_2006_frame_001.png');
    expect(recovered[1].suggestedName).toBe('mystery_2006_frame_002.png');
  });
});

describe('Photo Database validation & filename deduplication', () => {
  it('rejects non-mhfd buffers gracefully', () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(isPhotoDatabaseBuffer(junk)).toBe(false);
    expect(() => parsePhotoDatabase(junk)).toThrow(/mhfd/i);
  });

  it('sanitizes unsafe characters and deduplicates case-insensitive collisions', () => {
    expect(sanitizeFilename('  bad/name:2012?.jpg  ')).toBe('bad_name_2012_.jpg');
    expect(
      deduplicateFilenames(['000.jpg', '000.JPG', 'QQ截图.jpg', '000.jpg', '000 (2).jpg'])
    ).toEqual(['000.jpg', '000 (2).JPG', 'QQ截图.jpg', '000 (3).jpg', '000 (2) (2).jpg']);
  });

  it('parses a Photo Database (mhfd) and links both modern JFIF and classic RGB565 frames to albums and CJK names', () => {
    const jpg = makeMinimalJpeg(1280, 720);
    const rawFrame = encodeRgb565(
      Array.from({ length: 4 }, () => [255, 128, 0] as [number, number, number]),
      true
    );

    const dbBuf = buildSyntheticPhotoDatabase(
      [
        {
          imageId: 101,
          originalPath: 'Macintosh HD:Users:SherryQi:Pictures:QQ截图20121215210001.jpg',
          cachePath: ':F18:T116.ithmb',
          correlationId: 4035,
          offset: 0,
          byteSize: jpg.length,
          width: 1280,
          height: 720,
        },
        {
          imageId: 102,
          originalPath: 'Macintosh HD:Users:SherryQi:Pictures:summer_ipod.png',
          cachePath: ':F1028_1.ithmb',
          correlationId: 1028,
          offset: 0,
          byteSize: rawFrame.length,
          width: 2,
          height: 2,
        },
      ],
      [
        { albumId: 1, name: 'Pictures', imageIds: [101, 102] },
        { albumId: 2, name: 'iTunes Photo', imageIds: [101] },
      ]
    );

    const db = parsePhotoDatabase(dbBuf);
    expect(db.images).toHaveLength(2);
    expect(db.albums).toHaveLength(2);

    const jfifRes = decodeIthmbBuffer(jpg, {
      fileName: 'T116.ithmb',
      relativePath: 'iPod Photo Cache/F18/T116.ithmb',
      db,
    });
    expect(jfifRes.items).toHaveLength(1);
    expect(jfifRes.items[0].suggestedName).toBe('QQ截图20121215210001.jpg');
    expect(jfifRes.items[0].albumNames).toEqual(['Pictures', 'iTunes Photo']);

    const rawRes = decodeIthmbBuffer(rawFrame, {
      fileName: 'F1028_1.ithmb',
      db,
    });
    expect(rawRes.items).toHaveLength(1);
    expect(rawRes.items[0].suggestedName).toBe('summer_ipod.png');
    expect(rawRes.items[0].albumNames).toEqual(['Pictures']);
    expect(rawRes.items[0].frame).toMatchObject({ kind: 'rgba', width: 2, height: 2 });
  });
  it('strips image extensions and builds target format filenames cleanly', () => {
    expect(stripImageExtension('QQ截图20121215210001.jpg')).toBe('QQ截图20121215210001');
    expect(stripImageExtension('classic_pack.PNG')).toBe('classic_pack');
    expect(buildExportFilename('beach_sunset_2012', 'png')).toBe('beach_sunset_2012.png');
    expect(buildExportFilename('beach_sunset_2012.jpg', 'png')).toBe('beach_sunset_2012.png');
    expect(buildExportFilename('   ', 'jpg', 'fallback_01')).toBe('fallback_01.jpg');
  });
});

describe('ZIP export path planning', () => {
  it('plans flat export with zero duplicates and collision-safe filenames', () => {
    const plan = planZipExport(
      [
        { id: '1', filename: '000.jpg', albumNames: ['Pictures', 'iTunes Photo'] },
        { id: '2', filename: '000.jpg', albumNames: ['Pictures'] },
      ],
      { organizeByAlbum: false, rootFolder: 'iPod-Memories' }
    );
    expect(plan.uniqueSourceCount).toBe(2);
    expect(plan.duplicateCopyCount).toBe(0);
    expect(plan.files.map((f) => f.zipPath)).toEqual([
      'iPod-Memories/000.jpg',
      'iPod-Memories/000 (2).jpg',
    ]);
  });

  it('plans opt-in album folder export and counts playlist duplicate copies accurately', () => {
    const plan = planZipExport(
      [
        { id: '1', filename: 'sunset.jpg', albumNames: ['Pictures', 'iTunes Photo'] },
        { id: '2', filename: 'orphan.png', albumNames: [] },
      ],
      { organizeByAlbum: true, rootFolder: 'iPod-Memories' }
    );
    expect(plan.uniqueSourceCount).toBe(2);
    expect(plan.duplicateCopyCount).toBe(1);
    expect(plan.files.map((f) => f.zipPath)).toEqual([
      'iPod-Memories/Pictures/sunset.jpg',
      'iPod-Memories/iTunes Photo/sunset.jpg',
      'iPod-Memories/Unfiled/orphan.png',
    ]);
  });
});

describe('Day 4 edge-case & resilience stress tests', () => {
  it('handles 0-byte, tiny corrupt, and truncated classic F#### .ithmb files without crashing or opening Classic Photo Helper', () => {
    const emptyRes = decodeIthmbBuffer(new Uint8Array(0), { fileName: 'empty.ithmb' });
    expect(emptyRes.items).toHaveLength(0);
    expect(emptyRes.unrecognizedRaw).toBeUndefined();
    expect(emptyRes.warning).toMatch(/empty/i);

    const tinyRes = decodeIthmbBuffer(new Uint8Array([1, 2, 3, 4, 5]), { fileName: 'corrupt.ithmb' });
    expect(tinyRes.items).toHaveLength(0);
    expect(tinyRes.unrecognizedRaw).toBeUndefined();
    expect(tinyRes.warning).toMatch(/too small/i);

    const truncatedClassic = decodeIthmbBuffer(new Uint8Array(200), { fileName: 'F1028_1.ithmb' });
    expect(truncatedClassic.items).toHaveLength(0);
    expect(truncatedClassic.unrecognizedRaw).toBeUndefined();
    expect(truncatedClassic.warning).toMatch(/smaller than a single 176×132 frame/i);
  });

  it('survives truncated or corrupted Photo Database (mhfd) headers with garbage lengths', () => {
    const validDb = buildSyntheticPhotoDatabase(
      [
        {
          imageId: 1,
          originalPath: 'Macintosh HD:Users:Test:Pictures:旅行照片_2009.jpg',
          cachePath: ':F00:T100.ithmb',
          correlationId: 4035,
          offset: 0,
          byteSize: 100,
          width: 640,
          height: 360,
        },
      ],
      [{ albumId: 1, name: 'Summer 2009', imageIds: [1] }]
    );

    // Truncate in the middle of the mhfd payload — must never throw RangeError or infinite loop
    const truncatedDb = validDb.slice(0, Math.floor(validDb.length / 2));
    expect(() => parsePhotoDatabase(truncatedDb)).not.toThrow();

    // Corrupt root header length to huge value
    const corruptHdr = new Uint8Array(validDb);
    const view = new DataView(corruptHdr.buffer);
    view.setUint32(4, 9999999, true);
    const parsedCorrupt = parsePhotoDatabase(corruptHdr);
    expect(parsedCorrupt.images).toHaveLength(0);
  });

  it('handles mismatched Photo Database (references missing files / wrong offsets) gracefully', () => {
    const jpg = makeMinimalJpeg(800, 600);
    const mismatchedDb = parsePhotoDatabase(
      buildSyntheticPhotoDatabase(
        [
          {
            imageId: 99,
            originalPath: 'Macintosh HD:Users:Other:Pictures:unrelated.jpg',
            cachePath: ':F99:T999.ithmb',
            correlationId: 4035,
            offset: 0,
            byteSize: 1234,
            width: 800,
            height: 600,
          },
        ],
        [{ albumId: 1, name: 'Other Album', imageIds: [99] }]
      )
    );

    // Dropping an unrelated JPEG-wrapped .ithmb still recovers cleanly using its filename fallback
    const res = decodeIthmbBuffer(jpg, {
      fileName: 'T149.ithmb',
      relativePath: 'F00/T149.ithmb',
      db: mismatchedDb,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].suggestedName).toBe('T149.jpg');
    expect(res.items[0].albumNames).toEqual([]);
  });

  it('sanitizes Windows reserved names, trailing dots/spaces, CJK/emoji names, and ultra-long filenames', () => {
    expect(sanitizeFilename('CON.jpg')).toBe('_CON.jpg');
    expect(sanitizeFilename('nul.png')).toBe('_nul.png');
    expect(sanitizeFilename('photo...   ')).toBe('photo');
    expect(sanitizeFilename('东京夏日🌸_2012.jpg')).toBe('东京夏日🌸_2012.jpg');

    const superLong = `${'a'.repeat(220)}.jpg`;
    const safeLong = sanitizeFilename(superLong);
    expect(safeLong.length).toBeLessThanOrEqual(140);
    expect(safeLong.endsWith('.jpg')).toBe(true);
  });

  it('handles 150-photo stress batch planning with mixed CJK, duplicates, and multi-album playlists', () => {
    const entries = Array.from({ length: 150 }, (_, idx) => ({
      id: `photo-${idx}`,
      filename: idx % 3 === 0 ? 'QQ截图_重名.jpg' : `IMG_${String(idx).padStart(4, '0')}.jpg`,
      albumNames: idx % 2 === 0 ? ['Pictures', '2012 旅行'] : ['Pictures'],
    }));

    const flat = planZipExport(entries, { organizeByAlbum: false, rootFolder: 'Stress-150' });
    expect(flat.files).toHaveLength(150);
    expect(new Set(flat.files.map((f) => f.zipPath.toLowerCase())).size).toBe(150);

    const byAlbum = planZipExport(entries, { organizeByAlbum: true, rootFolder: 'Stress-150' });
    expect(byAlbum.uniqueSourceCount).toBe(150);
    expect(byAlbum.duplicateCopyCount).toBe(75);
    expect(byAlbum.files).toHaveLength(225);
    expect(new Set(byAlbum.files.map((f) => f.zipPath.toLowerCase())).size).toBe(225);
  });
});
