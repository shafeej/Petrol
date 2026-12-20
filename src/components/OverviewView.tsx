import { useMemo, useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import {
  buildMonthlySeries,
  formatCompactDate,
  formatKm,
  formatMoney,
  formatShortDate,
  getRateHistory,
  summarizeEntries,
} from '../lib/csv';
import type { ActiveTab, AppSettings, BaselineMeta, LedgerEntry } from '../types';

interface OverviewViewProps {
  entries: LedgerEntry[];
  settings: AppSettings;
  baselineMeta: BaselineMeta | null;
  hasUnsavedChanges: boolean;
  onAddNew: () => void;
  onEditEntry: (entry: LedgerEntry) => void;
  onNavigate: (tab: ActiveTab) => void;
}

export function OverviewView({
  entries,
  settings,
  baselineMeta,
  hasUnsavedChanges,
  onAddNew,
  onEditEntry,
  onNavigate,
}: OverviewViewProps) {
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const summary = useMemo(
    () => summarizeEntries(entries, settings.ratePerKm),
    [entries, settings.ratePerKm]
  );

  const years = useMemo(() => {
    const s = new Set<string>();
    for (const e of entries) {
      const y = e.date.slice(0, 4);
      if (/^\d{4}$/.test(y)) s.add(y);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const monthlySeries = useMemo(
    () => buildMonthlySeries(entries, selectedYear),
    [entries, selectedYear]
  );

  const maxMonthlyKm = useMemo(
    () => Math.max(100, ...monthlySeries.map((m) => m.totalKm)),
    [monthlySeries]
  );

  const hoveredPoint = hoveredKey
    ? monthlySeries.find((m) => m.key === hoveredKey) ?? null
    : monthlySeries[monthlySeries.length - 1] ?? null;

  const rateHistory = useMemo(() => getRateHistory(entries), [entries]);
  const recentEntries = useMemo(() => [...entries].slice(-7).reverse(), [entries]);

  const activeTotalKm = useMemo(
    () => monthlySeries.reduce((acc, m) => acc + m.totalKm, 0),
    [monthlySeries]
  );

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Focal Hero Odometer Band */}
      <section className="rounded-2xl bg-[#111113] border border-zinc-800/90 p-5 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <p className="text-xs font-medium text-zinc-500">
              Latest odometer reading · {formatShortDate(summary.dateTo)}
            </p>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-mono tabular-nums text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-zinc-50">
                {formatKm(summary.latestOdometer)}
              </span>
              <span className="font-mono text-lg sm:text-xl text-[#facc15] font-medium">km</span>
            </div>
            <p className="mt-2.5 text-xs sm:text-sm text-zinc-400">
              <span>{summary.workingDays.toLocaleString('en-IN')} working days</span>
              <span className="mx-2 text-zinc-700" aria-hidden="true">·</span>
              <span>{formatShortDate(summary.dateFrom)} to {formatShortDate(summary.dateTo)}</span>
              {baselineMeta && (
                <>
                  <span className="mx-2 text-zinc-700" aria-hidden="true">·</span>
                  <span className="text-zinc-500">
                    Default: {baselineMeta.fileName}
                    {hasUnsavedChanges ? ' (modified)' : ''}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-[#facc15] text-[#0a0a0a] text-sm font-semibold hover:bg-[#fde047] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              <span>Log Daily KM</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('claims')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 rounded-xl border border-zinc-700/80 text-sm font-medium text-zinc-200 hover:bg-zinc-800/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Pending Claims</span>
              <ArrowRight className="w-4 h-4 text-zinc-400" />
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-[#111113] border border-zinc-800/80 p-4 sm:p-5">
          <span className="text-xs text-zinc-500 block">Total distance</span>
          <span className="mt-1.5 block font-mono tabular-nums text-xl sm:text-2xl font-semibold text-zinc-100">
            {formatKm(summary.totalKm)} <span className="text-xs font-normal text-zinc-500">km</span>
          </span>
          <span className="mt-1 block text-xs text-zinc-500 font-mono tabular-nums">
            {summary.totalRows.toLocaleString('en-IN')} rows logged
          </span>
        </div>

        <div className="rounded-2xl bg-[#111113] border border-zinc-800/80 p-4 sm:p-5">
          <span className="text-xs text-zinc-500 block">Total claimed</span>
          <span className="mt-1.5 block font-mono tabular-nums text-xl sm:text-2xl font-semibold text-zinc-100">
            {formatMoney(summary.totalClaimed, settings.currencySymbol, 0)}
          </span>
          <span className="mt-1 block text-xs text-zinc-500 font-mono tabular-nums">
            Variance {summary.variance >= 0 ? '+' : ''}
            {formatMoney(summary.variance, settings.currencySymbol, 0)}
          </span>
        </div>

        <div className="rounded-2xl bg-[#111113] border border-zinc-800/80 p-4 sm:p-5">
          <span className="text-xs text-zinc-500 block">Daily average</span>
          <span className="mt-1.5 block font-mono tabular-nums text-xl sm:text-2xl font-semibold text-zinc-100">
            {summary.avgDailyKm.toFixed(1)} <span className="text-xs font-normal text-zinc-500">km</span>
          </span>
          <span className="mt-1 block text-xs text-zinc-500 font-mono tabular-nums">
            {formatMoney(settings.ratePerKm, settings.currencySymbol, 2)} / km active
          </span>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('claims')}
          className="text-left rounded-2xl bg-[#111113] border border-[#facc15]/30 hover:border-[#facc15]/60 p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <span className="text-xs text-[#facc15] font-medium block">Pending claims</span>
          <span className="mt-1.5 block font-mono tabular-nums text-xl sm:text-2xl font-semibold text-zinc-100">
            {formatMoney(summary.pendingEstimate, settings.currencySymbol, 0)}
          </span>
          <span className="mt-1 block text-xs text-zinc-400 font-mono tabular-nums">
            {summary.pendingWeeks} weeks · {formatKm(summary.pendingKm)} km
          </span>
        </button>
      </section>

      {/* Main Analytics + Recent Ledger Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Distance Chart */}
        <section className="lg:col-span-2 rounded-2xl bg-[#111113] border border-zinc-800/80 p-5 sm:p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-100">Monthly Distance</h2>
              <p className="text-xs text-zinc-500 mt-0.5 font-mono tabular-nums">
                {selectedYear === 'ALL' ? 'All years' : selectedYear} · {formatKm(activeTotalKm)} km total
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0a0a0a] border border-zinc-800/80 overflow-x-auto">
              {['ALL', ...years].map((y) => {
                const active = selectedYear === y;
                return (
                  <button
                    key={y}
                    type="button"
                    onClick={() => {
                      setSelectedYear(y);
                      setHoveredKey(null);
                    }}
                    className={`min-h-[32px] px-3 rounded-lg text-xs font-medium font-mono transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-zinc-800 text-[#facc15]'
                        : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    {y === 'ALL' ? 'All' : y}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Tooltip Readout */}
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-zinc-800/70">
            <span className="text-sm font-medium text-zinc-200">
              {hoveredPoint ? `${hoveredPoint.month} ${hoveredPoint.year}` : '—'}
            </span>
            {hoveredPoint && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-zinc-400">
                <span className="text-[#facc15] font-semibold">
                  {formatKm(hoveredPoint.totalKm)} km
                </span>
                <span>{hoveredPoint.workingDays} days</span>
                <span>
                  {hoveredPoint.claimedAmount > 0
                    ? `Claimed ${formatMoney(hoveredPoint.claimedAmount, settings.currencySymbol, 0)}`
                    : 'Unclaimed'}
                </span>
              </div>
            )}
          </div>

          {/* Pure SVG Responsive Bar Chart */}
          <div className="mt-5 flex-1 flex items-end min-h-[190px] gap-[3px] sm:gap-1.5 overflow-x-auto pb-1">
            {monthlySeries.length === 0 ? (
              <div className="w-full py-12 text-center text-sm text-zinc-500">
                No monthly data for this selection.
              </div>
            ) : (
              monthlySeries.map((pt) => {
                const heightPct = Math.max(4, (pt.totalKm / maxMonthlyKm) * 100);
                const isSelected = hoveredPoint?.key === pt.key;
                const showLabel =
                  monthlySeries.length <= 14 ||
                  pt.month === 'Jan' ||
                  pt.key === monthlySeries[monthlySeries.length - 1].key;

                return (
                  <button
                    key={pt.key}
                    type="button"
                    onMouseEnter={() => setHoveredKey(pt.key)}
                    onFocus={() => setHoveredKey(pt.key)}
                    onClick={() => setHoveredKey(pt.key)}
                    className="group flex-1 min-w-[6px] sm:min-w-[10px] h-[176px] flex flex-col items-center justify-end cursor-pointer focus:outline-none"
                    aria-label={`${pt.month} ${pt.year}: ${pt.totalKm} km`}
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full rounded-t-sm transition-colors duration-150 ${
                          isSelected
                            ? 'bg-[#facc15]'
                            : 'bg-zinc-700/80 group-hover:bg-zinc-500'
                        }`}
                      />
                    </div>
                    <span className="mt-2 h-4 text-[10px] font-mono text-zinc-500 whitespace-nowrap leading-none">
                      {showLabel
                        ? monthlySeries.length <= 14
                          ? pt.month
                          : pt.year
                        : ''}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Rate History Footnote */}
          {rateHistory.length > 0 && (
            <div className="mt-5 pt-4 border-t border-zinc-800/70">
              <span className="text-xs font-medium text-zinc-500 block mb-2">
                Detected rate per km history
              </span>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-mono tabular-nums text-zinc-300">
                {rateHistory.map((r, i) => (
                  <div key={`${r.rate}-${r.from}-${i}`} className="flex items-center gap-1.5">
                    <span className={i === rateHistory.length - 1 ? 'text-[#facc15] font-semibold' : 'text-zinc-200'}>
                      {formatMoney(r.rate, settings.currencySymbol, 2)}/km
                    </span>
                    <span className="text-zinc-500">
                      ({r.from.slice(0, 7)} → {r.to.slice(0, 7)})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Recent 7 Days Ledger */}
        <section className="rounded-2xl bg-[#111113] border border-zinc-800/80 p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
            <h2 className="text-base font-semibold text-zinc-100">Recent 7 Days</h2>
            <button
              type="button"
              onClick={() => onNavigate('logbook')}
              className="text-xs font-medium text-[#facc15] hover:text-[#fde047] transition-colors cursor-pointer whitespace-nowrap"
            >
              View all
            </button>
          </div>

          <ul className="divide-y divide-zinc-800/70 flex-1">
            {recentEntries.map((entry) => {
              const isWorking = entry.status.toLowerCase() === 'working';
              return (
                <li key={entry.date}>
                  <button
                    type="button"
                    onClick={() => onEditEntry(entry)}
                    className="w-full min-h-[58px] py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-900/60 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-100 font-mono tabular-nums">
                        {formatCompactDate(entry.date)}
                        <span className="text-zinc-500 font-sans font-normal ml-2 text-xs">
                          {entry.day.slice(0, 3)}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-500 font-mono tabular-nums mt-0.5 truncate">
                        {isWorking && entry.startingKm !== null && entry.closingKm !== null
                          ? `${formatKm(entry.startingKm)} → ${formatKm(entry.closingKm)}`
                          : entry.status}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-semibold ${
                          isWorking ? 'text-[#facc15]' : 'text-zinc-500'
                        }`}
                      >
                        {isWorking ? `${formatKm(entry.dailyKm)} km` : '0 km'}
                      </span>
                      {entry.day === 'Friday' && entry.weeklyKm !== null && (
                        <span className="block text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5">
                          Wk {formatKm(entry.weeklyKm)}
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
