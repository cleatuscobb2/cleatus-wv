/**
 * A photograph at the size it is chosen from: its small copy, or the photograph itself when there
 * is none yet (one saved since the site was last built).
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { thumbOf } from '../../thumb.ts';

export function Thumb({ src, style }: { src: string; style?: CSSProperties }) {
  const [none, setNone] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // It may have failed before the page’s script was here to hear of it.
  useEffect(() => { if (img.current?.complete && !img.current.naturalWidth) setNone(true); }, []);
  return <img ref={img} style={style} src={none ? src : thumbOf(src)} alt="" loading="lazy" decoding="async" onError={() => setNone(true)} />;
}
