// Form fields: a label over a control, with room for a hint. Controls are 16px so a phone never zooms on focus.
import type { InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

const join = (...names: (string | undefined | false)[]) => names.filter(Boolean).join(' ');

/**
 * A label wrapped round its control, so a tap on the words focuses the field and no ids are
 * needed. `optional` writes "(optional)" after the label in a lighter voice.
 */
export function Field({ label, optional, hint, className, children }: {
  label: ReactNode; optional?: ReactNode; hint?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <label className={join('ad-field', className)}>
      <span className="ad-label">{label}{optional ? <em> ({optional === true ? 'optional' : optional})</em> : null}</span>
      {children}
      {hint ? <span className="ad-hint">{hint}</span> : null}
    </label>
  );
}

export function TextInput({ className, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={join('ad-input', className)} {...rest} />;
}

export function TextArea({ className, ref, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} className={join('ad-input', className)} {...rest} />;
}

export function Select({ className, ref, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  return <select ref={ref} className={join('ad-input', className)} {...rest} />;
}

/** A tick box with its words beside it. */
export function Check({ label, className, ref, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode; ref?: Ref<HTMLInputElement> }) {
  return (
    <label className={join('ad-check', className)}>
      <input type="checkbox" ref={ref} {...rest} />
      <span>{label}</span>
    </label>
  );
}

/** A tick box drawn as a pill, for a set where several can be on: tags. Wrap a group in `<Pills>`. */
export function Pill({ label, className, ref, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode; ref?: Ref<HTMLInputElement> }) {
  return (
    <label className={join('ad-pill', className)}>
      <input type="checkbox" ref={ref} {...rest} />
      <span>{label}</span>
    </label>
  );
}

export function Pills({ legend, children }: { legend: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="ad-fieldset">
      <legend className="ad-label">{legend}</legend>
      <div className="ad-pills">{children}</div>
    </fieldset>
  );
}
