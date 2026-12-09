/**
 * Binary parser for Apple iPod / iTunes `Photo Database` (`mhfd` container).
 *
 * Structure observed across both classic iPod Photo Databases and modern iTunes
 * `iPod Photo Cache/Photo Database` files:
 *   mhfd (root)
 *    ├── mhsd (type 1) -> mhli -> mhii* (photo records)
 *    │    ├── mhod (type 5) -> mhni -> mhod (type 3: original Mac/Win path)
 *    │    ├── mhod (type 2) -> mhni (offset, size, corrId, w, h) -> mhod (type 3: `:F18:T116.ithmb` or `:F1028_1.ithmb`)
 *    │    └── mhod (type 6) (metadata / caption)
 *    ├── mhsd (type 2) -> mhla -> mhba* (albums)
 *    │    ├── mhod (type 1: album name)
 *    │    └── mhia* (imageId references)
 *    └── mhsd (type 3) -> mhlf -> mhif* (format definitions: corrId + byteSize)
 */

export interface PhotoThumbnailRef {
  correlationId: number;
  offset: number;
  byteSize: number;
  width: number;
  height: number;
  /** Raw Apple path such as `:F18:T116.ithmb` or `:F1028_1.ithmb` */
  rawPath: string;
  /** Normalized lookup key such as `f18/t116.ithmb` or `f1028_1.ithmb` */
  normalizedKey: string;
  /** Basename only, lowercased, such as `t116.ithmb` or `f1028_1.ithmb` */
  basenameKey: string;
}

export interface PhotoDbImage {
  imageId: number;
  /** Original filename extracted from HFS (`:`) or POSIX (`/`) or Windows (`\`) path */
  originalFilename: string | null;
  originalFullPath: string | null;
  thumbnails: PhotoThumbnailRef[];
  albumNames: string[];
}

export interface PhotoDbAlbum {
  albumId: number;
  name: string;
  imageIds: number[];
}

export interface PhotoDbFormat {
  correlationId: number;
  imageSize: number;
}

export interface ParsedPhotoDatabase {
  images: PhotoDbImage[];
  albums: PhotoDbAlbum[];
  formats: PhotoDbFormat[];
  /** Lookup index: normalizedKey (e.g. `f18/t116.ithmb`) -> array of matching { image, thumb } */
  byCachePath: Map<string, Array<{ image: PhotoDbImage; thumb: PhotoThumbnailRef }>>;
  /** Fallback lookup by lowercase basename (e.g. `t116.ithmb` or `f1028_1.ithmb`) */
  byBasename: Map<string, Array<{ image: PhotoDbImage; thumb: PhotoThumbnailRef }>>;
}

