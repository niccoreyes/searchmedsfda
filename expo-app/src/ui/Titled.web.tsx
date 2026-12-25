import type { ReactNode } from 'react';

export const Titled = ({ title, children }: { title: string; children: ReactNode }) => (
  <span role="img" aria-label={title} title={title} style={{ display: 'inline-flex' }}>
    {children}
  </span>
);
