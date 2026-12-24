import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { cleanPhoto } from '../../scripts/clean-photo.ts';
import { cleanJpeg } from './jpeg.ts';

// A made-up position in the middle of Kansas, written into the test pictures the way a phone writes it.
const GPS = { GPSLatitudeRef: 'N', GPSLatitude: '38/1 36/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '98/1 24/1 0/1' };
const blank = () => sharp({ create: { width: 40, height: 20, channels: 3, background: '#7a8a9a' } });
const has = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(Buffer.from(text, 'latin1'));
/** The tag that points at a file's GPS block, in either byte order. */
const gpsTag = (exif?: Buffer) => !!exif && (exif.includes(Buffer.from([0x88, 0x25])) || exif.includes(Buffer.from([0x25, 0x88])));

test('a photograph comes out with nothing but the picture in it, the right way up', async () => {
  // Taken on its side, with a position and the camera's name inside.
  const src = await blank().withMetadata({ orientation: 6 }).withExifMerge({ IFD0: { Make: 'TestCam' }, IFD3: GPS }).jpeg().toBuffer();
  const before = await sharp(src).metadata();
  assert.ok(gpsTag(before.exif), 'the test picture should carry a position');
  assert.equal(before.orientation, 6);

  const out = await cleanPhoto(src);
  const after = await sharp(Buffer.from(out.bytes)).metadata();
  assert.equal(out.ext, '.jpg');
  assert.equal(after.exif, undefined);
  assert.equal(after.xmp, undefined);
  assert.equal(after.iptc, undefined);
  for (const mark of ['Exif', 'TestCam', 'GPS']) assert.equal(has(out.bytes, mark), false, mark);
  // Upright: the note saying "turn me" is gone, so the picture itself has been turned.
  assert.deepEqual([out.width, out.height], [20, 40]);
  assert.deepEqual([after.width, after.height], [20, 40]);
  // And it is still a picture the site's own check accepts.
  assert.deepEqual([cleanJpeg(out.bytes).width, cleanJpeg(out.bytes).height], [20, 40]);
});

test('the other formats a phone hands over are cleaned the same way', async () => {
  const png = await blank().withExif({ IFD3: GPS }).png().toBuffer();
  assert.ok(gpsTag((await sharp(png).metadata()).exif));
  const cleanPng = await cleanPhoto(png);
  assert.equal(cleanPng.ext, '.png');
  assert.equal((await sharp(Buffer.from(cleanPng.bytes)).metadata()).exif, undefined);
  assert.equal(has(cleanPng.bytes, 'eXIf'), false);

  const webp = await blank().withExif({ IFD3: GPS }).webp().toBuffer();
  assert.ok(gpsTag((await sharp(webp).metadata()).exif));
  const cleanWebp = await cleanPhoto(webp);
  assert.equal(cleanWebp.ext, '.webp');
  assert.equal((await sharp(Buffer.from(cleanWebp.bytes)).metadata()).exif, undefined);
  assert.equal(has(cleanWebp.bytes, 'EXIF'), false);

  // Anything else that can be read at all becomes a JPEG.
  const tiff = await blank().withExif({ IFD3: GPS }).tiff().toBuffer();
  const cleanTiff = await cleanPhoto(tiff);
  assert.equal(cleanTiff.ext, '.jpg');
  assert.equal((await sharp(Buffer.from(cleanTiff.bytes)).metadata()).exif, undefined);
});

test('a file that is not a picture is refused, not copied', async () => {
  await assert.rejects(cleanPhoto(new TextEncoder().encode('not a picture at all')));
  await assert.rejects(cleanPhoto(new Uint8Array(0)));
  const jpeg = await blank().jpeg().toBuffer();
  await assert.rejects(cleanPhoto(jpeg.subarray(0, 40)));
});

test('the upload’s own limits still hold when nobody lifts them', async () => {
  const wide = await sharp({ create: { width: 4100, height: 10, channels: 3, background: '#000000' } }).jpeg().toBuffer();
  assert.throws(() => cleanJpeg(wide), /dimensions are too large/);
  assert.equal(cleanJpeg(wide, { maxEdge: Infinity }).width, 4100);
  assert.equal((await cleanPhoto(wide)).width, 4100);
});
