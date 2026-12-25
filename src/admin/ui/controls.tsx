// Buttons, the one-of-several switch, badges and banners: the admin's small controls.
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';

type Variant = 'default' | 'primary' | 'danger';
const cls = (variant: Variant = 'default', small?: boolean, extra?: string) =>
  ['ad-btn', variant !== 'default' ? `ad-btn--${variant}` : '', small ? 'ad-btn--small' : '', extra ?? ''].filter(Boolean).join(' ');

/** `primary` is the one action a view exists for (Save, Publish). Use it once a view. */
export function Button({ variant, small, className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant; small?: boolean;
  /** For a view that has to put the keyboard on the button (after a row above it is removed, say). */
  ref?: Ref<HTMLButtonElement>;
}) {
  return <button type={type} className={cls(variant, small, className)} {...rest} />;
}

/** A link that looks like a button: goes somewhere, where Button does something. */
export function LinkButton({ variant, small, className, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: Variant; small?: boolean;
}) {
  return <a className={cls(variant, small, className)} {...rest} />;
}

/** A button that reads as a link, for small actions inside text ("remove position"). */
export function TextButton({ className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={className ? `ad-linkbtn ${className}` : 'ad-linkbtn'} {...rest} />;
}

export interface Choice<T extends string | number> { value: T; label: string; href?: string }

/**
 * One of several, as on the analytics page's period row. Give every choice an `href` and it is
 * plain links (a server page, no script); give `onChange` and it is buttons.
 */
export function Segmented<T extends string | number>({ label, choices, value, onChange }: {
  label: string; choices: readonly Choice<T>[]; value: T; onChange?(value: T): void;
}) {
  return (
    <div className="ad-seg" role="group" aria-label={label}>
      {choices.map((c) => c.href !== undefined && !onChange ? (
        <a key={String(c.value)} href={c.href} className="ui" aria-current={c.value === value ? 'page' : undefined}>{c.label}</a>
      ) : (
        <button key={String(c.value)} type="button" className="ui" aria-pressed={c.value === value} onClick={() => onChange?.(c.value)}>{c.label}</button>
      ))}
    </div>
  );
}

/** A small label for a state: "Draft", "Not on the site". Never the only sign of something that matters. */
export function Badge({ tone, children }: { tone?: 'link' | 'warn' | 'good' | 'poor'; children: ReactNode }) {
  return <span className={tone ? `ad-badge ad-badge--${tone} ui` : 'ad-badge ui'}>{children}</span>;
}

/** A message for the whole page. `error` and `warn` are announced at once; the others politely. */
export function Banner({ tone, children }: { tone?: 'error' | 'warn' | 'good'; children: ReactNode }) {
  const urgent = tone === 'error' || tone === 'warn';
  return <p className={tone ? `ad-banner ad-banner--${tone}` : 'ad-banner'} role={urgent ? 'alert' : 'status'}>{children}</p>;
}

/**
 * The line under a form that says what just happened. Always in the page (so screen readers
 * hear it change), empty when there is nothing to say.
 */
export function Status({ tone, children }: { tone?: 'error' | 'good'; children?: ReactNode }) {
  return <p className={tone ? `ad-status ad-status--${tone}` : 'ad-status'} role="status" aria-live="polite">{children}</p>;
}
