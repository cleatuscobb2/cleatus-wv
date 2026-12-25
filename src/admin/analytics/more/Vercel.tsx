/**
 * Vercel Web Analytics' own numbers beside the site's count. Asked for only once the
 * panel is near the viewport, and again on a period change after that. A late answer
 * for an earlier period is dropped; the last answer stays, dimmed, while a new one loads.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useAnalytics } from '../store.tsx';
import { countryName, dayLabel, fmt, inPeriod, sourceName } from '../format.ts';
import { makeGate } from '../data.ts';
import { vercelCompare } from './panel-data.ts';
import type { Days } from '../selection.ts';
import type { BarRow, Row, VercelResult } from '../types.ts';

const TOP = 5;

/** Under `astro dev` only, `?vercel=not-connected|not-found|failed|none` shows that state, for building it. */
function devState(days: Days): VercelResult | null {
  if (!import.meta.env.DEV) return null;
  const v = new URLSearchParams(location.search).get('vercel');
  if (v === 'not-connected' || v === 'not-found') return { status: v };
  if (v === 'failed') return { status: 'failed', message: "Vercel didn't answer properly (500)." };
  if (v === 'none') {
    return { status: 'ok', days: Math.min(days, 30), series: [], countries: [], pages: [], referrers: [], browsers: [], systems: [], devices: [] };
  }
  return null;
}

function Card({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="an-vercel__state">
      <h3 className="an-more__h ui">{title}</h3>
      {note ? <p className="an-note">{note}</p> : null}
      {children}
    </div>
  );
}

function Mini({ title, rows }: { title: string; rows: BarRow[] }) {
  return (
    <div className="an-mini">
      <h3 className="an-more__h ui">{title}</h3>
      <Bars rows={rows} limit={TOP} more={title.toLowerCase()} />
    </div>
  );
}

function Body({ v }: { v: VercelResult }) {
  const { data, view, titleOf } = useAnalytics();
  if (v.status === 'not-connected') {
    return (
      <Card title="Vercel isn't connected yet" note="Everything else on this page comes from the site's own counter and works without this.">
        <ol className="an-vercel__steps">
          <li>In the Vercel dashboard, open the cleatus-wv project, then Analytics, and turn on Web Analytics if it's off.</li>
          <li>In Vercel account settings, create a token with an expiry date, for the team that holds this project. It can reach every project there, so name it for this and don't reuse it.</li>
          <li>In the project's environment variables, add it as VERCEL_ANALYTICS_TOKEN for Production, then redeploy.</li>
        </ol>
      </Card>
    );
  }
  if (v.status === 'not-found') {
    return (
      <Card title={'Vercel answered "not found"'} note="The token was read and Vercel replied, but it found no analytics to give back. Everything else on this page still works.">
        <ol className="an-vercel__steps">
          <li>If Web Analytics was only just turned on, look again in a little while.</li>
          <li>Check that the token's scope is the team that holds cleatus-wv, not only your personal account. If it isn't, replace the token and redeploy.</li>
          <li>Check that the project's Analytics page in Vercel shows views.</li>
        </ol>
      </Card>
    );
  }
  if (v.status === 'failed') return <Card title="Couldn't read Vercel's numbers" note={v.message} />;

  const c = vercelCompare(v, data?.days ?? []);
  if (!c) {
    return (
      <Card title="Vercel has no views to show yet"
        note={`Vercel answered, but has nothing ${v.days === 1 ? 'for the last 24 hours' : inPeriod(v.days)}. New views can take a little while to appear.`} />
    );
  }
  const named = (rows: Row[], name: (k: string) => string): BarRow[] => rows.map((r) => ({ ...r, label: name(r.key) }));
  return (
    <>
      {v.days === 1 ? (
        // Vercel is asked for the last 24 hours; this site's day starts at its own midnight.
        // The two windows differ, so they are not set against each other.
        <>
          <p className="readout an-vercel__readout">
            <span><b className="mono">{fmt(c.theirs)}</b> Vercel's views, last 24 hours</span>
            <span><b className="mono">{fmt(c.visitors)}</b> Vercel's visitors, added up by day</span>
          </p>
          <p className="an-note">These are Vercel's last 24 hours, not this site's day, so the two aren't compared here. Pick 7 days or more to see them side by side.</p>
        </>
      ) : (
        <>
          <p className="readout an-vercel__readout">
            <span><b className="mono">{fmt(c.theirs)}</b> Vercel's views since {dayLabel(c.first)}</span>
            <span><b className="mono">{fmt(c.visitors)}</b> Vercel's visitors, added up by day</span>
            <span><b className="mono">{fmt(c.ours)}</b> views on this site, same days</span>
            <span><b className="mono">{c.apartPct}%</b> apart</span>
          </p>
          <p className="an-note">The two treat bots and blockers differently.</p>
        </>
      )}
      {view.days > v.days ? (
        <p className="an-note">Vercel's numbers cover the last {v.days} days at most, because its free plan keeps one month.</p>
      ) : null}
      <div className="an-minis">
        <Mini title="Pages" rows={named(v.pages, titleOf)} />
        <Mini title="Countries" rows={named(v.countries, countryName)} />
        <Mini title="Referrers" rows={named(v.referrers, sourceName)} />
        <Mini title="Browsers" rows={v.browsers} />
        <Mini title="Systems" rows={v.systems} />
        <Mini title="Devices" rows={v.devices} />
      </div>
    </>
  );
}

export default function Vercel() {
  const { view, source } = useAnalytics();
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [result, setResult] = useState<VercelResult | null>(null);
  const [busy, setBusy] = useState(false);
  const gate = useRef(makeGate()).current;

  // Wait until the panel is within a screen of the viewport.
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    if (typeof IntersectionObserver !== 'function') { setNear(true); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); }
    }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    const id = gate.next();
    setBusy(true);
    const fake = devState(view.days);
    const ask = fake ? Promise.resolve(fake) : source.vercel(view.days);
    ask.then(
      (v) => { if (gate.current(id)) { setResult(v); setBusy(false); } },
      (e) => {
        if (!gate.current(id)) return;
        setResult({ status: 'failed', message: (e instanceof Error && e.message) || "Vercel didn't answer properly." });
        setBusy(false);
      },
    );
  }, [near, view.days, source, gate]);

  return (
    <Panel id="vercel" title="Vercel's numbers">
      <div ref={box} className={busy && result ? 'an-vercel is-busy' : 'an-vercel'} aria-busy={busy}>
        {result ? <Body v={result} /> : <p className="an-empty">Asking Vercel…</p>}
      </div>
    </Panel>
  );
}
