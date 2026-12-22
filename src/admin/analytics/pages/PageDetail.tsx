// Stub from Task 1. The lane that owns this folder replaces this file.
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';

export default function PageDetail() {
  const { view, titleOf } = useAnalytics();
  return (
    <Panel id="detail" title={view.sel?.kind === 'page' ? titleOf(view.sel.key) : 'Page'}>
      <p className="an-empty">Not built yet.</p>
    </Panel>
  );
}
