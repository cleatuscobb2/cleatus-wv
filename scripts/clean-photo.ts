/**
 * A photograph on its way into the repository, with everything but the picture
 * taken out of it.
 *
 * A file straight off a camera or phone carries EXIF, and EXIF can carry the
 * exact position of where it was taken. assets/photos is committed and public,
 * so a copied original would publish that position whatever the site's own
 * checks decided about it. Nothing is copied: every photograph is redrawn
 * upright and written out afresh, the way the admin's uploader does it
 * (src/admin/photo-client.ts, src/admin/jpeg.ts), and then checked.
 *
 * Laptop only: this needs sharp, which the hosted admin never loads.
 */
import sharp from 'sharp';
import { cleanJpeg } from '../src/admin/jpeg.ts';

export interface Cleaned {
  bytes: Uint8Array;
  /** The extension the cleaned file should carry: a phone's HEIC comes out as a JPEG. */
  ext: '.jpg' | '.png' | '.webp';
  width: number;
  height: number;
}

// Long enough that the picture's own bytes won't spell them by chance, even in a large file.
const MARKS = ['Exif\0\0', '<x:xmpmeta', 'http://ns.adobe.com/xap', 'Photoshop 3.0'].map((s) => Buffer.from(s, 'latin1'));

/** Throws when the file can't be read as an image, or when anything but the picture survives. */
export async function cleanPhoto(input: Uint8Array): Promise<Cleaned> {
  const format = (await sharp(input).metadata()).format;
  // Upright first: the note that says which way up it is goes out with the rest.
  const upright = sharp(input, { failOn: 'error' }).rotate();
  let bytes: Uint8Array;
  let ext: Cleaned['ext'];
  if (format === 'png') { bytes = await upright.png().toBuffer(); ext = '.png'; }
  else if (format === 'webp') { bytes = await upright.webp({ quality: 92 }).toBuffer(); ext = '.webp'; }
  else {
    // sharp leaves metadata out unless asked to keep it; cleanJpeg then cuts every metadata segment regardless.
    const jpeg = await upright.jpeg({ quality: 92, mozjpeg: true }).toBuffer();
    bytes = cleanJpeg(jpeg, { maxBytes: Infinity, maxEdge: Infinity }).bytes;
    ext = '.jpg';
  }
  const out = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const meta = await sharp(out).metadata();
  if (meta.exif || meta.xmp || meta.iptc || MARKS.some((m) => out.includes(m))) throw new Error('metadata survived the cleaning');
  if (!meta.width || !meta.height) throw new Error('not a complete image');
  return { bytes, ext, width: meta.width, height: meta.height };
}
