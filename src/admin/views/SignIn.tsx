// The two screens seen before a session exists: ask for a link, and use one. Plain forms the
// server answers, so they work with no script at all.
import type { ReactNode } from 'react';
import { Banner, Button, Field, LinkButton, Panel, TextInput } from '../ui/index.ts';

function Door({ title, lede, children }: { title: string; lede: ReactNode; children: ReactNode }) {
  return (
    <div className="ad-page si">
      <Panel className="si__panel">
        <h1 className="ad-h1 si__h1">{title}</h1>
        <p className="ad-lede si__lede">{lede}</p>
        {children}
      </Panel>
    </div>
  );
}

/** /admin, signed out: type an email, get a link. */
export function SignIn({ message }: { message?: string }) {
  return (
    <Door title="Sign in" lede="Type your email and we'll send you a link. No password.">
      {message ? <Banner>{message}</Banner> : null}
      <form method="post" action="/api/auth/request" className="si__form">
        <Field label="Email">
          <TextInput name="email" type="email" autoComplete="email" required autoFocus />
        </Field>
        <Button type="submit" variant="primary">Send me a link</Button>
      </form>
    </Door>
  );
}

/**
 * /admin/verify: where the emailed link lands. A button, not a sign-in on arrival: mail scanners
 * open links, and a single-use link spent by a scanner would be dead before the person tapped it.
 */
export function Verify({ email, token }: { email: string | null; token: string }) {
  return email ? (
    <Door title="Sign in" lede={<>Signing in as <strong>{email}</strong> on this device for the next 30 days.</>}>
      <form method="post" action="/api/auth/verify" className="si__form">
        <input type="hidden" name="t" value={token} />
        <Button type="submit" variant="primary">Sign in</Button>
      </form>
    </Door>
  ) : (
    <Door title="Sign in" lede="This sign-in link has expired or isn't valid. Links work once, for 15 minutes.">
      <p className="si__form"><LinkButton href="/admin">Ask for a new link</LinkButton></p>
    </Door>
  );
}
