/**
 * A save, from the plan to the reel on the site: make the tall cut, then the wide one, send both,
 * and one request that publishes them. Making takes minutes on a phone, so whatever is finished is
 * put in `kept` at once, and trying again (or stopping, and coming back to the same plan) goes on
 * from there: a failure to send never makes a cut again.
 *
 * The steps are passed in, so the order and what is kept can be tested without a browser.
 */
import type { Reel, ReelPlan, Shape } from '../../reel.ts';
import { AdminError, reasonOf } from '../../ui/api.ts';
import { VideoRefused } from '../video/upload.ts';
import type { MadeCut } from './make.ts';
import { filesOf, type CutSent } from './send.ts';

/** What is finished so far, for one plan. */
export interface Kept { tall?: MadeCut; wide?: MadeCut; sent: { tall?: CutSent; wide?: CutSent } }
export const nothingKept = (): Kept => ({ sent: {} });

export type Step = 'tall' | 'wide' | 'send' | 'save';
export const STEPS: readonly Step[] = ['tall', 'wide', 'send', 'save'];
/** The step it is at, and how far through it (0 to 1). */
export interface Along { step: Step; done: number }

export interface Answer { commit?: string | null; versions?: Record<string, string>; reel?: Reel | null }
export interface SaveBody { trip: string; version: string | null; plan: ReelPlan; tall: CutSent; wide: CutSent }

export interface Doing {
  make(plan: ReelPlan, shape: Shape, onProgress: (done: number) => void, signal: AbortSignal): Promise<MadeCut>;
  send(cut: MadeCut, shape: Shape, onFile: (n: number) => void, signal: AbortSignal): Promise<CutSent>;
  save(body: SaveBody): Promise<Answer>;
}

const BOTH = ['tall', 'wide'] as const;

export async function publish(
  what: { trip: string; version: string | null; plan: ReelPlan }, kept: Kept, doing: Doing, onAlong: (a: Along) => void, signal: AbortSignal,
): Promise<Answer> {
  for (const shape of BOTH) {
    if (kept[shape]) continue;
    onAlong({ step: shape, done: 0 });
    const cut = await doing.make(what.plan, shape, (done) => { if (!signal.aborted) onAlong({ step: shape, done }); }, signal);
    signal.throwIfAborted();
    kept[shape] = cut;
  }

  const files = filesOf(kept.tall!) + filesOf(kept.wide!);
  let before = 0;
  onAlong({ step: 'send', done: 0 });
  for (const shape of BOTH) {
    const cut = kept[shape]!;
    try {
      kept.sent[shape] ??= await doing.send(cut, shape, (n) => { if (!signal.aborted) onAlong({ step: 'send', done: (before + n) / files }); }, signal);
    } catch (e) {
      // The site won't take this one however often it is sent, so the next try makes it again.
      if (e instanceof VideoRefused) delete kept[shape];
      throw e;
    }
    signal.throwIfAborted();
    before += filesOf(cut);
  }

  onAlong({ step: 'save', done: 0 });
  try {
    return await doing.save({ ...what, tall: kept.sent.tall!, wide: kept.sent.wide! });
  } catch (e) {
    // Receipts run out, and a refusal may be about them: the next try sends the same cuts again for new ones.
    if (e instanceof AdminError && e.status !== 409) kept.sent = {};
    throw e;
  }
}

/** Why a save stopped, in words, and whether trying again could help. */
export interface Failure { text: string; again: boolean; conflict?: boolean }

export function failureOf(e: unknown, { hosted, plan }: { hosted: boolean; plan: 'kept' | 'lost' }): Failure {
  const not = hosted ? 'Nothing was published' : 'Nothing was saved';
  if (e instanceof AdminError && e.status === 409) {
    return {
      again: false, conflict: true,
      text: `${not}: the reel was changed somewhere else since you opened this page. `
        + (plan === 'kept' ? 'Reload the page to go on. What you made here is kept, and you can choose which one to use.' : 'Look at that one in another tab before you leave this page: what you made here is only on this page.'),
    };
  }
  if (e instanceof AdminError && e.status === 404) return { again: true, text: `${not}: you’ve been signed out. Sign in again in another tab, then press Try again.` };
  const why = reasonOf(e);
  return { again: true, text: `${not}: ${why}${/[.!?]$/.test(why) ? '' : '.'}` };
}
