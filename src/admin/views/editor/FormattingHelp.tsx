/**
 * "Formatting": the few marks a text takes, behind a disclosure beside the text box's heading.
 * `components` adds the ones an entry can hold and a picture's story cannot.
 */
export function FormattingHelp({ components }: { components?: boolean }) {
  return (
    <details className="ed-help">
      <summary>Formatting</summary>
      <dl>
        <dt><code>**bold**</code> <code>*italic*</code></dt><dd>Emphasis</dd>
        <dt><code>## Heading</code></dt><dd>A heading (own line)</dd>
        <dt><code>&gt; text</code></dt><dd>An indented quote</dd>
        <dt><code>[words](https://…)</code></dt><dd>A link</dd>
        {components ? <>
          <dt><code>{'<Photo src="/photos/…" caption="…" />'}</code></dt>
          <dd>A photograph — easiest with <strong>Add photos or video</strong> below. <code>size="small"</code> or <code>size="medium"</code> makes it smaller; the buttons under <strong>Photo sizes</strong> write that for you.</dd>
          <dt><code>{'<Video src="/photos/…" caption="…" />'}</code></dt>
          <dd>A video, named by its still. Only <strong>Add photos or video</strong> can make one; taking the line out deletes the video when you save.</dd>
          <dt><code>{'<PullQuote attribution="Beth">…</PullQuote>'}</code></dt><dd>A big pulled-out quote</dd>
          <dt><code>{'<Aside term="Porter">…</Aside>'}</code></dt><dd>A boxed side note</dd>
        </> : null}
        <dt><code>{'\\{'}</code> <code>{'\\}'}</code> <code>{'\\<'}</code></dt><dd>To show a brace or a &lt; as plain text</dd>
      </dl>
    </details>
  );
}
