/**
 * A light clip of every Instagram video, for the map: silent, the first few seconds,
 * small. The full video beside it is only fetched when somebody asks to watch it.
 *
 *   node --experimental-strip-types scripts/instagram-clips.ts
 *
 * For each video in src/content/instagram/posts.json with no `clip` it writes
 * <n>-clip.mp4 beside <n>.mp4 and records its address. Those two places, posts.json and
 * assets/photos/instagram, are all it reads. New imports get theirs from
 * scripts/instagram.ts, which takes the ffmpeg arguments from here.
 */
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIP } from '../src/admin/video-rules.ts';

/** /photos/instagram/<id>/<n>.mp4 → /photos/instagram/<id>/<n>-clip.mp4 */
export const clipOf = (video: string) => video.replace(/\.mp4$/, '-clip.mp4');

/** What ffmpeg is asked for, to the same numbers as the clips a phone makes (CLIP in video-rules.ts). */
export function clipArgs(from: string, to: string): string[] {
  const { side, bitrate, secs, fps } = CLIP;
  return [
    '-y', '-v', 'error', '-i', from, '-t', String(secs),
    // The picture only: no sound, no tags, no chapters, nothing that says what made it.
    '-map', '0:v:0', '-an', '-sn', '-dn', '-map_metadata', '-1', '-map_chapters', '-1', '-metadata:s:v:0', 'encoder=',
    // Longer side brought down to `side`, never up; both sides even, as H.264 needs.
    '-vf', `scale='if(gte(iw,ih),trunc(min(${side},iw)/2)*2,-2)':'if(gte(iw,ih),-2,trunc(min(${side},ih)/2)*2)',setsar=1`,
    '-fpsmax', String(fps),
    '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
    '-b:v', String(bitrate), '-maxrate', String(bitrate * 1.5), '-bufsize', String(bitrate * 2),
    // x264 signs its work inside the picture data (SEI, unit type 6): taken out.
    '-bsf:v', 'filter_units=remove_types=6',
    '-fflags', '+bitexact', '-flags:v', '+bitexact', '-movflags', '+faststart',
    '-f', 'mp4', to,
  ];
}

interface Media { src: string; video?: boolean; clip?: string }

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const json = join(root, 'src/content/instagram/posts.json');
  let text = readFileSync(json, 'utf8');
  const posts = JSON.parse(text) as { id: string; media: Media[] }[];
  let failed = 0;

  for (const m of posts.flatMap((p) => p.media)) {
    if (!m.video || m.clip) continue;
    if (!/^\/photos\/instagram\/\d+\/\d+\.mp4$/.test(m.src)) { console.error(`skipped, not an address this knows: ${m.src}`); failed++; continue; }
    const clip = clipOf(m.src);
    const full = join(root, 'assets', m.src);
    const file = join(root, 'assets', clip);
    if (!existsSync(file)) {
      // Under another name until it is whole, so a run cut short leaves no half a clip.
      const r = spawnSync('ffmpeg', clipArgs(full, `${file}.part`), { encoding: 'utf8' });
      if (r.status !== 0) {
        rmSync(`${file}.part`, { force: true });
        console.error(`no clip for ${m.src}: ${(r.error?.message ?? r.stderr).slice(-400)}`);
        failed++;
        continue;
      }
      renameSync(`${file}.part`, file);
    }
    // Put in as text, so the rest of the file stays byte for byte as it was.
    const was = JSON.stringify(m);
    if (text.split(was).length !== 2) { console.error(`posts.json isn't laid out as expected around ${m.src}`); failed++; continue; }
    text = text.replace(was, () => JSON.stringify({ ...m, clip }));
    console.log(`${clip}  ${Math.round(statSync(file).size / 1024)} KB (full video ${Math.round(statSync(full).size / 1024)} KB)`);
  }
  writeFileSync(json, text);
  if (failed) process.exitCode = 1;
}

// Imported by scripts/instagram.ts for the arguments alone.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
