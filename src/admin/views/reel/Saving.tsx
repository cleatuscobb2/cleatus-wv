/**
 * The dialog a reel is saved from: what will happen, then how far along the making is, then why it
 * stopped if it did. While it is making, Escape (or a phone's back button) asks before it stops
 * anything: the work behind it is minutes long.
 */
import { Banner, Button, Dialog, Progress, TextButton } from '../../ui/index.ts';
import type { Change } from '../editor/diff.ts';
import { STEPS, type Along, type Failure, type Step } from './publish.ts';

export type Phase =
  | { at: 'closed' }
  | { at: 'review' }
  | { at: 'making'; along: Along; asking?: boolean }
  | { at: 'failed'; failure: Failure };

const NAMES: Record<Step, string> = { tall: 'Making it for phones', wide: 'Making it for laptops', send: 'Sending it to the site', save: 'Publishing' };

/** In fives, so that a screen reader is told now and then and not all the time. */
const fives = (done: number) => Math.floor(done * 20) * 5;

export function Saving({ phase, hosted, facts, changes, unseen, onLook, onStart, onStop, onAsk, onClose, onReload }: {
  phase: Phase;
  hosted: boolean;
  /** What is being saved: "10 shots, 20 seconds". */
  facts: string;
  /** What changes from the reel on the site; null when there is none yet. */
  changes: Change[] | null;
  /** They haven't looked at the laptop's shape, which shows the least of an upright photo. */
  unseen: boolean;
  onLook(): void;
  onStart(): void;
  onStop(): void;
  onAsk(asking: boolean): void;
  onClose(): void;
  onReload(): void;
}) {
  const save = hosted ? 'Publish' : 'Save';
  const making = phase.at === 'making' ? phase : null;
  const publishing = making?.along.step === 'save';

  const title = phase.at === 'failed' ? (phase.failure.unsure ? 'No answer from the site' : hosted ? 'Not published yet' : 'Not saved yet') : making ? 'Making the reel' : `${save} this reel`;
  const actions = phase.at === 'failed' ? (
    <>
      <Button onClick={onClose}>Back to editing</Button>
      {phase.failure.again ? <Button variant="primary" onClick={onStart}>Try again</Button> : phase.failure.reload ? <Button variant="primary" onClick={onReload}>Reload the page</Button> : null}
    </>
  ) : making ? (
    making.asking && !publishing ? <><Button onClick={onStop}>Stop</Button><Button onClick={() => onAsk(false)}>Keep going</Button></>
      : <Button disabled={publishing} onClick={onStop}>Stop</Button>
  ) : <><Button onClick={onClose}>Keep editing</Button><Button variant="primary" onClick={onStart}>{save}</Button></>;

  return (
    <Dialog
      open={phase.at !== 'closed'} title={title} actions={actions}
      // The second time of asking is an answer: a phone's back button can't be held off twice.
      onClose={() => { if (!making) onClose(); else if (making.asking && !publishing) onStop(); else onAsk(true); }}
    >
      {phase.at === 'failed' ? <p className="re-why" role="alert">{phase.failure.text}</p> : null}

      {phase.at === 'review' ? (
        <div className="re-review">
          <p>{facts}.{changes ? null : ' It opens the trip’s page, in place of the photo.'}</p>
          {changes ? (
            <ul className="re-changes">
              {changes.map((c, i) => (
                <li key={i} className="ed-diff">
                  <span className="ed-change__label">{c.label}</span>{' '}
                  {c.plain ?? <><del>{c.was}</del> <ins>{c.now}</ins></>}
                </li>
              ))}
            </ul>
          ) : null}
          {unseen ? (
            <p>
              You haven’t looked at it as a laptop shows it. A wide screen cuts the top and bottom off an upright photo, heads among them.{' '}
              <TextButton onClick={onLook}>Look at it first</TextButton>
            </p>
          ) : null}
          <p className="ad-muted">It is made here, once for phones and once for laptops. That can take a few minutes, so keep this page open until it’s done.</p>
        </div>
      ) : null}

      {making ? (
        <div className="re-making">
          <p>Keep this page open, and the screen on, until it’s done.</p>
          <ol>
            {STEPS.map((step) => {
              const here = STEPS.indexOf(making.along.step);
              const mine = STEPS.indexOf(step);
              const done = mine < here ? 1 : mine === here ? making.along.done : 0;
              return (
                <li key={step} className={mine === here ? 'is-now' : mine < here ? 'is-done' : undefined}>
                  <span className="re-making__line">
                    <span>{step === 'save' && !hosted ? 'Saving' : NAMES[step]}</span>
                    <span className="mono">{mine < here ? 'done' : mine > here || step === 'save' ? '' : `${Math.floor(done * 100)}%`}</span>
                  </span>
                  {step === 'save' ? null : <Progress done={done} of={1} />}
                </li>
              );
            })}
          </ol>
          <p className="ad-sr" role="status">{NAMES[making.along.step]}{publishing ? '' : `: ${fives(making.along.done)}%`}</p>
          {making.asking ? <Banner tone="warn">{publishing ? 'It is on its way to the site. This part can’t be stopped.' : 'Stop making it? The shots stay as they are.'}</Banner> : null}
        </div>
      ) : null}
    </Dialog>
  );
}
