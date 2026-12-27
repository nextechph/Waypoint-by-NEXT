import { LABELS } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';

export function TaskLabels({ labels }: { labels?: string[] }) {
  const custom = useSettingsStore(s => s.customLabels);
  if (!labels?.length) return null;
  const options = [...LABELS, ...custom];
  return <small className="wp-task-labels">{labels.map(id => {
    const label = options.find(l => l.id === id);
    return <span key={id}><i className="wp-label-dot" style={{ background: label?.color }} />{label?.name ?? id}</span>;
  })}</small>;
}
