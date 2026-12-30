/**
 * The parts the entry, picture and trip editors share. A page imports from here, and brings
 * the styles in from its .astro file: `import '../views/editor/editor.css'` (and
 * `'../grammar.css'` when it has the grammar check).
 *
 *  - Where       the place name, "Find on map", and for entries the lat/long box, "Use where I
 *                am now", "check it on a map" and "remove position". Its rules (where.ts) are
 *                the home guard's browser side: do not work round them.
 *  - PhotoAdder  the "Add photos or video" button, an optional drop zone, and the list of uploads.
 *  - useAdding   sees each chosen photo or video through: shrunk or made, sent, in or why not.
 *  - useGrammar  the grammar check (../../grammar-ui.ts) for boxes that stay uncontrolled.
 *  - Preview     the one light surface, and the one place server-made HTML goes on the page.
 *  - ReviewDialog  the look before a save: changes line by line, and the text's diff.
 *  - Problems, FormattingHelp, EditorFoot, useLeaveWarning: the small things round a text box.
 *  - useKeptTyping  for every <textarea> that arrives with text in it: keeps what was typed
 *                before the script arrived, which React would otherwise throw away.
 */
export { useWhere, Where } from './Where.tsx';
export type { UseWhereOptions, WhereApi } from './Where.tsx';
export { WHERE_WORDS, round4 } from './where.ts';
export type { Place, PlaceSent, Pos, Source, PlaceHit, WhereWords, WhereController } from './where.ts';
export { townAt } from './place-name.ts';

export { PhotoAdder, useUploads } from './PhotoAdder.tsx';
export type { Uploads } from './PhotoAdder.tsx';
export { useAdding } from './adding.ts';
export type { AddedPhoto, AddedVideo, Adding, AddingOptions } from './adding.ts';
export { addingText, photoSent } from './photos.ts';
export type { PhotoFacts, StagedPhoto, UploadFact, UploadRow } from './photos.ts';

export { useGrammar, GrammarButton, GrammarStatus, GrammarList, GrammarAbout } from './Grammar.tsx';
export type { UseGrammarOptions, GrammarApi, GrammarTarget } from './Grammar.tsx';

export { Preview } from './Preview.tsx';
export type { PreviewHandle } from './Preview.tsx';

export { ReviewDialog } from './ReviewDialog.tsx';
export { diffBlocks, grammarNudge, lineRange, norm } from './diff.ts';
export type { Change, DiffBlock, DiffWord } from './diff.ts';

export { Problems, jumpToLine } from './Problems.tsx';
export type { Problem } from './Problems.tsx';
export { FormattingHelp } from './FormattingHelp.tsx';
export { EditorFoot } from './EditorFoot.tsx';
export { useLeaveWarning } from './leave.ts';
export { useKeptTyping } from './kept-typing.ts';
