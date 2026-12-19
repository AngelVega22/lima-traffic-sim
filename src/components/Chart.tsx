'use client';

import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

interface Props {
  title: string;
  unit: string;
  t: number[];
  a: number[];
  b?: number[];
  labelA: string;
  labelB?: string;
}

export default function Chart({ title, unit, t, a, b, labelA, labelB }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const series: uPlot.Series[] = [
      {},
      { label: labelA, stroke: '#D55E00', width: 2 },
      ...(b ? [{ label: labelB ?? 'B', stroke: '#56B4E9', width: 2, dash: [6, 4] }] : []),
    ];
    const p = new uPlot(
      {
        width: el.current.clientWidth || 300,
        height: 130,
        series,
        legend: { show: false },
        cursor: { show: false },
        axes: [
          {
            stroke: '#cbd5e1',
            grid: { stroke: '#33415588' },
            values: (_u, v) => v.map((x) => `${Math.round(x / 60)}m`),
          },
          { stroke: '#cbd5e1', grid: { stroke: '#33415588' }, size: 44 },
        ],
        scales: { x: { time: false } },
      },
      b ? [[], [], []] : [[], []],
      el.current,
    );
    plot.current = p;
    const ro = new ResizeObserver(() =>
      p.setSize({ width: el.current?.clientWidth || 300, height: 130 }),
    );
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      p.destroy();
    };
  }, [!!b, labelA, labelB]);

  useEffect(() => {
    plot.current?.setData(b ? [t, a, b] : [t, a]);
  }, [t, a, b]);

  return (
    <figure className="chart">
      <figcaption>
        {title} <small>({unit})</small>
      </figcaption>
      <div ref={el} />
    </figure>
  );
}
