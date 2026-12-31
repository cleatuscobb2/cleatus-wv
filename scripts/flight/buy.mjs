/**
 * Buys one AI clip from one photograph to another, through Vercel's AI Gateway. README.md has the way
 * to use it. It costs money, so it does nothing but say so until it is given --spend.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const MODEL = 'google/veo-3.1-fast-generate-001';
const SECS = 6;
const PRICE = 0.1; // dollars a second, 720p without sound (30 December 2026)
const spend = process.argv.includes('--spend');
const [from, to, out, way] = process.argv.slice(2).filter((a) => a !== '--spend');
if (!way || ![from, to].every((f) => existsSync(f))) throw new Error('buy.mjs <from.jpg> <to.jpg> <out.mp4> "<the way the camera goes>" [--spend]');
if (existsSync(out)) throw new Error(`${out} is there already`);

const prompt = `Fast first-person drone flight. ${way} The air stays clear and every part of the scene stays sharp and visible the whole way. One unbroken shot with real parallax, photorealistic.`;
console.log(`${MODEL}, ${SECS} seconds: about $${(SECS * PRICE).toFixed(2)}\n${prompt}`);
if (!spend) { console.log('Nothing was sent or spent. Add --spend to buy it.'); process.exit(); }

/** The middle of the photograph at the clip's own shape, with nothing that a file can say besides. */
const frame = (file) => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720', '-map_metadata', '-1', '-q:v', '2', '-f', 'mjpeg', '-'], { maxBuffer: 2e7 });
const balance = async () => (await (await fetch('https://ai-gateway.vercel.sh/v1/credits', { headers: { Authorization: `Bearer ${process.env.VERCEL_OIDC_TOKEN}` } })).json()).balance;

const { experimental_generateVideo: generateVideo } = await import('ai');
const before = await balance();
const { videos, warnings } = await generateVideo({
  model: MODEL, prompt,
  frameImages: [{ image: frame(from), frameType: 'first_frame' }, { image: frame(to), frameType: 'last_frame' }],
  aspectRatio: '16:9', resolution: '1280x720', duration: SECS, generateAudio: false,
  maxRetries: 0, // a second try would be paid for too
  providerOptions: {
    gateway: { zeroDataRetention: true, disallowPromptTraining: true },
    vertex: { negativePrompt: 'fog, mist filling the frame, fade, dissolve, crossfade, white flash, cut, people, text' },
  },
});
writeFileSync(out, videos[0].uint8Array);
console.log(`${out} saved. Credit: $${before} before, $${await balance()} after.`, ...warnings);
