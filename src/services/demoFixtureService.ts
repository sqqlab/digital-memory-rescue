/**
 * Generates an authentic, 100% synthetic `iPod Photo Cache` in memory for Demo Mode:
 *   - 5 modern JPEG-wrapped `.ithmb` files (`F00/T149.ithmb` ... `F42/T191.ithmb`)
 *   - 1 classic uncompressed `RGB565LE` raw pixel pack (`F1028_1.ithmb`, 176×132)
 *   - 1 spec-compliant Apple `Photo Database` (`mhfd`) mapping original CJK/ASCII
 *     filenames and overlapping playlist-style albums (`Pictures`, `iTunes Photo`).
 *
 * When the visitor clicks "Enter Demo", these real binary buffers run through the
 * EXACT same `processIntakeEntries()` -> `parsePhotoDatabase()` -> `decodeIthmbBuffer()`
 * pipeline used for real user files.
 */

import { buildSyntheticPhotoDatabase, SyntheticPhotoEntry } from '../core/syntheticFixtures';
import { IntakeFileEntry } from './archiveService';

type SceneKind = 'sunset' | 'coast' | 'neon' | 'autumn' | 'dusk' | 'park';

function paintNostalgicScene(canvas: HTMLCanvasElement, scene: SceneKind): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  if (scene === 'sunset') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1d3557');
    g.addColorStop(0.48, '#e07a5f');
    g.addColorStop(0.75, '#f4c97d');
    g.addColorStop(1, '#221d2d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 246, 215, 0.94)';
    ctx.beginPath();
    ctx.arc(w * 0.66, h * 0.54, h * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#191624';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    for (let i = 0; i < 16; i++) {
      const bw = w / 16;
      const bh = (Math.sin(i * 1.9) * 0.5 + 0.5) * h * 0.22 + h * 0.05;
      ctx.fillRect(i * bw, h * 0.72 - bh, bw - 2, bh);
    }
  } else if (scene === 'coast') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#38a3df');
    g.addColorStop(0.54, '#bde0fe');
    g.addColorStop(0.55, '#0077b6');
    g.addColorStop(0.84, '#48cae4');
    g.addColorStop(1, '#e9d8a6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.ellipse(w * 0.28, h * 0.24, w * 0.18, h * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.72, h * 0.3, w * 0.14, h * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(w * 0.42 - i * 8, h * 0.6 + i * 10, w * 0.16 + i * 16, 3);
    }
  } else if (scene === 'neon') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#141b38');
    g.addColorStop(0.5, '#3a245c');
    g.addColorStop(1, '#0f2942');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const orbs: Array<[number, number, number, string]> = [
      [0.2, 0.35, h * 0.17, 'rgba(255,110,199,0.56)'],
      [0.48, 0.52, h * 0.22, 'rgba(56,189,248,0.58)'],
      [0.75, 0.3, h * 0.15, 'rgba(253,224,71,0.52)'],
      [0.64, 0.72, h * 0.13, 'rgba(52,211,153,0.50)'],
    ];
    for (const [x, y, r, color] of orbs) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(w * x, h * y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (scene === 'autumn') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#8ecae6');
    g.addColorStop(0.55, '#e9c46a');
    g.addColorStop(0.75, '#e76f51');
    g.addColorStop(1, '#4a3228');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(231, 111, 81, 0.74)';
    ctx.beginPath();
    ctx.arc(w * 0.26, h * 0.48, h * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(244, 162, 97, 0.80)';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.44, h * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (scene === 'dusk') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1b263b');
    g.addColorStop(0.55, '#415a77');
    g.addColorStop(1, '#e09f3e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 224, 130, 0.72)';
    for (let i = 0; i < 7; i++) {
      ctx.fillRect(w * 0.08 + i * (w * 0.13), h * 0.64, w * 0.08, 4);
    }
  } else {
    // Classic 2007 iPod Nano 176x132 memory with retro date stamp
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#7dd3fc');
    g.addColorStop(0.52, '#e0f2fe');
    g.addColorStop(0.53, '#4ade80');
    g.addColorStop(1, '#15803d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(w * 0.3, h * 0.64, w * 0.45, h * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.ellipse(w * 0.78, h * 0.7, w * 0.42, h * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 168, 52, 0.94)';
    ctx.font = `bold ${Math.max(10, Math.round(h * 0.09))}px monospace`;
    ctx.fillText("'07 08 14", w * 0.56, h * 0.9);
  }

  // Subtle vintage vignette
  const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.26)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

async function renderSceneToJpeg(scene: SceneKind, width: number, height: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paintNostalgicScene(canvas, scene);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode sample JPEG'))), 'image/jpeg', 0.9);
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function renderSceneToRgb565(
  scene: SceneKind,
  width: number,
  height: number,
  littleEndian = true
): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paintNostalgicScene(canvas, scene);
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array(width * height * 2);
  const { data } = ctx.getImageData(0, 0, width, height);
  const raw = new Uint8Array(width * height * 2);
  const view = new DataView(raw.buffer);
  for (let i = 0; i < width * height; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const packed = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
    view.setUint16(i * 2, packed, littleEndian);
  }
  return raw;
}

/**
 * Generates a realistic 2-frame renamed/orphaned classic iPod Photo `.ithmb` file
 * (`mystery_ipod_2005.ithmb`, 220×176 RGB565BE, no Photo Database) so users and
 * portfolio reviewers can test the Manual Recovery Lab with one click.
 */
export function createMysteryClassicSampleFile(): {
  id: string;
  fileName: string;
  relativePath: string;
  bytes: Uint8Array;
} {
  const frame1 = renderSceneToRgb565('sunset', 220, 176, false);
  const frame2 = renderSceneToRgb565('coast', 220, 176, false);
  const combined = new Uint8Array(frame1.length + frame2.length);
  combined.set(frame1, 0);
  combined.set(frame2, frame1.length);
  return {
    id: `sample-mystery-${Date.now()}`,
    fileName: 'mystery_ipod_2005.ithmb',
    relativePath: 'mystery_ipod_2005.ithmb',
    bytes: combined,
  };
}

export async function createDemoArchiveEntries(): Promise<IntakeFileEntry[]> {
  const jfifDefs: Array<{
    imageId: number;
    folder: string;
    file: string;
    originalPath: string;
    scene: SceneKind;
  }> = [
    {
      imageId: 101,
      folder: 'F00',
      file: 'T149.ithmb',
      originalPath: 'Macintosh HD:Users:Demo:Pictures:QQ截图20121215210001.jpg',
      scene: 'sunset',
    },
    {
      imageId: 102,
      folder: 'F18',
      file: 'T116.ithmb',
      originalPath: 'Macintosh HD:Users:Demo:Pictures:b21c8701a18b87d6.jpg',
      scene: 'coast',
    },
    {
      imageId: 103,
      folder: 'F27',
      file: 'T176.ithmb',
      originalPath: 'Macintosh HD:Users:Demo:Pictures:summer_2009_rooftop.jpg',
      scene: 'neon',
    },
    {
      imageId: 104,
      folder: 'F29',
      file: 'T178.ithmb',
      originalPath: 'Macintosh HD:Users:Demo:Pictures:school_courtyard_08.jpg',
      scene: 'autumn',
    },
    {
      imageId: 105,
      folder: 'F42',
      file: 'T191.ithmb',
      originalPath: 'Macintosh HD:Users:Demo:Pictures:night_train_window.jpg',
      scene: 'dusk',
    },
  ];

  const entries: IntakeFileEntry[] = [];
  const dbPhotos: SyntheticPhotoEntry[] = [];

  for (const def of jfifDefs) {
    const jpgBytes = await renderSceneToJpeg(def.scene, 640, 360);
    dbPhotos.push({
      imageId: def.imageId,
      originalPath: def.originalPath,
      cachePath: `:${def.folder}:${def.file}`,
      correlationId: 4035,
      offset: 0,
      byteSize: jpgBytes.length,
      width: 640,
      height: 360,
    });
    entries.push({
      name: def.file,
      relativePath: `Sample iPod Photo Cache/${def.folder}/${def.file}`,
      readBytes: async () => jpgBytes,
    });
  }

  // Add 1 real classic raw RGB565LE iPod Nano/Video frame (F1028_1.ithmb, 176×132)
  const rawRgb565 = renderSceneToRgb565('park', 176, 132, true);
  dbPhotos.push({
    imageId: 106,
    originalPath: 'Macintosh HD:Users:Demo:Pictures:classic_ipod_2007.png',
    cachePath: ':F1028_1.ithmb',
    correlationId: 1028,
    offset: 0,
    byteSize: rawRgb565.length,
    width: 176,
    height: 132,
  });
  entries.push({
    name: 'F1028_1.ithmb',
    relativePath: 'Sample iPod Photo Cache/F1028_1.ithmb',
    readBytes: async () => rawRgb565,
  });

  // Build real mhfd Photo Database with overlapping playlist-style albums
  const dbBytes = buildSyntheticPhotoDatabase(dbPhotos, [
    { albumId: 1, name: 'Pictures', imageIds: [101, 102, 103, 104, 105, 106] },
    { albumId: 2, name: 'iTunes Photo', imageIds: [101, 102, 103] },
    { albumId: 3, name: 'Classic 2007 Pack', imageIds: [106] },
  ]);

  entries.push({
    name: 'Photo Database',
    relativePath: 'Sample iPod Photo Cache/Photo Database',
    readBytes: async () => dbBytes,
  });

  // Add 1 renamed classic 2005 iPod Photo file (no Photo Database entry, no F#### prefix)
  // so Demo Mode naturally demonstrates the Classic Photo Helper escape hatch too.
  const mysterySample = createMysteryClassicSampleFile();
  entries.push({
    name: mysterySample.fileName,
    relativePath: `Sample iPod Photo Cache/${mysterySample.fileName}`,
    readBytes: async () => mysterySample.bytes,
  });

  return entries;
}
