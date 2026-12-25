/**
 * The grammar check, hooked to a React page. The check itself is ../../grammar-ui.ts, which
 * is not React and stays as it is: it is handed real elements, writes its own list and
 * status into them, and listens to the boxes natively. So:
 *
 *  - the boxes it checks stay uncontrolled (defaultValue and a ref, never value= from state):
 *    a fix writes to the box and fires a native `input` event, as typing would;
 *  - the button, the status line and the list are elements React draws once and then leaves
 *    alone (each is a component with no changing props);
 *  - it is mounted once, in an effect, and never taken down (it has no way to be).
 *
 *   const gr = useGrammar({
 *     targets: () => [{ id: 'title', label: 'Title', el: titleRef.current! }, { id: 'body', label: 'Text', el: bodyRef.current!, mdx: true }],
 *     storageKey: path,
 *     preview: { field: 'body', pane: previewRef, refresh: () => { clearTimeout(timer.current); void runPreview(); } },   // leave out for plain boxes
 *   });
 *   <GrammarButton grammar={gr} /> <GrammarStatus grammar={gr} /> <GrammarList grammar={gr} />
 *   gr.marks('body')   gr.rendered()   gr.state()   gr.run()
 */
import { memo, useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { grammar, type Grammar, type Target } from '../../grammar-ui.ts';
import type { PreviewHandle } from './Preview.tsx';

export type { Target as GrammarTarget };

export interface UseGrammarOptions {
  /** The boxes to check, in reading order. Asked each time the button is pressed, so boxes may come and go. */
  targets: () => Target[];
  /** Names this piece of writing, so "keep as written" is remembered on this device. */
  storageKey: string;
  /**
   * The box that has a preview. `pane` is the `<Preview>`'s ref; `refresh` draws the preview again now
   * (it will ask `marks(field)` for the underlines).
   */
  preview?: { field: string; pane: RefObject<PreviewHandle | null>; refresh: () => void };
}

/** grammar-ui's own four calls, safe to call before it is mounted, and the elements it writes into. */
export interface GrammarApi extends Grammar {
  /** For the three components below only. */
  readonly parts: {
    button: RefObject<HTMLButtonElement | null>;
    status: RefObject<HTMLParagraphElement | null>;
    list: RefObject<HTMLDivElement | null>;
  };
}

export function useGrammar(options: UseGrammarOptions): GrammarApi {
  const latest = useRef(options);
  latest.current = options;
  const mounted = useRef<Grammar | null>(null);
  const api = useRef<GrammarApi | null>(null);
  if (!api.current) {
    api.current = {
      marks: (field) => mounted.current?.marks(field) ?? [],
      rendered: () => mounted.current?.rendered(),
      state: () => mounted.current?.state() ?? { checked: 'never', open: 0 },
      run: () => mounted.current?.run() ?? Promise.resolve(),
      parts: { button: { current: null }, status: { current: null }, list: { current: null } },
    };
  }
  const { parts } = api.current;

  useEffect(() => {
    if (mounted.current) return; // once: it adds listeners it can never remove
    const button = parts.button.current;
    const status = parts.status.current;
    const list = parts.list.current;
    if (!button || !status || !list) return;
    const first = latest.current;
    const content = first.preview?.pane.current?.content() ?? null;
    const scroller = first.preview?.pane.current?.scroller() ?? null;
    mounted.current = grammar({
      targets: () => latest.current.targets(),
      button, status, list,
      storageKey: first.storageKey,
      preview: first.preview && content && scroller
        ? { field: first.preview.field, content, scroller, refresh: () => latest.current.preview?.refresh() }
        : undefined,
    });
  }, [parts]);

  return api.current;
}

/** The "Check grammar" button. grammar-ui writes its words and switches it off while a check runs. */
export const GrammarButton = memo(function GrammarButton({ grammar: g }: { grammar: GrammarApi }) {
  return <button type="button" className="gr-btn" ref={g.parts.button}>Check grammar</button>;
});

/** The line about the last check. Empty until there is something to say. */
export const GrammarStatus = memo(function GrammarStatus({ grammar: g }: { grammar: GrammarApi }) {
  return <p className="gr-status" role="status" ref={g.parts.status} />;
});

/** Where the suggestions are listed. grammar-ui fills it and shows it. */
export const GrammarList = memo(function GrammarList({ grammar: g }: { grammar: GrammarApi }) {
  return <div className="gr-list" hidden ref={g.parts.list} />;
});

/**
 * The paragraph that says what the check does and who reads the words. `children` is the page's
 * own first part; `claude` is `claudeConfigured()` from the server.
 */
export function GrammarAbout({ claude, children }: { claude: boolean; children: ReactNode }) {
  return (
    <p className="gr-about">
      {children}{' '}
      The words are read by {claude ? 'Claude (Anthropic), or by LanguageTool (languagetool.org) when Claude can’t be reached' : 'LanguageTool (languagetool.org)'}.
    </p>
  );
}
