import { useMemo, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import {
  buildWeeklyCycles,
  buildYearlySummaries,
  formatKm,
  formatMoney,
  formatShortDate,
} from '../lib/csv';
import type { AppSettings, LedgerEntry, WeeklyCycle } from '../types';

type ClaimFilter = 'pending' | 'settled' | 'variance' | 'all';

interface ClaimsViewProps {
  entries: LedgerEntry[];
  settings: AppSettings;
  onSettleWeek: (
    fridayDate: string,
    weeklyKm: number,
    orgAmount: number,
    claimedRec: number,
    allowanceDate: string
  ) => void;
}

export function ClaimsView({ entries, settings, onSettleWeek }: ClaimsViewProps) {
  const [filter, setFilter] = useState<ClaimFilter>('pending');
  const [settling, setSettling] = useState<WeeklyCycle | null>(null);
  const [orgInput, setOrgInput] = useState('');
  const [claimedInput, setClaimedInput] = useState('');
  const [payoutDate, setPayoutDate] = useState('');

  const cycles = useMemo(
    () => buildWeeklyCycles(entries, settings.ratePerKm),
    [entries, settings.ratePerKm]
  );

  const yearly = useMemo(
    () => buildYearlySummaries(entries, settings.ratePerKm),
    [entries, settings.ratePerKm]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let settled = 0;
    let variance = 0;
    for (const c of cycles) {
      if (c.status === 'pending') pending += 1;
      if (c.status === 'settled') settled += 1;
      if (c.variance !== null && Math.abs(c.variance) > 1) variance += 1;
    }
    return { pending, settled, variance, all: cycles.length };
  }, [cycles]);

  const filtered = useMemo(() => {
    return cycles.filter((c) => {
      if (filter === 'pending') return c.status === 'pending';
      if (filter === 'settled') return c.status === 'settled';
      if (filter === 'variance') return c.variance !== null && Math.abs(c.variance) > 1;
      return true;
    });
  }, [cycles, filter]);

  const openSettleModal = (cycle: WeeklyCycle) => {
    setSettling(cycle);
    const baseOrg = cycle.orgAmount ?? cycle.estimatedOrg;
    setOrgInput(baseOrg.toFixed(2));
    setClaimedInput((cycle.claimedRec ?? Math.round(baseOrg)).toFixed(2));
    setPayoutDate(cycle.allowanceDate || new Date().toISOString().slice(0, 10));
  };

  const handleSettleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!settling) return;
    const org = Number(orgInput);
    const rec = Number(claimedInput);
    if (!Number.isFinite(org) || !Number.isFinite(rec)) return;
    onSettleWeek(settling.fridayDate, settling.weeklyKm, org, rec, payoutDate);
    setSettling(null);
  };

  const tabs: Array<{ id: ClaimFilter; label: string; count: number }> = [
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'settled', label: 'Settled', count: counts.settled },
    { id: 'variance', label: 'Variance', count: counts.variance },
    { id: 'all', label: 'All Weeks', count: counts.all },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-100">
          Weekly Petrol Claims
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400 mt-1">
          Saturday to Friday settlement cycles calculated at {formatMoney(settings.ratePerKm, settings.currencySymbol, 2)}/km for unsettled weeks.
        </p>
      </div>

      {/* Yearly Breakdown */}
      <section className="rounded-2xl bg-[#111113] border border-zinc-800/80 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800/80">
          <h2 className="text-sm font-semibold text-zinc-200">Yearly Allowance Summary</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800/70 text-xs font-medium text-zinc-500">
                <th className="py-2.5 pl-5 pr-3">Year</th>
                <th className="py-2.5 px-3 text-right">Work Days</th>
                <th className="py-2.5 px-3 text-right">Total KM</th>
                <th className="py-2.5 px-3 text-right">ORG Calc</th>
                <th className="py-2.5 px-3 text-right">Claimed</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Pending Est.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 text-sm font-mono tabular-nums">
              {yearly.map((y) => (
                <tr key={y.year}>
                  <td className="py-3 pl-5 pr-3 font-semibold text-zinc-100">{y.year}</td>
                  <td className="py-3 px-3 text-right text-zinc-400">{y.workingDays}</td>
                  <td className="py-3 px-3 text-right text-zinc-200">{formatKm(y.totalKm)}</td>
                  <td className="py-3 px-3 text-right text-zinc-400">
                    {formatMoney(y.totalOrg, settings.currencySymbol, 0)}
                  </td>
                  <td className="py-3 px-3 text-right text-zinc-100">
                    {formatMoney(y.totalClaimed, settings.currencySymbol, 0)}
                  </td>
                  <td
                    className={`py-3 pl-3 pr-5 text-right ${
                      y.pendingEstimate > 0 ? 'text-[#facc15] font-semibold' : 'text-zinc-600'
                    }`}
                  >
                    {y.pendingEstimate > 0
                      ? formatMoney(y.pendingEstimate, settings.currencySymbol, 0)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#facc15] text-[#0a0a0a]'
                  : 'bg-[#111113] text-zinc-400 border border-zinc-800/80 hover:text-zinc-100'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}
      </div>

      {/* Cycles List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#111113] border border-zinc-800/80 px-6 py-12 text-center text-sm text-zinc-500">
          No weekly claim cycles in this view.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#111113] border border-zinc-800/80 divide-y divide-zinc-800/70 overflow-hidden">
          {filtered.map((cycle) => {
            const isPending = cycle.status === 'pending';
            const displayOrg = cycle.orgAmount ?? cycle.estimatedOrg;
            return (
              <div
                key={cycle.fridayDate}
                className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-mono tabular-nums text-sm font-semibold text-zinc-100">
                      Fri {formatShortDate(cycle.fridayDate)}
                    </span>
                    <span className="text-xs text-zinc-500">
                      {cycle.workingDays} working days
                    </span>
                    <span className="text-xs text-zinc-600" aria-hidden="true">·</span>
                    <span
                      className={`text-xs font-medium ${
                        isPending
                          ? 'text-[#facc15]'
                          : cycle.status === 'settled'
                          ? 'text-emerald-400'
                          : 'text-zinc-500'
                      }`}
                    >
                      {isPending ? 'Pending' : cycle.status === 'settled' ? 'Settled' : 'Zero'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-mono tabular-nums text-zinc-400">
                    <span>{formatKm(cycle.weeklyKm)} km</span>
                    <span className="mx-2 text-zinc-700">·</span>
                    <span>
                      {cycle.orgAmount !== null ? 'ORG ' : 'Est. '}
                      {formatMoney(displayOrg, settings.currencySymbol, 2)}
                    </span>
                    {cycle.claimedRec !== null && (
                      <>
                        <span className="mx-2 text-zinc-700">·</span>
                        <span className="text-zinc-200">
                          REC {formatMoney(cycle.claimedRec, settings.currencySymbol, 0)}
                        </span>
                      </>
                    )}
                    {cycle.variance !== null && Math.abs(cycle.variance) >= 1 && (
                      <>
                        <span className="mx-2 text-zinc-700">·</span>
                        <span className={cycle.variance >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                          {cycle.variance >= 0 ? '+' : ''}
                          {formatMoney(cycle.variance, settings.currencySymbol, 0)}
                        </span>
                      </>
                    )}
                    {cycle.allowanceDate && (
                      <>
                        <span className="mx-2 text-zinc-700">·</span>
                        <span className="text-zinc-500">Paid {formatShortDate(cycle.allowanceDate)}</span>
                      </>
                    )}
                  </p>
                </div>

                {cycle.weeklyKm > 0 && (
                  <button
                    type="button"
                    onClick={() => openSettleModal(cycle)}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto ${
                      isPending
                        ? 'bg-[#facc15] text-[#0a0a0a] hover:bg-[#fde047]'
                        : 'border border-zinc-700/80 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {isPending ? (
                      <>
                        <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                        <span>Settle</span>
                      </>
                    ) : (
                      <span>Edit Claim</span>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Settle Modal */}
      {settling && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settle-title"
        >
          <form
            onSubmit={handleSettleSubmit}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#141416] border border-zinc-800 p-6 shadow-2xl space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto mb-1 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="settle-title" className="text-lg font-semibold text-zinc-100">
                  Settle Week Ending {formatShortDate(settling.fridayDate)}
                </h3>
                <p className="text-xs font-mono text-zinc-500 mt-0.5">
                  {formatKm(settling.weeklyKm)} km × {formatMoney(settings.ratePerKm, settings.currencySymbol, 2)}/km
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettling(null)}
                className="min-h-[40px] min-w-[40px] -mt-1 -mr-2 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="settle-org" className="block text-xs text-zinc-400 mb-1.5">
                  ORG Amount ({settings.currencySymbol})
                </label>
                <input
                  id="settle-org"
                  type="number"
                  step="0.01"
                  required
                  value={orgInput}
                  onChange={(e) => setOrgInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono tabular-nums text-sm focus:outline-none focus:border-[#facc15]"
                />
              </div>
              <div>
                <label htmlFor="settle-rec" className="block text-xs text-zinc-400 mb-1.5">
                  Claimed REC ({settings.currencySymbol})
                </label>
                <input
                  id="settle-rec"
                  type="number"
                  step="0.01"
                  required
                  value={claimedInput}
                  onChange={(e) => setClaimedInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono tabular-nums text-sm focus:outline-none focus:border-[#facc15]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="settle-date" className="block text-xs text-zinc-400 mb-1.5">
                Payout Date
              </label>
              <input
                id="settle-date"
                type="date"
                value={payoutDate}
                onChange={(e) => setPayoutDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono text-sm focus:outline-none focus:border-[#facc15]"
              />
            </div>

            <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSettling(null)}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-700/80 text-sm font-medium text-zinc-300 hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#facc15] text-[#0a0a0a] text-sm font-semibold hover:bg-[#fde047] cursor-pointer"
              >
                Save Settlement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