function readTag(bytes: Uint8Array, offset: number): string {
  if (offset + 4 > bytes.length) return '';
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function decodeMhodString(
  bytes: Uint8Array,
  view: DataView,
  mhodOffset: number,
  headerLen: number,
  chunkLimit: number
): string | null {
  if (headerLen < 12) return null;
  const payloadOffset = mhodOffset + headerLen;
  const safeLimit = Math.min(chunkLimit, bytes.length);
  if (payloadOffset + 12 > safeLimit) return null;

  const strLen = view.getUint32(payloadOffset, true);
  const encoding = view.getUint32(payloadOffset + 4, true);
  const strStart = payloadOffset + 12;
  const strEnd = Math.min(strStart + strLen, safeLimit);
  if (strEnd <= strStart) return null;

  const slice = bytes.subarray(strStart, strEnd);
  if (encoding === 2) {
    return new TextDecoder('utf-16le').decode(slice).replace(/\0+$/, '');
  }
  return new TextDecoder('utf-8').decode(slice).replace(/\0+$/, '');
}

/**
 * Normalizes an Apple cache path like `:F18:T116.ithmb` or `F18/T116.ithmb`
 * into a consistent lowercase forward-slash relative path (`f18/t116.ithmb`).
 */
export function normalizeCachePath(rawPath: string): { normalizedKey: string; basenameKey: string } {
  const cleaned = rawPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^:+/, '')
    .replace(/:/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
  const lower = cleaned.toLowerCase();
  const parts = lower.split('/').filter(Boolean);
  const basenameKey = parts[parts.length - 1] ?? lower;
  const normalizedKey = parts.length >= 2 ? `${parts[parts.length - 2]}/${basenameKey}` : basenameKey;
  return { normalizedKey, basenameKey };
}

/**
 * Extracts a clean basename from HFS (`Macintosh HD:Users:...:foo.jpg`),
 * POSIX (`/Users/.../foo.jpg`), or Windows (`C:\Users\...\foo.jpg`) paths.
 */
export function extractOriginalFilename(fullPath: string): string {
  const trimmed = fullPath.trim();
  const segments = trimmed.split(/[:/\\]/).filter(Boolean);
  return segments[segments.length - 1] ?? trimmed;
}

function parseMhni(bytes: Uint8Array, view: DataView, mhniOffset: number): PhotoThumbnailRef | null {
  if (readTag(bytes, mhniOffset) !== 'mhni') return null;
  if (mhniOffset + 36 > bytes.length) return null;

  const headerLen = view.getUint32(mhniOffset + 4, true);
  const totalLen = view.getUint32(mhniOffset + 8, true);
  const numChildren = view.getUint32(mhniOffset + 12, true);
  const correlationId = view.getUint32(mhniOffset + 16, true);
  const offset = view.getUint32(mhniOffset + 20, true);
  const byteSize = view.getUint32(mhniOffset + 24, true);
  const height = view.getUint16(mhniOffset + 32, true);
  const width = view.getUint16(mhniOffset + 34, true);

  let rawPath = '';
  if (headerLen < 36) return null;
  let childOff = mhniOffset + headerLen;
  const limit = Math.min(mhniOffset + totalLen, bytes.length);

  for (let i = 0; i < numChildren && childOff + 16 <= limit; i++) {
    const tag = readTag(bytes, childOff);
    const cHdr = view.getUint32(childOff + 4, true);
    const cTot = view.getUint32(childOff + 8, true);
    if (cTot < 16) break;
    if (tag === 'mhod') {
      const mtype = view.getUint16(childOff + 12, true);
      if (mtype === 3) {
        const str = decodeMhodString(bytes, view, childOff, cHdr, Math.min(childOff + cTot, limit));
        if (str) rawPath = str;
      }
    }
    childOff += cTot;
  }

  if (!rawPath) return null;
  const { normalizedKey, basenameKey } = normalizeCachePath(rawPath);
  return {
    correlationId,
    offset,
    byteSize,
    width,
    height,
    rawPath,
    normalizedKey,
    basenameKey,
  };
}

export function isPhotoDatabaseBuffer(buffer: ArrayBuffer | Uint8Array): boolean {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return bytes.length >= 24 && readTag(bytes, 0) === 'mhfd';
}

export function parsePhotoDatabase(buffer: ArrayBuffer | Uint8Array): ParsedPhotoDatabase {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (!isPhotoDatabaseBuffer(bytes)) {
    throw new Error('Invalid Photo Database: missing "mhfd" header.');
  }

  const rootHeaderLen = view.getUint32(4, true);
  const numDatasets = view.getUint32(16, true);

  const images: PhotoDbImage[] = [];
  const albums: PhotoDbAlbum[] = [];
  const formats: PhotoDbFormat[] = [];

  if (rootHeaderLen < 24 || rootHeaderLen > bytes.length) {
    return { images, albums, formats, byCachePath: new Map(), byBasename: new Map() };
  }

  let dsOffset = rootHeaderLen;

  for (let d = 0; d < numDatasets && dsOffset + 16 <= bytes.length; d++) {
    const tag = readTag(bytes, dsOffset);
    const dsHdr = view.getUint32(dsOffset + 4, true);
    const dsTot = view.getUint32(dsOffset + 8, true);
    if (tag !== 'mhsd' || dsHdr < 16 || dsTot < dsHdr) break;

    const listOffset = dsOffset + dsHdr;
    if (listOffset + 12 > bytes.length) {
      dsOffset += dsTot;
      continue;
    }

    const listTag = readTag(bytes, listOffset);
    const listHdr = view.getUint32(listOffset + 4, true);
    const listCount = view.getUint32(listOffset + 8, true);

    if (listTag === 'mhli') {
      // Image list
      let itemOff = listOffset + listHdr;
      for (let i = 0; i < listCount && itemOff + 20 <= bytes.length; i++) {
        if (readTag(bytes, itemOff) !== 'mhii') break;
        const iHdr = view.getUint32(itemOff + 4, true);
        const iTot = view.getUint32(itemOff + 8, true);
        const iChildren = view.getUint32(itemOff + 12, true);
        const imageId = view.getUint32(itemOff + 16, true);
        if (iHdr < 20 || iTot < iHdr) break;

        let originalFullPath: string | null = null;
        const thumbnails: PhotoThumbnailRef[] = [];

        let subOff = itemOff + iHdr;
        const itemLimit = Math.min(itemOff + iTot, bytes.length);

        for (let c = 0; c < iChildren && subOff + 16 <= itemLimit; c++) {
          const sTag = readTag(bytes, subOff);
          const sHdr = view.getUint32(subOff + 4, true);
          const sTot = view.getUint32(subOff + 8, true);
          if (sHdr < 12 || sTot < sHdr) break;

          if (sTag === 'mhod') {
            const mtype = view.getUint16(subOff + 12, true);
            if (mtype === 5) {
              // Full-resolution original path container -> mhni -> mhod(type 3)
              const ref = parseMhni(bytes, view, subOff + sHdr);
              if (ref?.rawPath) {
                originalFullPath = ref.rawPath;
              }
            } else if (mtype === 2) {
              // Cached .ithmb thumbnail reference -> mhni
              const ref = parseMhni(bytes, view, subOff + sHdr);
              if (ref) {
                thumbnails.push(ref);
              }
            }
          }
          subOff += sTot;
        }

        images.push({
          imageId,
          originalFullPath,
          originalFilename: originalFullPath ? extractOriginalFilename(originalFullPath) : null,
          thumbnails,
          albumNames: [],
        });

        itemOff += iTot;
      }
    } else if (listTag === 'mhla') {
      // Album list
      let albOff = listOffset + listHdr;
      for (let a = 0; a < listCount && albOff + 24 <= bytes.length; a++) {
        if (readTag(bytes, albOff) !== 'mhba') break;
        const aHdr = view.getUint32(albOff + 4, true);
        const aTot = view.getUint32(albOff + 8, true);
        const numMhod = view.getUint32(albOff + 12, true);
        const numMhia = view.getUint32(albOff + 16, true);
        const albumId = view.getUint32(albOff + 20, true);
        if (aHdr < 24 || aTot < aHdr) break;

        let name = `Album ${a + 1}`;
        const imageIds: number[] = [];

        let subOff = albOff + aHdr;
        const albLimit = Math.min(albOff + aTot, bytes.length);

        for (let m = 0; m < numMhod && subOff + 16 <= albLimit; m++) {
          const sTag = readTag(bytes, subOff);
          const sHdr = view.getUint32(subOff + 4, true);
          const sTot = view.getUint32(subOff + 8, true);
          if (sHdr < 12 || sTot < sHdr) break;
          if (sTag === 'mhod') {
            const mtype = view.getUint16(subOff + 12, true);
            if (mtype === 1) {
              const decoded = decodeMhodString(
                bytes,
                view,
                subOff,
                sHdr,
                Math.min(subOff + sTot, albLimit)
              );
              if (decoded) name = decoded;
            }
          }
          subOff += sTot;
        }

        for (let k = 0; k < numMhia && subOff + 20 <= albLimit; k++) {
          const sTag = readTag(bytes, subOff);
          const sTot = view.getUint32(subOff + 8, true);
          if (sTot === 0) break;
          if (sTag === 'mhia') {
            const imgId = view.getUint32(subOff + 16, true);
            imageIds.push(imgId);
          }
          subOff += sTot;
        }

        albums.push({ albumId, name, imageIds });
        albOff += aTot;
      }
    } else if (listTag === 'mhlf') {
      // Format list
      let fmtOff = listOffset + listHdr;
      for (let f = 0; f < listCount && fmtOff + 24 <= bytes.length; f++) {
        if (readTag(bytes, fmtOff) !== 'mhif') break;
        const fTot = view.getUint32(fmtOff + 8, true);
        const correlationId = view.getUint32(fmtOff + 16, true);
        const imageSize = view.getUint32(fmtOff + 20, true);
        if (fTot === 0) break;
        formats.push({ correlationId, imageSize });
        fmtOff += fTot;
      }
    }

    dsOffset += dsTot;
  }

  // Wire album names back onto images
  const imageById = new Map<number, PhotoDbImage>();
  for (const img of images) {
    imageById.set(img.imageId, img);
  }
  for (const album of albums) {
    for (const imgId of album.imageIds) {
      const img = imageById.get(imgId);
      if (img && !img.albumNames.includes(album.name)) {
        img.albumNames.push(album.name);
      }
    }
  }

  // Build fast cache-path & basename lookup maps
  const byCachePath = new Map<string, Array<{ image: PhotoDbImage; thumb: PhotoThumbnailRef }>>();
  const byBasename = new Map<string, Array<{ image: PhotoDbImage; thumb: PhotoThumbnailRef }>>();

  for (const image of images) {
    for (const thumb of image.thumbnails) {
      const pathArr = byCachePath.get(thumb.normalizedKey) ?? [];
      pathArr.push({ image, thumb });
      byCachePath.set(thumb.normalizedKey, pathArr);

      const baseArr = byBasename.get(thumb.basenameKey) ?? [];
      baseArr.push({ image, thumb });
      byBasename.set(thumb.basenameKey, baseArr);
    }
  }

  return { images, albums, formats, byCachePath, byBasename };
}
