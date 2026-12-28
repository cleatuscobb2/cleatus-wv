/**
 * "Add photos": the button (a file chooser), an optional place to drop them, and the list of
 * what is on its way up. The page owns the uploading (photos.ts has the shared steps) and
 * tells this what to list.
 *
 *   const uploads = useUploads();
 *   <PhotoAdder rows={uploads.rows} onFiles={(files) => void addPhotos(files)} drop dropTargets={[bodyRef]}
 *     help="or drop them here. They go in where the cursor is, in the order they were taken." />
 *   // in addPhotos:  const id = uploads.add(file.name);  uploads.set(id, { state: 'uploading…' });  uploads.remove(id);
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode, Ref, RefObject } from 'react';
import { Button } from '../../ui/index.ts';
import { MEDIA_ACCEPT, PHOTO_ACCEPT, isPhotoFile, isVideoFile, type UploadRow } from './photos.ts';

export interface Uploads {
  rows: UploadRow[];
  /** A new line, "shrinking…" to begin with unless told otherwise. Gives back its id. */
  add(name: string, state?: string): number;
  set(id: number, patch: Partial<Omit<UploadRow, 'id'>>): void;
  remove(id: number): void;
}

/** The list under the button, for a page to write to as its uploads go. */
export function useUploads(): Uploads {
  const [rows, setRows] = useState<UploadRow[]>([]);
  const next = useRef(1);
  const add = useCallback((name: string, state = 'shrinking…') => {
    const id = next.current++;
    setRows((was) => [...was, { id, name, state }]);
    return id;
  }, []);
  const set = useCallback((id: number, patch: Partial<Omit<UploadRow, 'id'>>) => {
    setRows((was) => was.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }, []);
  const remove = useCallback((id: number) => setRows((was) => was.filter((r) => r.id !== id)), []);
  return { rows, add, set, remove };
}

export function PhotoAdder({ label = 'Add photos', video = false, help, children, rows, onFiles, drop, dropTargets, inputRef }: {
  label?: string;
  /** Take videos as well as photographs. Only a picture does; an entry holds photographs alone. */
  video?: boolean;
  /** Beside the button: where the photos will go. */
  help?: ReactNode;
  /** Anything to choose about the photos before they are added (the entry's "New photos"). */
  children?: ReactNode;
  rows: UploadRow[];
  /** Photographs (and videos, with `video`) chosen, or dropped. */
  onFiles(files: File[]): void;
  /** Take photographs dropped on this part of the page. */
  drop?: boolean;
  /** Other elements that take a drop too (the entry's text box). Needs `drop`. */
  dropTargets?: RefObject<HTMLElement | null>[];
  /** The file chooser itself, for a page that wants to put the cursor on it. */
  inputRef?: Ref<HTMLInputElement>;
}) {
  const zone = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const files = useRef(onFiles);
  files.current = onFiles;
  const targets = useRef(dropTargets);
  targets.current = dropTargets;

  useEffect(() => {
    if (!drop) return;
    const els = [zone.current, ...(targets.current ?? []).map((t) => t.current)].filter((el): el is HTMLElement => !!el);
    const onOver = (ev: DragEvent) => {
      if (ev.dataTransfer?.types.includes('Files')) { ev.preventDefault(); setOver(true); }
    };
    const onLeave = () => setOver(false);
    const onDrop = (ev: DragEvent) => {
      const dropped = [...(ev.dataTransfer?.files ?? [])].filter((f) => isPhotoFile(f) || (video && isVideoFile(f)));
      if (!dropped.length) return;
      ev.preventDefault();
      setOver(false);
      files.current(dropped);
    };
    for (const el of els) {
      el.addEventListener('dragover', onOver);
      el.addEventListener('dragleave', onLeave);
      el.addEventListener('drop', onDrop);
    }
    return () => {
      for (const el of els) {
        el.removeEventListener('dragover', onOver);
        el.removeEventListener('dragleave', onLeave);
        el.removeEventListener('drop', onDrop);
      }
    };
  }, [drop, video]);

  return (
    <div ref={zone} className={['ed-photos', drop ? 'ed-photos--drop' : '', over ? 'is-over' : ''].filter(Boolean).join(' ')}>
      <label className="ad-btn ed-add">
        {label}
        <input
          ref={inputRef} type="file" accept={video ? MEDIA_ACCEPT : PHOTO_ACCEPT} multiple
          onChange={(ev) => {
            const input = ev.currentTarget;
            files.current([...(input.files ?? [])]);
            input.value = '';
          }}
        />
      </label>
      {help ? <span className="ed-photos__help">{help}</span> : null}
      {children}
      <ul className="ed-uploads" aria-live="polite">
        {rows.map((r) => (
          <li key={r.id} className={r.bad ? 'is-bad' : undefined}>
            {r.thumb ? <img src={r.thumb} alt="" /> : null}
            <span className="ed-up__name">{r.name}</span>
            {r.facts ? (
              <span className="ed-up__state readout is-ok">
                {r.facts.map((f, i) => (typeof f === 'string' ? <span key={i}>{f}</span> : <span key={i} className="mono">{f.measure}</span>))}
              </span>
            ) : (
              <span className="ed-up__state">{r.state}</span>
            )}
            {r.buttons?.map((b) => (
              <Button
                key={b.label} className="ed-up__btn" aria-label={b.name}
                onClick={(ev) => {
                  // "Try again" goes once it is pressed: the keyboard moves on to the button beside it.
                  (ev.currentTarget.nextElementSibling as HTMLElement | null)?.focus();
                  b.press();
                }}
              >
                {b.label}
              </Button>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
