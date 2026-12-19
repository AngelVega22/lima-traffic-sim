'use client';

import dynamic from 'next/dynamic';

const SimApp = dynamic(() => import('./SimApp'), { ssr: false });

export default function AppClient() {
  return <SimApp />;
}
