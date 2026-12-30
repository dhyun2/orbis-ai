import { useStore } from 'zustand';
import { vitals } from './telemetry.ts';

const labels = {
  LCP: '주요 콘텐츠 표시',
  INP: '입력 응답',
  CLS: '화면 배치 밀림',
  FCP: '첫 콘텐츠 표시',
  TTFB: '첫 바이트',
};
const ratings = { good: '좋음', 'needs-improvement': '개선 필요', poor: '느림' };
export function PerformancePanel() {
  const samples = useStore(vitals);
  return (
    <details className="box info vitals">
      <summary>이 창의 성능 기록</summary>
      <p>
        이번 실행에서만 측정합니다. 아직 기록이 없으면 대시로 표시합니다. 앱 밖으로 전송하지 않습니다.
      </p>
      <dl>
        {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => {
          const item = samples[key];
          return (
            <div key={key}>
              <dt>
                {labels[key]} <small>{key}</small>
              </dt>
              <dd>
                {item ? (key === 'CLS' ? item.value.toFixed(3) : Math.round(item.value) + ' ms') : '—'}{' '}
                {item && <small>{ratings[item.rating]}</small>}
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}
