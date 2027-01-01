/**
 * A save, from the plan to the reel on the site: make the tall cut, then the wide one, send both,
 * and one request that publishes them. Making takes minutes on a phone, so whatever is finished is
 * put in `kept` at once, and trying again (or stopping, and coming back to the same plan) goes on
 * from there: a failure to send never makes a cut again.
 *
 * The steps are passed in, so the order and what is kept can be tested without a browser.
 *
 * The last request is asked again by itself when no answer comes (`ask`): it may have been done and
 * only the answer lost, and the server knows a save it has already made (../../api/reel.ts).
 */
import type { Reel, ReelPlan, Shape } from '../../reel.ts';
import { AdminError, adminPost, reasonOf } from '../../ui/api.ts';
import { VideoRefused, steady, type Sending } from '../video/upload.ts';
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
/** `picked`: the pictures waiting in the trip's file, when the reel was made from them. */
export interface SaveBody { trip: string; version: string | null; plan: ReelPlan; picked?: string[]; tall: CutSent; wide: CutSent }

export interface Doing {
  make(plan: ReelPlan, shape: Shape, onProgress: (done: number) => void, signal: AbortSignal): Promise<MadeCut>;
  send(cut: MadeCut, shape: Shape, onFile: (n: number) => void, signal: AbortSignal): Promise<CutSent>;
  save(body: SaveBody): Promise<Answer>;
}

/** The site never answered the last request, so nobody here can say whether it was done. */
export class Unanswered extends Error {
  constructor(cause: unknown) {
    super('no answer', { cause });
    this.name = 'Unanswered';
  }
}

/** Saves a reel, or takes it off. Tried again when the connection drops or the site is too busy. */
export async function ask(body: SaveBody | { trip: string; version: string | null; remove: true }, sending: Sending = {}): Promise<Answer> {
  try { return await adminPost<Answer>('/api/admin/reel', body, { fetch: steady({ limit: 90_000, ...sending }) }); } catch (e) {
    throw e instanceof AdminError ? e : new Unanswered(e);
  }
}

const BOTH = ['tall', 'wide'] as const;

export async function publish(
  what: Omit<SaveBody, 'tall' | 'wide'>, kept: Kept, doing: Doing, onAlong: (a: Along) => void, signal: AbortSignal,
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
    // Receipts run out: the next try sends the same cuts again for new ones, or makes them again if that is what is wrong.
    const again = e instanceof AdminError ? e.body.again : null;
    if (again) kept.sent = {};
    if (again === 'make') { delete kept.tall; delete kept.wide; }
    throw e;
  }
}

/** What the foot says once the reel is off. No commit means it was off already, or the first asking's answer was lost. */
export function removedNote(hosted: boolean, commit: string | null | undefined): string {
  if (!hosted) return commit ? `Removed on this laptop as ${commit}. Publish from the Tags page.` : 'The reel is off.';
  return `The reel is off the site${commit ? ` as ${commit}` : ''}. The photo is back in a minute or two.`;
}
/** And once it is saved. The same goes for no commit. */
export function publishedNote(hosted: boolean, commit: string | null | undefined): string {
  if (!hosted) return commit ? `Saved on this laptop as ${commit}. Publish from the Tags page.` : 'It is saved. Publish from the Tags page.';
  return `Published${commit ? ` as ${commit}` : ''}. The live site updates in a minute or two.`;
}

/** Why a save stopped, in words, and whether trying again could help. */
export interface Failure {
  text: string;
  again: boolean;
  /** Reloading the page is the way on: the reel, or the trip, isn't as this page has it. */
  reload?: boolean;
  /** Nobody can say whether it was done. */
  unsure?: boolean;
}

export function failureOf(e: unknown, { hosted, plan, removing = false }: { hosted: boolean; plan: 'kept' | 'lost'; removing?: boolean }): Failure {
  const not = removing ? 'It wasn’t removed' : hosted ? 'Nothing was published' : 'Nothing was saved';
  if (e instanceof Unanswered) {
    return {
      again: true, unsure: true,
      text: `The site didn’t answer, so ${removing ? 'the reel may be off already, or not' : 'the reel may be there already, or not'}. `
        + `Check the connection, then ${removing ? 'try again' : 'press Try again'}: ${removing ? 'it does no harm' : 'it won’t be made or saved twice'}.`,
    };
  }
  if (e instanceof AdminError && e.status === 409) {
    return {
      again: false, reload: plan === 'kept',
      text: `${not}: the reel was changed somewhere else since you opened this page. `
        + (plan === 'kept' ? 'Reload the page to go on. What you made here is kept, and you can choose which one to use.' : 'Look at that one in another tab before you leave this page: what you made here is only on this page.'),
    };
  }
  if (e instanceof AdminError && e.status === 404) return { again: true, text: `${not}: you’ve been signed out. Sign in again in another tab, then ${removing ? 'try again' : 'press Try again'}.` };
  // The site said no to what is in the reel, not to a cut: asking again would only get the same answer.
  if (e instanceof AdminError && e.status === 400 && !e.body.again) {
    return { again: false, reload: plan === 'kept', text: `${not}: ${e.code}. ${plan === 'kept' ? 'Reload the page to see the trip as it is now. What you made here is kept.' : 'Look at the trip in another tab before you leave this page: what you made here is only on this page.'}` };
  }
  const why = reasonOf(e);
  return { again: true, text: `${not}: ${why}${/[.!?]$/.test(why) ? '' : '.'}` };
}
