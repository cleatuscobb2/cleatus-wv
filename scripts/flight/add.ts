/**
 * Puts a bought clip into a trip as a flight between two of its photographs.
 *
 *   node --experimental-strip-types scripts/flight/add.ts <trip> <clip.mp4> </photos/…/from.jpg> </photos/…/to.jpg>
 *
 * It costs nothing and sends nothing anywhere: buying the clip is buy.mjs. It needs Python with
 * OpenCV, and ffmpeg. The clip is fitted (fit.py), packed the way the site's own videos are, and
 * held to the same check; then its parts go in assets/video/flights/<trip>, and what it joins in
 * src/content/flights/<trip>.json, which is what the reel maker offers (src/admin/reel-media.ts).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ALL_FORMATS, BufferSource, BufferTarget, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output } from 'mediabunny';
import { checkWhole } from '../../src/admin/mp4.ts';
import { flightsPath } from '../../src/admin/reel-media.ts';
import { FLY_SECS, REEL_FPS, type Flight } from '../../src/admin/reel.ts';
import { partsOf } from '../../src/admin/video-rules.ts';

const [trip, clip, from, to] = process.argv.slice(2);
const root = resolve(import.meta.dirname, '../..');
if (!/^[a-z0-9-]+$/.test(trip ?? '') || !existsSync(join(root, `src/content/trips/${trip}.mdx`))) throw new Error('which trip?');
for (const p of [from, to]) if (!p?.startsWith('/photos/') || !existsSync(join(root, 'assets', p))) throw new Error(`no such photograph: ${p}`);

/** The same pictures in a new file with nothing else in it: what ffmpeg writes says which ffmpeg it was. */
async function packed(file: string): Promise<Uint8Array> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(readFileSync(file)) });
  const track = (await input.getPrimaryVideoTrack())!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new EncodedVideoPacketSource('avc');
  output.addVideoTrack(source, { frameRate: REEL_FPS });
  output.setMetadataTags({});
  await output.start();
  const meta = { decoderConfig: (await track.getDecoderConfig())! };
  for await (const packet of new EncodedPacketSink(track).packets()) await source.add(packet, meta);
  await output.finalize();
  return new Uint8Array(output.target.buffer!);
}

const work = mkdtempSync(join(tmpdir(), 'flight-'));
try {
  const fitted = join(work, 'fitted.mp4');
  const said = execFileSync('python', [join(import.meta.dirname, 'fit.py'), clip, join(root, 'assets', from), join(root, 'assets', to), fitted, String(FLY_SECS), 'ffmpeg'], { encoding: 'utf8' });
  const file = await packed(fitted);
  const facts = checkWhole(file);
  if (facts.w !== 1280 || facts.h !== 720 || facts.sound || Math.abs(facts.secs - FLY_SECS) > 0.05) throw new Error(`not a flight: ${JSON.stringify(facts)}`);

  const path = join(root, flightsPath(trip));
  const flights: Flight[] = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [];
  const dir = join(root, 'assets/video/flights', trip);
  mkdirSync(dir, { recursive: true });
  // Never a number there has been: a browser may still have the old video under it.
  const number = Math.max(0, ...readdirSync(dir).map((f) => parseInt(f, 10) || 0), ...flights.map((f) => parseInt(f.video.split('/').pop()!, 10))) + 1;
  const name = `${String(number).padStart(2, '0')}.mp4`;
  partsOf(file.length).forEach(({ start, end }, i) => writeFileSync(join(dir, `${name}.p${String(i + 1).padStart(2, '0')}`), file.subarray(start, end)));
  const flight: Flight = { video: `/video/flights/${trip}/${name}`, from, to, ...JSON.parse(said) };
  mkdirSync(join(path, '..'), { recursive: true });
  // The newest for a pair is the one that is used.
  writeFileSync(path, `${JSON.stringify([...flights.filter((f) => f.from !== from || f.to !== to), flight], null, 2)}\n`);
  console.log(`${flight.video}: ${facts.secs} seconds, ${Math.round(file.length / 1000)} KB, ${said.trim()}`);
} finally { rmSync(work, { recursive: true, force: true }); }
