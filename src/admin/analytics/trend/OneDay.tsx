// One day has no line to draw. It is shown beside the day before it: the day in progress
// against a whole one, which is why its row says "so far".
import { Bars } from '../ui/Bars.tsx';
import { dayRows } from './trend-math.ts';

export function OneDay({ day, name, views, prevViews, readers }: {
  day: string; name: string; views: number; prevViews: number;
  /** Left out for a selection: readers are only counted for the whole site. */
  readers?: { now: number; before: number };
}) {
  return (
    <div className="an-trend an-oneday">
      <div className="an-oneday__set">
        <h3 className="an-trend__name">{name}</h3>
        <Bars rows={dayRows(day, views, prevViews)} />
      </div>
      {readers ? (
        <div className="an-oneday__set">
          <h3 className="an-trend__name">Readers, estimated</h3>
          <Bars rows={dayRows(day, readers.now, readers.before)} />
        </div>
      ) : null}
    </div>
  );
}
