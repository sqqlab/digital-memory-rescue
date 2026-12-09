/**
 * Synthetic iPod Photo Cache fixture generator for:
 *  1) Automated unit tests of Photo Database (`mhfd`) + `.ithmb` decoding
 *  2) The built-in 1-click "Try Sample Roll" mode so portfolio reviewers without
 *     real `.ithmb` files experience the exact same binary parsing pipeline.
 */

function writeTag(buf: Uint8Array, offset: number, tag: string): void {
  for (let i = 0; i < 4; i++) buf[offset + i] = tag.charCodeAt(i);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildMhodString(mtype: number, text: string): Uint8Array {
  const encoded = new TextEncoder().encode(text);
  const headerLen = 24;
  const payloadLen = 12 + encoded.length;
  const totalLen = headerLen + payloadLen;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);
  writeTag(buf, 0, 'mhod');
  view.setUint32(4, headerLen, true);
  view.setUint32(8, totalLen, true);
  view.setUint16(12, mtype, true);
  view.setUint32(headerLen, encoded.length, true);
  view.setUint32(headerLen + 4, 1, true); // UTF-8
  buf.set(encoded, headerLen + 12);
  return buf;
}

function buildMhni(opts: {
  correlationId: number;
  offset: number;
  byteSize: number;
  width: number;
  height: number;
  path: string;
}): Uint8Array {
  const child = buildMhodString(3, opts.path);
  const headerLen = 76;
  const totalLen = headerLen + child.length;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);
  writeTag(buf, 0, 'mhni');
  view.setUint32(4, headerLen, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, 1, true); // 1 mhod child
  view.setUint32(16, opts.correlationId, true);
  view.setUint32(20, opts.offset, true);
  view.setUint32(24, opts.byteSize, true);
  view.setUint16(32, opts.height, true);
  view.setUint16(34, opts.width, true);
  buf.set(child, headerLen);
  return buf;
}

function wrapMhodContainer(mtype: number, child: Uint8Array): Uint8Array {
  const headerLen = 24;
  const totalLen = headerLen + child.length;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);
  writeTag(buf, 0, 'mhod');
  view.setUint32(4, headerLen, true);
  view.setUint32(8, totalLen, true);
  view.setUint16(12, mtype, true);
  buf.set(child, headerLen);
  return buf;
}

export interface SyntheticPhotoEntry {
  imageId: number;
  originalPath: string;
  cachePath: string;
  correlationId: number;
  offset: number;
  byteSize: number;
  width: number;
  height: number;
}

export interface SyntheticAlbumEntry {
  albumId: number;
  name: string;
  imageIds: number[];
}

/**
 * Builds a spec-compliant Apple `Photo Database` (`mhfd`) binary buffer.
 */
export function buildSyntheticPhotoDatabase(
  photos: SyntheticPhotoEntry[],
  albums: SyntheticAlbumEntry[]
): Uint8Array {
  // 1) mhli (images)
  const mhiiChunks = photos.map((p) => {
    const origContainer = wrapMhodContainer(
      5,
      buildMhni({
        correlationId: 1,
        offset: 0,
        byteSize: p.byteSize,
        width: p.width,
        height: p.height,
        path: p.originalPath,
      })
    );
    const thumbContainer = wrapMhodContainer(
      2,
      buildMhni({
        correlationId: p.correlationId,
        offset: p.offset,
        byteSize: p.byteSize,
        width: p.width,
        height: p.height,
        path: p.cachePath,
      })
    );
    const headerLen = 64;
    const body = concatBytes([origContainer, thumbContainer]);
    const buf = new Uint8Array(headerLen + body.length);
    const view = new DataView(buf.buffer);
    writeTag(buf, 0, 'mhii');
    view.setUint32(4, headerLen, true);
    view.setUint32(8, headerLen + body.length, true);
    view.setUint32(12, 2, true);
    view.setUint32(16, p.imageId, true);
    buf.set(body, headerLen);
    return buf;
  });

  const mhliHeader = new Uint8Array(92);
  const mhliView = new DataView(mhliHeader.buffer);
  writeTag(mhliHeader, 0, 'mhli');
  mhliView.setUint32(4, 92, true);
  mhliView.setUint32(8, photos.length, true);
  const mhli = concatBytes([mhliHeader, ...mhiiChunks]);

  const mhsd1Header = new Uint8Array(96);
  const mhsd1View = new DataView(mhsd1Header.buffer);
  writeTag(mhsd1Header, 0, 'mhsd');
  mhsd1View.setUint32(4, 96, true);
  mhsd1View.setUint32(8, 96 + mhli.length, true);
  mhsd1View.setUint32(12, 1, true);
  const mhsd1 = concatBytes([mhsd1Header, mhli]);

  // 2) mhla (albums)
  const mhbaChunks = albums.map((alb) => {
    const titleMhod = buildMhodString(1, alb.name);
    const mhias = alb.imageIds.map((id) => {
      const m = new Uint8Array(40);
      const mv = new DataView(m.buffer);
      writeTag(m, 0, 'mhia');
      mv.setUint32(4, 40, true);
      mv.setUint32(8, 40, true);
      mv.setUint32(16, id, true);
      return m;
    });
    const headerLen = 64;
    const body = concatBytes([titleMhod, ...mhias]);
    const buf = new Uint8Array(headerLen + body.length);
    const view = new DataView(buf.buffer);
    writeTag(buf, 0, 'mhba');
    view.setUint32(4, headerLen, true);
    view.setUint32(8, headerLen + body.length, true);
    view.setUint32(12, 1, true); // 1 mhod
    view.setUint32(16, alb.imageIds.length, true); // mhia count
    view.setUint32(20, alb.albumId, true);
    buf.set(body, headerLen);
    return buf;
  });

  const mhlaHeader = new Uint8Array(92);
  const mhlaView = new DataView(mhlaHeader.buffer);
  writeTag(mhlaHeader, 0, 'mhla');
  mhlaView.setUint32(4, 92, true);
  mhlaView.setUint32(8, albums.length, true);
  const mhla = concatBytes([mhlaHeader, ...mhbaChunks]);

  const mhsd2Header = new Uint8Array(96);
  const mhsd2View = new DataView(mhsd2Header.buffer);
  writeTag(mhsd2Header, 0, 'mhsd');
  mhsd2View.setUint32(4, 96, true);
  mhsd2View.setUint32(8, 96 + mhla.length, true);
  mhsd2View.setUint32(12, 2, true);
  const mhsd2 = concatBytes([mhsd2Header, mhla]);

  // Root mhfd
  const rootHeader = new Uint8Array(132);
  const rootView = new DataView(rootHeader.buffer);
  writeTag(rootHeader, 0, 'mhfd');
  rootView.setUint32(4, 132, true);
  rootView.setUint32(8, 132 + mhsd1.length + mhsd2.length, true);
  rootView.setUint32(16, 2, true); // 2 datasets
  return concatBytes([rootHeader, mhsd1, mhsd2]);
}
