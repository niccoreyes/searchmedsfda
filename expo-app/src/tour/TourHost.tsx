import { lazy, Suspense } from 'react';

import { donations } from '../support/support';
import { tour } from './tour';

const TourSheet = lazy(() => import('./TourSheet').then((m) => ({ default: m.TourSheet })));

export function TourHost() {
  if (tour.use((state) => state !== 'open')) return null;
  return (
    <Suspense fallback={null}>
      <TourSheet {...(donations && { last: 'Rx Builder is free. If it helps you, About shows how to support it.' })} />
    </Suspense>
  );
}
