/**
 * Makes the three files the site keeps for a video, here in the browser, before anything is sent.
 *
 * A video straight off a phone is no use to the site as it is: it is far too big, it is often
 * in a format half the world's browsers cannot play, and it carries where it was filmed in its
 * hidden data. So nothing of the original is ever uploaded. It is read and encoded again:
 *
 *   the still   one frame, as a JPEG: what stands in for the video wherever a photo would
 *   the clip    its first few seconds, small and silent: the light one, for the map
 *   the full    the whole of it at 720p with its sound: fetched only when somebody plays it
 *
 * The new files are written from nothing but the pictures and the sound (`tags: {}`): no
 * place, no camera, no names. The server checks that for itself and refuses a file that
 * carries anything else (../../mp4.ts); the same check runs here first, so a refusal is said
 * before the upload and not after it.
 *
 * The work is done by the browser's own video encoder (WebCodecs), driven by Mediabunny. This
 * module is the only one that loads Mediabunny, and the picture editor loads this module only
 * when a video is chosen.
 */
import {
  BlobSource, BufferTarget, CanvasSink, Conversion, ConversionCanceledError, Input, MATROSKA, MP4, Mp4OutputFormat, Output, QTFF, WEBM,
  canEncodeVideo, type ConversionAudioOptions,
} from 'mediabunny';
import { CLIP, FULL, MAX_VIDEO_SECS, clock, fitWithin } from '../../video-rules.ts';

export interface PreparedVideo {
  /** The still, a JPEG the size of the full video. */
  poster: Blob;
  /** The light one for the map: MP4, no sound. */
  clip: Uint8Array;
  /** The whole video: MP4, H.264 with AAC sound when the video had any and this browser could keep it. */
  full: Uint8Array;
  w: number;
  h: number;
  secs: number;
  /** False when the video had no sound, or this browser could not keep it. */
  sound: boolean;
  /** True when it had sound and this browser could not keep it. */
  soundLost: boolean;
}

/** Why a video cannot be used, in words fit to show beside its name. */
export class VideoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VideoError';
  }
}

/** The video was stopped part-way, on purpose (`signal`). Nothing was made, and nothing needs saying. */
export class VideoStopped extends Error {
  constructor() {
    super('stopped');
    this.name = 'VideoStopped';
  }
}

const CANNOT = 'This browser can’t prepare video. Try the phone’s main browser, up to date, or add it from the laptop.';

async function convert(
  input: Input, video: Record<string, unknown>, audio: ConversionAudioOptions, end: number | undefined, onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; conversion: Conversion }> {
  if (signal?.aborted) throw new VideoStopped();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input, output, tracks: 'primary',
    // Always encoded again, never copied: the size and the format are ours, and nothing rides along in the old stream.
    // Any turn the phone recorded is drawn into the frames, so the width and height are the real ones.
    video: { codec: 'avc', fit: 'contain', forceTranscode: true, allowTransformationMetadata: false, keyFrameInterval: 2, ...video },
    audio,
    ...(end != null ? { trim: { end } } : {}),
    // Nothing descriptive is carried over: the default would copy the original's tags, its place among them.
    tags: {},
    showWarnings: false,
  });
  if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.isVideoTrack())) throw new VideoError(CANNOT);
  conversion.onProgress = (p) => onProgress(p);
  const stop = () => { void conversion.cancel(); };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    await conversion.execute();
  } catch (e) {
    if (e instanceof ConversionCanceledError || signal?.aborted) throw new VideoStopped();
    throw e;
  } finally {
    signal?.removeEventListener('abort', stop);
  }
  const buffer = output.target.buffer;
  if (!buffer) throw new VideoError(CANNOT);
  return { bytes: new Uint8Array(buffer), conversion };
}

/**
 * Reads `file` and makes the still, the clip and the full video. `onProgress` is told how far
 * along it is, 0 to 1. Throws a VideoError when the file cannot be used, with why, and a
 * VideoStopped when `signal` stops it part-way.
 */
