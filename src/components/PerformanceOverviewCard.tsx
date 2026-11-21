import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, TrendingUp } from 'lucide-react';
import { CLASS_BN, formatBDDate, formatNumber, getTodayISO } from '../lib/utils';
import { AttendanceRecord, Language, Student } from '../types';

interface PerformanceOverviewCardProps {
  attendance: AttendanceRecord[];
  students: Student[];
  language: Language;
  darkMode: boolean;
  onNavigateAttendance: () => void;
}

interface TrendPoint {
  date: string;
  label: string;
  rate: number | null;
  onTimeRate: number | null;
  present: number;
  late: number;
  absent: number;
  leave: number;
  total: number;
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toLocalISODate(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PerformanceOverviewCard: React.FC<PerformanceOverviewCardProps> = ({
  attendance,
  students,
  language,
  darkMode,
  onNavigateAttendance,
}) => {
  const [selectedClass, setSelectedClass] = useState<string>('All');

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.className) set.add(s.className);
    }
    for (const a of attendance) {
      if (a.targetType === 'student' && a.className) set.add(a.className);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [students, attendance]);

  const { series, summary } = useMemo(() => {
    const todayIso = getTodayISO();
    const [yearStr, monthStr, dayStr] = todayIso.split('-');
    const anchorDate = new Date(Number(yearStr), Number(monthStr) - 1, Number(dayStr));

    // Group student attendance records by date (filtered by class if selected)
    const grouped = new Map<
      string,
      { present: number; late: number; absent: number; leave: number; total: number }
    >();

    for (const rec of attendance) {
      if (rec.targetType !== 'student') continue;
      if (selectedClass !== 'All' && rec.className !== selectedClass) continue;
      const bucket = grouped.get(rec.date) || {
        present: 0,
        late: 0,
        absent: 0,
        leave: 0,
        total: 0,
      };
      bucket.total += 1;
      if (rec.status === 'Present') bucket.present += 1;
      else if (rec.status === 'Late') bucket.late += 1;
      else if (rec.status === 'Absent') bucket.absent += 1;
      else if (rec.status === 'Leave') bucket.leave += 1;
      grouped.set(rec.date, bucket);
    }

    const points: TrendPoint[] = [];
    let loggedDays = 0;
    let rateSum = 0;
    let peakRate: number | null = null;
    let lowRate: number | null = null;
    let totalPresent = 0;
    let totalAbsent = 0;

    for (let offset = 29; offset >= 0; offset -= 1) {
      const d = new Date(anchorDate);
      d.setDate(anchorDate.getDate() - offset);
      const iso = toLocalISODate(d);
      const label =
        language === 'bn'
          ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
          : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}`;

      const stats = grouped.get(iso);
      if (stats && stats.total > 0) {
        const attended = stats.present + stats.late;
        const rate = Math.round((attended / stats.total) * 100);
        const onTimeRate = Math.round((stats.present / stats.total) * 100);
        loggedDays += 1;
        rateSum += rate;
        peakRate = peakRate === null ? rate : Math.max(peakRate, rate);
        lowRate = lowRate === null ? rate : Math.min(lowRate, rate);
        totalPresent += attended;
        totalAbsent += stats.absent;

        points.push({
          date: iso,
          label,
          rate,
          onTimeRate,
          present: stats.present,
          late: stats.late,
          absent: stats.absent,
          leave: stats.leave,
          total: stats.total,
        });
      } else {
        points.push({
          date: iso,
          label,
          rate: null,
          onTimeRate: null,
          present: 0,
          late: 0,
          absent: 0,
          leave: 0,
          total: 0,
        });
      }
    }

    return {
      series: points,
      summary: {
        loggedDays,
        avgRate: loggedDays > 0 ? Math.round(rateSum / loggedDays) : null,
        peakRate,
        lowRate,
        totalPresent,
        totalAbsent,
      },
    };
  }, [attendance, selectedClass, language]);

  const axisColor = darkMode ? '#94a3b8' : '#64748b';
  const gridColor = darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.22)';

  return (
    <section
      aria-label={language === 'bn' ? 'পারফরম্যান্স ওভারভিউ' : 'Performance Overview'}
      className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl icon-3d-orange flex items-center justify-center shrink-0 mt-0.5">
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {language === 'bn' ? 'পারফরম্যান্স ওভারভিউ' : 'Performance Overview'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {language === 'bn'
                ? 'গত ৩০ দিনের শিক্ষার্থীর উপস্থিতির প্রবণতা (%)'
                : 'Student attendance trends over the last 30 days (%)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            aria-label={language === 'bn' ? 'শ্রেণি নির্বাচন' : 'Filter by class'}
            className="rounded-xl glass-control px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
          >
            <option value="All" className="bg-white dark:bg-slate-900">
              {language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}
            </option>
            {availableClasses.map((cls) => (
              <option key={cls} value={cls} className="bg-white dark:bg-slate-900">
                {language === 'bn' ? CLASS_BN[cls] || cls : cls}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onNavigateAttendance}
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {language === 'bn' ? 'হাজিরা শিট' : 'Attendance Sheet'}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Unboxed Tabular Summary Metrics */}
      <div className="py-4 grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-slate-200/70 dark:border-slate-800">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn' ? '৩০ দিনের গড় উপস্থিতি' : '30-Day Average'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-950 dark:text-white">
            {summary.avgRate !== null ? `${summary.avgRate}%` : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সর্বোচ্চ / সর্বনিম্ন' : 'Peak / Low'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-950 dark:text-white">
            {summary.peakRate !== null && summary.lowRate !== null
              ? `${summary.peakRate}% / ${summary.lowRate}%`
              : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'নথিভুক্ত দিন' : 'Days Logged'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-950 dark:text-white">
            {formatNumber(summary.loggedDays, language)} / {formatNumber(30, language)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'উপস্থিত / অনুপস্থিত' : 'Attended / Absent'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-950 dark:text-white">
            <span className="text-emerald-600 dark:text-emerald-400">
              {formatNumber(summary.totalPresent, language)}
            </span>
            <span className="mx-1.5 text-slate-400 font-normal">/</span>
            <span className="text-rose-600 dark:text-rose-400">
              {formatNumber(summary.totalAbsent, language)}
            </span>
          </p>
        </div>
      </div>

      {/* 30-Day Recharts Line Chart */}
      <div className="mt-5 h-64 w-full">
        {summary.loggedDays === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {language === 'bn'
                ? 'গত ৩০ দিনে এখনো কোনো শিক্ষার্থী হাজিরা রেকর্ড হয়নি'
                : 'No student attendance logged in the last 30 days'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">
              {language === 'bn'
                ? 'হাজিরা মডিউল থেকে দৈনিক উপস্থিতি রেকর্ড করলে এখানে স্বয়ংক্রিয়ভাবে ৩০ দিনের ট্রেন্ড লাইন প্রদর্শিত হবে।'
                : 'Record daily attendance in the Attendance module to populate the live 30-day trend line.'}
            </p>
            <button
              type="button"
              onClick={onNavigateAttendance}
              className="mt-4 rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {language === 'bn' ? 'হাজিরা রেকর্ড করুন' : 'Record Attendance'}
            </button>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                minTickGap={26}
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => `${v}%`}
              />
              <ReferenceLine
                y={85}
                stroke={darkMode ? '#fb923c' : '#ea580c'}
                strokeDasharray="4 4"
                strokeOpacity={0.65}
                label={{
                  value: language === 'bn' ? 'লক্ষ্য ৮৫%' : '85% Target',
                  position: 'insideTopRight',
                  fill: darkMode ? '#fdba74' : '#c2410c',
                  fontSize: 11,
                }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const point = payload[0]?.payload as TrendPoint | undefined;
                  if (!point) return null;
                  return (
                    <div
                      className="rounded-xl px-3.5 py-2.5 text-xs border shadow-lg backdrop-blur-md"
                      style={{
                        backgroundColor: darkMode
                          ? 'rgba(15, 23, 42, 0.92)'
                          : 'rgba(255, 255, 255, 0.94)',
                        borderColor: darkMode
                          ? 'rgba(255, 255, 255, 0.14)'
                          : 'rgba(226, 232, 240, 0.95)',
                      }}
                    >
                      <p className="font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
                        {formatBDDate(point.date, language)}
                      </p>
                      {point.total === 0 ? (
                        <p className="mt-1 text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'কোনো হাজিরা নথিভুক্ত নেই' : 'No attendance logged'}
                        </p>
                      ) : (
                        <div className="mt-1.5 space-y-1 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          <p className="flex items-center justify-between gap-4">
                            <span className="text-orange-600 dark:text-orange-400 font-semibold">
                              {language === 'bn' ? 'উপস্থিতি হার:' : 'Attendance:'}
                            </span>
                            <span className="font-bold">{point.rate}%</span>
                          </p>
                          <p className="flex items-center justify-between gap-4">
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {language === 'bn' ? 'সময়মতো:' : 'On-Time:'}
                            </span>
                            <span>{point.onTimeRate}%</span>
                          </p>
                          <p className="pt-1 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] text-slate-500 dark:text-slate-400">
                            {language === 'bn'
                              ? `উপস্থিত ${point.present} · বিলম্ব ${point.late} · অনুপস্থিত ${point.absent}`
                              : `Present ${point.present} · Late ${point.late} · Absent ${point.absent}`}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="rate"
                name={language === 'bn' ? 'মোট উপস্থিতি (%)' : 'Attendance Rate (%)'}
                stroke="#f97316"
                strokeWidth={2.5}
                connectNulls
                dot={{
                  r: 4,
                  fill: '#f97316',
                  stroke: darkMode ? '#1a120d' : '#ffffff',
                  strokeWidth: 2,
                }}
                activeDot={{ r: 6, fill: '#ea580c' }}
              />
              <Line
                type="monotone"
                dataKey="onTimeRate"
                name={language === 'bn' ? 'সময়মতো উপস্থিতি (%)' : 'On-Time Rate (%)'}
                stroke="#10b981"
                strokeWidth={1.8}
                strokeDasharray="4 4"
                connectNulls
                dot={{
                  r: 3,
                  fill: '#10b981',
                  stroke: darkMode ? '#1a120d' : '#ffffff',
                  strokeWidth: 1.5,
                }}
                activeDot={{ r: 5, fill: '#10b981' }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Clean Legend & Live Sync Note */}
      <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-orange-500 inline-block" aria-hidden="true" />
            {language === 'bn' ? 'মোট উপস্থিতি হার (উপস্থিত + বিলম্ব)' : 'Attendance Rate (Present + Late)'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-0.5 border-t-2 border-dashed border-emerald-500 inline-block"
              aria-hidden="true"
            />
            {language === 'bn' ? 'সময়মতো উপস্থিতি হার' : 'On-Time Rate'}
          </span>
        </div>
        {summary.loggedDays > 0 && summary.loggedDays < 3 && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? `গত ৩০ দিনে ${formatNumber(summary.loggedDays, 'bn')} দিনের হাজিরা পাওয়া গেছে · আরও তারিখের হাজিরা যুক্ত করলে ট্রেন্ড লাইন বিস্তৃত হবে`
              : `${summary.loggedDays} day(s) logged in the last 30 days · Mark more dates in Attendance to expand the line`}
          </span>
        )}
      </div>
    </section>
  );
};
