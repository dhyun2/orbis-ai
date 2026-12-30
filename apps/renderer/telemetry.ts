import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from 'web-vitals';
import { createStore } from 'zustand/vanilla';
// Session-local only. Keep one numeric sample per metric, never the DOM,
// element selectors, project paths, agent messages or full performance entries.
export type Vital = Pick<Metric, 'name' | 'value' | 'rating'>;
export const vitals = createStore<Partial<Record<Metric['name'], Vital>>>(() => ({}));
export function measure() {
  const record = ({ name, value, rating }: Metric) => {
    vitals.setState({ [name]: { name, value, rating } });
  };
  onINP(record, { reportAllChanges: true, durationThreshold: 16 });
  for (const onMetric of [onCLS, onFCP, onLCP, onTTFB]) onMetric(record, { reportAllChanges: true });
}
