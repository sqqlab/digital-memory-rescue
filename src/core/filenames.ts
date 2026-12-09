/**
 * Filename sanitization and collision-safe deduplication for ZIP & single-file exports.
 */

const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function sanitizeFilename(name: string, fallback = 'recovered_photo.jpg'): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  if (cleaned.length === 0) return fallback;

  // Guard against Windows reserved device names (CON, PRN, AUX, NUL, COM1..9, LPT1..9)
  const { stem, ext } = splitStemAndExt(cleaned);
  const safeStem = WINDOWS_RESERVED_RE.test(stem) ? `_${stem}` : stem;
  const combined = `${safeStem}${ext}`;

  // Cap overly long filenames while preserving extension so macOS/Windows unzip never fails
  if (combined.length > 140) {
    const maxStem = Math.max(12, 140 - ext.length);
    return `${safeStem.slice(0, maxStem)}${ext}`;
  }
  return combined;
}

export function splitStemAndExt(filename: string): { stem: string; ext: string } {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return { stem: filename, ext: '' };
  return {
    stem: filename.slice(0, dot),
    ext: filename.slice(dot),
  };
}

/**
 * Strips known image extensions (`.jpg`, `.jpeg`, `.png`, `.ithmb`) so users can edit
 * clean base names inline while the selected output format controls the saved extension.
 */
export function stripImageExtension(filename: string): string {
  return filename.replace(/\.(jpe?g|png|ithmb)$/i, '').trim();
}

/**
 * Builds the final export filename by combining a sanitized user-edited name with
 * the target extension (`.jpg` or `.png`).
 */
export function buildExportFilename(
  rawName: string,
  targetExt: 'jpg' | 'png',
  fallbackStem = 'recovered_photo'
): string {
  const stripped = stripImageExtension(rawName);
  const safeStem = sanitizeFilename(stripped, fallbackStem);
  return `${safeStem}.${targetExt}`;
}

/**
 * Ensures every filename in an export batch is unique (case-insensitive)
 * by appending ` (2)`, ` (3)`, etc. before the file extension.
 */
export function deduplicateFilenames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((raw) => {
    const safe = sanitizeFilename(raw);
    const key = safe.toLowerCase();
    const count = seen.get(key) ?? 0;
    if (count === 0) {
      seen.set(key, 1);
      return safe;
    }

    const { stem, ext } = splitStemAndExt(safe);
    let suffix = count + 1;
    let candidate = `${stem} (${suffix})${ext}`;
    while (seen.has(candidate.toLowerCase())) {
      suffix++;
      candidate = `${stem} (${suffix})${ext}`;
    }
    seen.set(key, suffix);
    seen.set(candidate.toLowerCase(), 1);
    return candidate;
  });
}
