import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, Plus, Search, X } from 'lucide-react';
import { detectAnomalies, formatKm, formatMoney, formatShortDate } from '../lib/csv';
import type { AppSettings, LedgerEntry } from '../types';

type FilterMode = 'all' | 'working' | 'off' | 'empty' | 'friday' | 'anomalies';

interface LogbookViewProps {
  entries: LedgerEntry[];
  settings: AppSettings;
  onAddNew: () => void;
  onEditEntry: (entry: LedgerEntry) => void;
}

const PAGE_SIZE = 60;

export function LogbookView({ entries, settings, onAddNew, onEditEntry }: LogbookViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const anomalies = useMemo(() => detectAnomalies(entries), [entries]);

  const years = useMemo(() => {
    const s = new Set<string>();
    for (const e of entries) {
      const y = e.date.slice(0, 4);
      if (/^\d{4}$/.test(y)) s.add(y);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...entries]
      .reverse()
      .filter((e) => {
        if (yearFilter !== 'ALL' && !e.date.startsWith(yearFilter)) return false;

        const st = e.status.toLowerCase();
        if (filter === 'working' && st !== 'working') return false;
        if (filter === 'off' && (st === 'working' || st === 'empty')) return false;
        if (filter === 'empty' && st !== 'empty') return false;
        if (filter === 'friday' && e.day.toLowerCase() !== 'friday') return false;
        if (filter === 'anomalies' && !anomalies.has(e.date)) return false;

        if (!q) return true;
        return (
          e.date.includes(q) ||
          e.day.toLowerCase().includes(q) ||
          st.includes(q) ||
          e.note.toLowerCase().includes(q) ||
          String(e.startingKm ?? '').includes(q) ||
          String(e.closingKm ?? '').includes(q)
        );
      });
  }, [entries, query, filter, yearFilter, anomalies]);

  const displayed = filtered.slice(0, visibleCount);
  const filteredKm = useMemo(
    () => filtered.reduce((acc, e) => acc + (e.dailyKm || 0), 0),
    [filtered]
  );

  const filterTabs: Array<{ id: FilterMode; label: string; count?: number }> = [
    { id: 'all', label: 'All' },
    { id: 'working', label: 'Working' },
    { id: 'off', label: 'Leave / Off' },
    { id: 'empty', label: 'Empty' },
    { id: 'friday', label: 'Fridays' },
    { id: 'anomalies', label: 'Gaps', count: anomalies.size },
  ];

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-100">Daily Logbook</h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1 font-mono tabular-nums">
            {filtered.length.toLocaleString('en-IN')} rows · {formatKm(filteredKm)} km
            {anomalies.size > 0 && ` · ${anomalies.size} odometer discontinuities`}
          </p>
        </div>

        <button
          type="button"
          onClick={onAddNew}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#facc15] text-[#0a0a0a] text-sm font-semibold hover:bg-[#fde047] transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} />
          <span>New Log</span>
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Search date, status, note, or odometer..."
            className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-[#111113] border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#facc15] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] flex items-center justify-center text-zinc-500 hover:text-zinc-200 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <select
          value={yearFilter}
          onChange={(e) => {
            setYearFilter(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          aria-label="Filter by year"
          className="min-h-[44px] px-3.5 rounded-xl bg-[#111113] border border-zinc-800 text-sm font-mono text-zinc-200 focus:outline-none focus:border-[#facc15] cursor-pointer"
        >
          <option value="ALL">All years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFilter(tab.id);
                setVisibleCount(PAGE_SIZE);
              }}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#facc15] text-[#0a0a0a]'
                  : 'bg-[#111113] text-zinc-400 border border-zinc-800/80 hover:text-zinc-100 hover:border-zinc-700'
              }`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 ? ` (${tab.count})` : ''}
            </button>
          );
        })}
      </div>

      {/* Empty State */}
      {displayed.length === 0 ? (
        <div className="rounded-2xl bg-[#111113] border border-zinc-800/80 px-6 py-14 text-center">
          <p className="text-sm text-zinc-300 font-medium">No matching log entries</p>
          <p className="text-xs text-zinc-500 mt-1">Adjust your search or filter to see more records.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilter('all');
              setYearFilter('ALL');
            }}
            className="mt-4 min-h-[40px] px-4 rounded-xl border border-zinc-700 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#111113] border border-zinc-800/80 overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800/80 text-xs font-medium text-zinc-500">
                  <th className="py-3 pl-5 pr-3">Date</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Start KM</th>
                  <th className="py-3 px-3 text-right">Close KM</th>
                  <th className="py-3 px-3 text-right">Daily KM</th>
                  <th className="py-3 px-3 text-right">Weekly KM</th>
                  <th className="py-3 pl-3 pr-5 text-right">Claimed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 text-sm">
                {displayed.map((entry) => {
                  const anomaly = anomalies.get(entry.date);
                  const isWorking = entry.status.toLowerCase() === 'working';
                  return (
                    <tr
                      key={entry.date}
                      onClick={() => onEditEntry(entry)}
                      className="hover:bg-zinc-900/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                        <span className="font-mono tabular-nums text-zinc-100">{entry.date}</span>
                        <span className="ml-2 text-xs text-zinc-500">{entry.day.slice(0, 3)}</span>
                      </td>
                      <td className="py-3 px-3 max-w-[200px] truncate">
                        <span className={isWorking ? 'text-zinc-300' : 'text-zinc-400'}>
                          {entry.status}
                        </span>
                        {anomaly && (
                          <span
                            className="inline-flex items-center gap-1 ml-2 text-xs text-amber-400"
                            title={anomaly.detail}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Gap</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-400">
                        {formatKm(entry.startingKm)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-300">
                        {formatKm(entry.closingKm)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                          isWorking ? 'text-[#facc15]' : 'text-zinc-600'
                        }`}
                      >
                        {isWorking ? formatKm(entry.dailyKm) : '0'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-400">
                        {entry.weeklyKm !== null ? formatKm(entry.weeklyKm) : '—'}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right font-mono tabular-nums text-zinc-200">
                        {entry.claimedRec !== null
                          ? formatMoney(entry.claimedRec, settings.currencySymbol, 0)
                          : entry.orgAmount !== null
                          ? formatMoney(entry.orgAmount, settings.currencySymbol, 0)
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Tap List */}
          <ul className="md:hidden divide-y divide-zinc-800/70">
            {displayed.map((entry) => {
              const anomaly = anomalies.get(entry.date);
              const isWorking = entry.status.toLowerCase() === 'working';
              return (
                <li key={entry.date}>
                  <button
                    type="button"
                    onClick={() => onEditEntry(entry)}
                    className="w-full min-h-[66px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-zinc-900 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                        <span className="font-mono tabular-nums">{formatShortDate(entry.date)}</span>
                        <span className="text-xs text-zinc-500 font-normal">
                          {entry.day.slice(0, 3)}
                        </span>
                        {anomaly && (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 font-mono tabular-nums mt-1 truncate">
                        {isWorking && entry.startingKm !== null && entry.closingKm !== null
                          ? `${formatKm(entry.startingKm)} → ${formatKm(entry.closingKm)}`
                          : entry.note || entry.status}
                        {entry.weeklyKm !== null && ` · Wk ${formatKm(entry.weeklyKm)} km`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span
                          className={`font-mono tabular-nums text-sm font-semibold ${
                            isWorking ? 'text-[#facc15]' : 'text-zinc-500'
                          }`}
                        >
                          {isWorking ? `${formatKm(entry.dailyKm)} km` : '0 km'}
                        </span>
                        {entry.claimedRec !== null && (
                          <span className="block text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                            {formatMoney(entry.claimedRec, settings.currencySymbol, 0)}
                          </span>
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-600" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Load More */}
          {filtered.length > visibleCount && (
            <div className="px-4 py-4 border-t border-zinc-800/80 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="min-h-[42px] px-5 rounded-xl border border-zinc-700/80 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Show more ({filtered.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