export async function prepareVideo(file: Blob, onProgress: (done: number) => void = () => {}, signal?: AbortSignal): Promise<PreparedVideo> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') throw new VideoError(CANNOT);
  // The kinds of file a phone or a camera makes: MP4, QuickTime (.mov), WebM and Matroska. Naming them,
  // and not "everything", leaves the readers for sound-only formats out of what the page downloads.
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] });
  try {
    let track;
    let from = 0;
    let secs = 0;
    try {
      track = await input.getPrimaryVideoTrack();
      if (track) {
        // A recording doesn't always start at nought: its length is from its first picture to its end.
        from = Math.max(0, await track.getFirstTimestamp());
        secs = (await input.computeDuration()) - from;
      }
    } catch {
      throw new VideoError('This file isn’t a video the site can read.');
    }
    if (!track || !(secs > 0)) throw new VideoError('This file isn’t a video the site can read.');
    if (secs > MAX_VIDEO_SECS + 0.5) {
      throw new VideoError(`This video is ${clock(secs)} long. The site takes up to ${clock(MAX_VIDEO_SECS)}: trim it on the phone first.`);
    }
    if (!(await track.canDecode())) throw new VideoError('This browser can’t open this kind of video. Try the phone’s main browser, or add it from the laptop.');

    // A track may carry a name of its own ("Director's cut", or whatever an app wrote there), and the
    // converting would copy it into the new file whatever `tags` says. Nothing asks for it, so it reads as none.
    // (Mediabunny hands back the same track objects every time, so the conversions below see this.)
    for (const each of await input.getTracks()) each.getName = async () => null;

    const full = fitWithin(track.displayWidth, track.displayHeight, FULL.side);
    const clip = fitWithin(track.displayWidth, track.displayHeight, CLIP.side);
    if (!(await canEncodeVideo('avc', { width: full.w, height: full.h, bitrate: FULL.bitrate }))) throw new VideoError(CANNOT);

    // A slow-motion or 60-a-second video is brought down to 30; anything slower keeps its own pace.
    const rate = (await track.computePacketStats(120)).averagePacketRate;
    const fps = (cap: number) => (rate > cap + 1 ? { frameRate: cap } : {});

    // The still: a frame from a second in (or the middle of a very short one), where a phone has usually settled.
    const sink = new CanvasSink(track, { width: full.w, height: full.h, fit: 'contain' });
    const frame = await sink.getCanvas(from + Math.min(1, secs / 2));
    if (!frame) throw new VideoError('This file isn’t a video the site can read.');
    const poster = await jpegOf(frame.canvas);
    if (signal?.aborted) throw new VideoStopped();
    onProgress(0.04);

    const small = await convert(
      input, { width: clip.w, height: clip.h, bitrate: CLIP.bitrate, ...fps(CLIP.fps) }, { discard: true },
      from + Math.min(secs, CLIP.secs), (p) => onProgress(0.04 + p * 0.11), signal,
    );

    // The sound is kept as AAC. A phone's own sound already is, and is copied as it stands: asking for a
    // bitrate would have it encoded again, which an iPhone before iOS 26 cannot do, and the sound would be
    // lost. Any other kind is encoded where this browser can, and left out where it can't.
    const audioTrack = await input.getPrimaryAudioTrack();
    const already = (await audioTrack?.getCodec()) === 'aac';
    const whole = await convert(
      input, { width: full.w, height: full.h, bitrate: FULL.bitrate, ...fps(FULL.fps) },
      { codec: 'aac', ...(already ? {} : { bitrate: FULL.audioBitrate }) },
      undefined, (p) => onProgress(0.15 + p * 0.85), signal,
    );
    const sound = whole.conversion.utilizedTracks.some((t) => t.isAudioTrack());
    onProgress(1);
    return { poster, clip: small.bytes, full: whole.bytes, w: full.w, h: full.h, secs: Math.round(secs * 10) / 10, sound, soundLost: Boolean(audioTrack) && !sound };
  } finally {
    input.dispose();
  }
}

function jpegOf(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new VideoError(CANNOT))), 'image/jpeg', 0.86));
}
