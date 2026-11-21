import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, TrendingDown, TrendingUp } from 'lucide-react';
import { formatBDT } from '../lib/utils';
import { Language } from '../types';

export interface MonthlyFinancePoint {
  month: string;
  income: number;
  expense: number;
}

interface MonthlyFinanceBarCardProps {
  data: MonthlyFinancePoint[];
  language: Language;
  darkMode: boolean;
  onOpenLedger: () => void;
}

interface BarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  index?: number;
  payload?: { net?: number };
}

function formatCompactBDT(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1000000) {
    return `${sign}৳${(abs / 1000000).toFixed(1)}M`;
  }
  if (abs >= 1000) {
    return `${sign}৳${Math.round(abs / 1000)}k`;
  }
  return `${sign}৳${abs}`;
}

interface ExtrudedBarPalette {
  frontGradId: string;
  topColor: string;
  sideColor: string;
  highlightColor: string;
}

function renderExtruded3DBar(
  props: BarShapeProps,
  palette: ExtrudedBarPalette,
  dimmed: boolean,
  darkMode: boolean
) {
  const rawX = Number(props.x ?? 0);
  const rawY = Number(props.y ?? 0);
  const w = Number(props.width ?? 0);
  const rawH = Number(props.height ?? 0);

  if (w <= 0 || rawH === 0) return <g />;

  const isNegative = rawH < 0;
  const h = Math.abs(rawH);
  const x = rawX;
  const y = isNegative ? rawY - h : rawY;

  const dx = Math.min(8, Math.max(5, Math.round(w * 0.28)));
  const dy = Math.min(6, Math.max(4, Math.round(dx * 0.72)));
  const opacity = dimmed ? 0.45 : 1;

  // Isometric top parallelogram face
  const topFacePoints = `${x},${y} ${x + dx},${y - dy} ${x + w + dx},${y - dy} ${x + w},${y}`;
  // Isometric right side face
  const sideFacePoints = `${x + w},${y} ${x + w + dx},${y - dy} ${x + w + dx},${y + h - dy} ${x + w},${y + h}`;

  return (
    <g
      opacity={opacity}
      style={{ transition: 'opacity 180ms cubic-bezier(0.16, 1, 0.3, 1)' }}
    >
      {/* Subtle 3D cast shadow on chart floor */}
      <polygon
        points={`${x + 3},${y + h + 2} ${x + w + dx + 3},${y + h - dy + 2} ${x + w + dx + 6},${y + h - dy + 5} ${x + 6},${y + h + 5}`}
        fill={darkMode ? 'rgba(0, 0, 0, 0.38)' : 'rgba(124, 45, 18, 0.13)'}
      />

      {/* Right 3D extruded shaded face */}
      <polygon points={sideFacePoints} fill={palette.sideColor} />

      {/* Top 3D sunlit bevel face */}
      <polygon points={topFacePoints} fill={palette.topColor} />

      {/* Front 3D gradient face */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={2}
        ry={2}
        fill={`url(#${palette.frontGradId})`}
      />

      {/* Crisp specular top-front ridge highlight */}
      <line
        x1={x + 1}
        y1={y + 0.75}
        x2={x + w - 1}
        y2={y + 0.75}
        stroke={palette.highlightColor}
        strokeWidth={1.2}
        strokeOpacity={0.75}
      />
    </g>
  );
}

export const MonthlyFinanceBarCard: React.FC<MonthlyFinanceBarCardProps> = ({
  data,
  language,
  darkMode,
  onOpenLedger,
}) => {
  const [viewMode, setViewMode] = useState<'compare' | 'surplus'>('compare');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const enrichedData = useMemo(
    () =>
      data.map((row) => {
        const net = row.income - row.expense;
        const marginPct = row.income > 0 ? Math.round((net / row.income) * 100) : 0;
        const expenseRatio = row.income > 0 ? Math.round((row.expense / row.income) * 100) : 0;
        return {
          ...row,
          net,
          marginPct,
          expenseRatio,
        };
      }),
    [data]
  );

  const summary = useMemo(() => {
    const totalIncome = enrichedData.reduce((s, r) => s + r.income, 0);
    const totalExpense = enrichedData.reduce((s, r) => s + r.expense, 0);
    const netSurplus = totalIncome - totalExpense;
    const marginPct =
      totalIncome > 0 ? Number(((netSurplus / totalIncome) * 100).toFixed(1)) : 0;
    const avgIncome =
      enrichedData.length > 0 ? Math.round(totalIncome / enrichedData.length) : 0;
    const peakMonth =
      enrichedData.length > 0
        ? [...enrichedData].sort((a, b) => b.net - a.net)[0]
        : null;

    return {
      totalIncome,
      totalExpense,
      netSurplus,
      marginPct,
      avgIncome,
      peakMonth,
    };
  }, [enrichedData]);

  const axisColor = darkMode ? '#d6c5b8' : '#57534e';
  const gridColor = darkMode ? 'rgba(251, 146, 60, 0.12)' : 'rgba(194, 65, 12, 0.12)';
  const labelColor = darkMode ? '#fed7aa' : '#9a3412';
  const expenseLabelColor = darkMode ? '#cbd5e1' : '#57534e';
  const cursorFill = darkMode ? 'rgba(251, 146, 60, 0.08)' : 'rgba(249, 115, 22, 0.06)';

  const incomePalette: ExtrudedBarPalette = {
    frontGradId: 'orange3dIncomeFront',
    topColor: '#fdba74',
    sideColor: '#c2410c',
    highlightColor: '#ffedd5',
  };

  const expensePalette: ExtrudedBarPalette = darkMode
    ? {
        frontGradId: 'slate3dExpenseFrontDark',
        topColor: '#a8a29e',
        sideColor: '#44403c',
        highlightColor: '#e7e5e4',
      }
    : {
        frontGradId: 'slate3dExpenseFrontLight',
        topColor: '#78716c',
        sideColor: '#292524',
        highlightColor: '#d6d3d1',
      };

  const deficitPalette: ExtrudedBarPalette = {
    frontGradId: 'rose3dDeficitFront',
    topColor: '#fda4af',
    sideColor: '#9f1239',
    highlightColor: '#ffe4e6',
  };

  return (
    <div className="lg:col-span-7 glass-panel rounded-2xl p-6 flex flex-col justify-between">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {language === 'bn'
              ? 'মাসিক আয় বনাম ব্যয় (টাকা ৳)'
              : 'Monthly Income vs Expenditure (BDT)'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            {language === 'bn'
              ? 'ফি আদায় ও প্রাতিষ্ঠানিক ব্যয়ের ৩ডি তুলনামূলক বার ডায়াগ্রাম'
              : 'Tuition collection compared with operational payroll & utilities'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-xl glass-control text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('compare')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'compare'
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {language === 'bn' ? 'তুলনামূলক' : 'Compare'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('surplus')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'surplus'
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {language === 'bn' ? 'নিট উদ্বৃত্ত' : 'Net Surplus'}
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenLedger}
            className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            {language === 'bn' ? 'বিস্তারিত' : 'Ledger'}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Financial Summary Strip (unboxed, hairline divider, tabular numerals) */}
      <div className="mt-4 pb-4 border-b border-orange-200/70 dark:border-orange-500/15 grid grid-cols-3 gap-3 text-xs">
        <div>
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{
                background: 'linear-gradient(145deg, #fb923c, #ea580c)',
                boxShadow: '0 2px 0 #c2410c',
              }}
              aria-hidden="true"
            />
            <span className="truncate">{language === 'bn' ? 'মোট আয়' : 'Total Income'}</span>
          </div>
          <p className="mt-1 font-mono tabular-nums text-sm sm:text-base font-bold text-slate-950 dark:text-white">
            {formatBDT(summary.totalIncome, language)}
          </p>
        </div>

        <div>
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{
                background: darkMode
                  ? 'linear-gradient(145deg, #a8a29e, #57534e)'
                  : 'linear-gradient(145deg, #78716c, #44403c)',
                boxShadow: '0 2px 0 #292524',
              }}
              aria-hidden="true"
            />
            <span className="truncate">{language === 'bn' ? 'মোট ব্যয়' : 'Total Expense'}</span>
          </div>
          <p className="mt-1 font-mono tabular-nums text-sm sm:text-base font-bold text-slate-950 dark:text-white">
            {formatBDT(summary.totalExpense, language)}
          </p>
        </div>

        <div>
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            {summary.netSurplus >= 0 ? (
              <TrendingUp className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span className="truncate">
              {summary.netSurplus >= 0
                ? language === 'bn'
                  ? 'নিট উদ্বৃত্ত'
                  : 'Net Surplus'
                : language === 'bn'
                ? 'নিট ঘাটতি'
                : 'Net Deficit'}
            </span>
          </div>
          <p
            className={`mt-1 font-mono tabular-nums text-sm sm:text-base font-bold ${
              summary.netSurplus >= 0
                ? 'text-orange-600 dark:text-orange-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {summary.netSurplus >= 0 ? '+' : ''}
            {formatBDT(summary.netSurplus, language)}
            <span className="ml-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              ({summary.marginPct >= 0 ? '+' : ''}
              {summary.marginPct}%)
            </span>
          </p>
        </div>
      </div>

      {/* 3D Extruded Comparative Bar Diagram */}
      <div className="h-[260px] w-full mt-4">
        <ResponsiveContainer width="100%" height="100%">
          {viewMode === 'compare' ? (
            <BarChart
              data={enrichedData}
              margin={{ top: 24, right: 16, left: -4, bottom: 4 }}
              barGap={10}
              barCategoryGap="24%"
              onMouseMove={(state) => {
                if (typeof state?.activeTooltipIndex === 'number') {
                  setHoveredIndex(state.activeTooltipIndex);
                }
              }}
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <defs>
                <linearGradient id="orange3dIncomeFront" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fb923c" />
                  <stop offset="48%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
                <linearGradient id="slate3dExpenseFrontLight" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#78716c" />
                  <stop offset="52%" stopColor="#57534e" />
                  <stop offset="100%" stopColor="#44403c" />
                </linearGradient>
                <linearGradient id="slate3dExpenseFrontDark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#a8a29e" />
                  <stop offset="52%" stopColor="#78716c" />
                  <stop offset="100%" stopColor="#57534e" />
                </linearGradient>
              </defs>

              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fill: axisColor, fontSize: 12, fontWeight: 600 }}
                axisLine={false}
                tickLine={false}
                dy={6}
              />
              <YAxis
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatCompactBDT(Number(v))}
                width={52}
              />
              <ReferenceLine
                y={summary.avgIncome}
                stroke={darkMode ? 'rgba(251, 146, 60, 0.45)' : 'rgba(234, 88, 12, 0.38)'}
                strokeDasharray="4 4"
              />
              <Tooltip
                cursor={{ fill: cursorFill, radius: 12 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof enrichedData)[number];
                  const isPositive = row.net >= 0;
                  return (
                    <div className="rounded-2xl glass-elevated px-3.5 py-3 text-xs min-w-[210px]">
                      <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-orange-200/70 dark:border-orange-500/20">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {row.month}
                        </span>
                        <span
                          className={`font-mono tabular-nums text-[11px] font-semibold ${
                            isPositive
                              ? 'text-orange-600 dark:text-orange-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isPositive ? '+' : ''}
                          {row.marginPct}% {language === 'bn' ? 'মার্জিন' : 'margin'}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <span className="w-2.5 h-2.5 rounded-xs bg-orange-500" />
                            {language === 'bn' ? 'মাসিক আয়' : 'Income'}
                          </span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatBDT(row.income, language)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <span className="w-2.5 h-2.5 rounded-xs bg-stone-500 dark:bg-stone-400" />
                            {language === 'bn' ? 'মাসিক ব্যয়' : 'Expenditure'}
                          </span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatBDT(row.expense, language)}
                          </span>
                        </div>
                        <div className="pt-1.5 mt-1.5 border-t border-orange-200/60 dark:border-orange-500/15 flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">
                            {isPositive
                              ? language === 'bn'
                                ? 'নিট উদ্বৃত্ত'
                                : 'Net Surplus'
                              : language === 'bn'
                              ? 'নিট ঘাটতি'
                              : 'Net Deficit'}
                          </span>
                          <span
                            className={`font-mono tabular-nums font-bold ${
                              isPositive
                                ? 'text-orange-600 dark:text-orange-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {formatBDT(row.net, language)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {language === 'bn'
                            ? `ব্যয়ের অনুপাত: আয়ের ${row.expenseRatio}%`
                            : `Expense ratio: ${row.expenseRatio}% of income`}
                        </p>
                      </div>
                    </div>
                  );
                }}
              />

              <Bar
                dataKey="income"
                name={language === 'bn' ? 'আয়' : 'Income'}
                maxBarSize={28}
                animationDuration={550}
                shape={(shapeProps: BarShapeProps) =>
                  renderExtruded3DBar(
                    shapeProps,
                    incomePalette,
                    hoveredIndex !== null && hoveredIndex !== shapeProps.index,
                    darkMode
                  )
                }
              >
                <LabelList
                  dataKey="income"
                  position="top"
                  formatter={(v: unknown) => formatCompactBDT(Number(v))}
                  style={{
                    fill: labelColor,
                    fontSize: 10,
                    fontWeight: 700,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                  offset={10}
                />
              </Bar>

              <Bar
                dataKey="expense"
                name={language === 'bn' ? 'ব্যয়' : 'Expenditure'}
                maxBarSize={28}
                animationDuration={650}
                shape={(shapeProps: BarShapeProps) =>
                  renderExtruded3DBar(
                    shapeProps,
                    expensePalette,
                    hoveredIndex !== null && hoveredIndex !== shapeProps.index,
                    darkMode
                  )
                }
              >
                <LabelList
                  dataKey="expense"
                  position="top"
                  formatter={(v: unknown) => formatCompactBDT(Number(v))}
                  style={{
                    fill: expenseLabelColor,
                    fontSize: 10,
                    fontWeight: 600,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                  offset={10}
                />
              </Bar>
            </BarChart>
          ) : (
            <BarChart
              data={enrichedData}
              margin={{ top: 24, right: 16, left: -4, bottom: 4 }}
              barCategoryGap="34%"
              onMouseMove={(state) => {
                if (typeof state?.activeTooltipIndex === 'number') {
                  setHoveredIndex(state.activeTooltipIndex);
                }
              }}
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <defs>
                <linearGradient id="orange3dIncomeFront" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fb923c" />
                  <stop offset="48%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
                <linearGradient id="rose3dDeficitFront" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fb7185" />
                  <stop offset="100%" stopColor="#e11d48" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fill: axisColor, fontSize: 12, fontWeight: 600 }}
                axisLine={false}
                tickLine={false}
                dy={6}
              />
              <YAxis
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatCompactBDT(Number(v))}
                width={52}
              />
              <ReferenceLine y={0} stroke={axisColor} strokeOpacity={0.4} />
              <Tooltip
                cursor={{ fill: cursorFill, radius: 12 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof enrichedData)[number];
                  const isPositive = row.net >= 0;
                  return (
                    <div className="rounded-2xl glass-elevated px-3.5 py-3 text-xs min-w-[200px]">
                      <p className="font-bold text-slate-900 dark:text-white pb-1.5 mb-1.5 border-b border-orange-200/70 dark:border-orange-500/20">
                        {row.month}
                      </p>
                      <div className="space-y-1">
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">
                            {language === 'bn' ? 'নিট উদ্বৃত্ত' : 'Net Surplus'}
                          </span>
                          <span
                            className={`font-mono tabular-nums font-bold ${
                              isPositive
                                ? 'text-orange-600 dark:text-orange-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {formatBDT(row.net, language)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{language === 'bn' ? 'আয় / ব্যয়' : 'Income / Expense'}</span>
                          <span className="font-mono tabular-nums">
                            {formatCompactBDT(row.income)} / {formatCompactBDT(row.expense)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="net"
                maxBarSize={38}
                animationDuration={550}
                shape={(shapeProps: BarShapeProps) => {
                  const netVal = Number(shapeProps.payload?.net ?? 0);
                  return renderExtruded3DBar(
                    shapeProps,
                    netVal >= 0 ? incomePalette : deficitPalette,
                    hoveredIndex !== null && hoveredIndex !== shapeProps.index,
                    darkMode
                  );
                }}
              >
                <LabelList
                  dataKey="net"
                  position="top"
                  formatter={(v: unknown) => formatCompactBDT(Number(v))}
                  style={{
                    fill: labelColor,
                    fontSize: 10,
                    fontWeight: 700,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                  offset={10}
                />
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Footer Insight Line (Zero pills, subtle hairline) */}
      <div className="mt-3 pt-3 border-t border-orange-200/70 dark:border-orange-500/15 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <span>
          {language === 'bn' ? 'গড় মাসিক আয় (ড্যাশ রেখা): ' : 'Avg monthly income (dashed): '}
          <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
            {formatBDT(summary.avgIncome, language)}
          </strong>
        </span>
        {summary.peakMonth && (
          <span>
            {language === 'bn' ? 'সর্বোচ্চ উদ্বৃত্ত মাস: ' : 'Best surplus month: '}
            <strong className="text-orange-600 dark:text-orange-400">
              {summary.peakMonth.month}
            </strong>{' '}
            <span className="font-mono tabular-nums">
              ({formatBDT(summary.peakMonth.net, language)})
            </span>
          </span>
        )}
      </div>
    </div>
  );
};
