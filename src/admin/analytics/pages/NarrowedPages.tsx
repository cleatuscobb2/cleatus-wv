// Stub from Task 1. The lane that owns this folder replaces this file.
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';

export default function NarrowedPages() {
  const { view, label } = useAnalytics();
  return (
    <Panel id="narrowedPages" title={`What readers in ${view.sel ? label(view.sel) : "this selection"} read`}>
      <p className="an-empty">Not built yet.</p>
    </Panel>
  );
}
