/**
 * The look before a save: every change on one sheet, then "Keep editing" or the save itself.
 * What changed is drawn from data as elements (<ins>, <del>, text), never from an HTML string.
 *
 *   <ReviewDialog open={open} onClose={() => setOpen(false)} changes={changes} diff={diffBlocks(before, after)}
 *     nudge={grammarNudge(gr.state())} onNudge={lookAtGrammar} error={error} busy={saving}
 *     commitLabel="Publish" onCommit={save} />
 */
import { Fragment } from 'react';
import { Button, Dialog, TextButton } from '../../ui/index.ts';
import type { Change, DiffBlock } from './diff.ts';

export function ReviewDialog({ open, onClose, title = 'Check your changes', changes, diff, nudge, onNudge, error, busy, commitLabel, onCommit }: {
  open: boolean;
  /** "Keep editing", or Escape. Allowed while a save is on its way: say its failure on the page then. */
  onClose(): void;
  title?: string;
  /** One line for each thing that changed and is not the text: title, tags, where. */
  changes: Change[];
  /** The text's own changes, from `diffBlocks(before, after)`. Leave out when the text is as it was. */
  diff?: DiffBlock[] | null;
  /** A line about the grammar check, from `grammarNudge(gr.state())`. */
  nudge?: { text: string; action: string | null } | null;
  /** The nudge's button was pressed. */
  onNudge?(): void;
  /** Why the save failed, or ''. */
  error: string;
  /** A save is on its way: the save button waits. */
  busy: boolean;
  /** The save button's words: "Publish", "Save as one commit". */
  commitLabel: string;
  onCommit(): void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      actions={<>
        <Button onClick={onClose}>Keep editing</Button>
        <Button variant="primary" disabled={busy} onClick={onCommit}>{commitLabel}</Button>
      </>}
    >
      <p className="ed-legend"><span className="ed-legend__add">added</span> <span className="ed-legend__del">removed</span></p>
      <div className="ed-diff">
        {changes.map((c, i) => (
          <Fragment key={`${i}:${c.label}`}>
            <p className="ed-change">
              <span className="ed-change__label">{c.label}</span>{' '}
              {c.was !== undefined ? <><del>{c.was}</del> → </> : null}
              {c.now !== undefined ? <ins>{c.now}</ins> : null}
              {c.plain}
              {c.after ? ` ${c.after}` : null}
              {c.facts?.length ? <span className="ed-change__facts readout">{c.facts.map((f, j) => <span key={`${j}:${f}`}>{f}</span>)}</span> : null}
            </p>
            {c.thumbs?.length ? <div className="ed-thumbs">{c.thumbs.map((src) => <img key={src} src={src} alt="" />)}</div> : null}
          </Fragment>
        ))}
        {diff?.map((b, i) => {
          if (b.kind === 'context') return b.lines.map((l, j) => <div key={`${i}:${j}`} className="ed-diff__ctx">{l || '\u00a0'}</div>);
          if (b.kind === 'gap') return <div key={i} className="ed-diff__gap">{b.count} unchanged {b.count === 1 ? 'line' : 'lines'}</div>;
          if (b.kind === 'edit') {
            return (
              <div key={i} className="ed-diff__chg">
                {b.words.map((w, j) => (w.added ? <ins key={j}>{w.text}</ins> : w.removed ? <del key={j}>{w.text}</del> : <Fragment key={j}>{w.text}</Fragment>))}
              </div>
            );
          }
          return <div key={i} className="ed-diff__chg">{b.kind === 'added' ? <ins>{b.text}</ins> : <del>{b.text}</del>}</div>;
        })}
      </div>
      {nudge ? (
        <p className="ed-nudge">
          {nudge.text}{nudge.action ? <> <TextButton onClick={onNudge}>{nudge.action}</TextButton></> : null}
        </p>
      ) : null}
      <p className="dlg-err" role="alert">{error}</p>
    </Dialog>
  );
}
