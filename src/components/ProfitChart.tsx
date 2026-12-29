import {useState} from 'react';
import type {DailySummary} from '../types';
import {formatBRL, formatDateBR} from '../types';

interface ProfitChartProps {
  summaries: DailySummary[];
  days: number;
}

export function ProfitChart({summaries, days}: ProfitChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const slice = summaries.slice(-days);
  if (slice.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-500">
        Registre vendas ou despesas para visualizar o gráfico de lucro líquido diário.
      </div>
    );
  }

  const maxAbs = Math.max(
    100,
    ...slice.flatMap((d) => [d.revenue, Math.abs(d.netProfit), d.cmv + d.fees + d.expensesTotal]),
  );

  const svgWidth = 680;
  const svgHeight = 230;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;
  const slotW = chartW / slice.length;
  const barW = Math.max(8, Math.min(26, slotW * 0.34));

  const yOf = (val: number) => {
    const clamped = Math.max(0, val);
    return padTop + chartH - (clamped / maxAbs) * chartH;
  };

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoverIdx !== null ? slice[hoverIdx] : null;

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-600">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#012257]" aria-hidden="true" />
            Receita bruta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#FF6A00]" aria-hidden="true" />
            Lucro líquido
          </span>
        </div>
        {hovered ? (
          <div className="font-mono tabular-nums text-slate-800">
            <span className="text-slate-500 mr-2">{formatDateBR(hovered.summaryDate)}:</span>
            Receita {formatBRL(hovered.revenue)} · Lucro{' '}
            <span className={hovered.netProfit >= 0 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
              {formatBRL(hovered.netProfit)}
            </span>
          </div>
        ) : (
          <span className="text-slate-400">Passe o mouse nas barras para ver detalhes</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-56 overflow-visible"
        role="img"
        aria-label="Gráfico de receita bruta e lucro líquido diário"
      >
        {gridTicks.map((t) => {
          const val = maxAbs * t;
          const y = padTop + chartH - t * chartH;
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={svgWidth - padRight}
                y1={y}
                y2={y}
                stroke={t === 0 ? '#CBD5E1' : '#E2E8F0'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : Math.round(val)}
              </text>
            </g>
          );
        })}

        {slice.map((d, i) => {
          const cx = padLeft + i * slotW + slotW / 2;
          const revY = yOf(d.revenue);
          const revH = Math.max(2, padTop + chartH - revY);
          const profitVal = d.netProfit;
          const profY = yOf(Math.max(0, profitVal));
          const profH = profitVal >= 0 ? Math.max(2, padTop + chartH - profY) : 6;
          const isHovered = hoverIdx === i;
          const [, m, day] = d.summaryDate.split('-');
          const showLabel = slice.length <= 14 || i % Math.ceil(slice.length / 10) === 0 || i === slice.length - 1;

          return (
            <g
              key={d.summaryDate}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={padLeft + i * slotW}
                y={padTop}
                width={slotW}
                height={chartH}
                fill={isHovered ? 'rgba(1,34,87,0.04)' : 'transparent'}
              />
              <rect
                x={cx - barW - 1}
                y={revY}
                width={barW}
                height={revH}
                rx="2"
                fill="#012257"
                opacity={isHovered ? 1 : 0.88}
              />
              <rect
                x={cx + 1}
                y={profitVal >= 0 ? profY : padTop + chartH - 6}
                width={barW}
                height={profH}
                rx="2"
                fill={profitVal >= 0 ? '#FF6A00' : '#B91C1C'}
                opacity={isHovered ? 1 : 0.92}
              />
              {showLabel && (
                <text
                  x={cx}
                  y={svgHeight - 10}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {day}/{m}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
