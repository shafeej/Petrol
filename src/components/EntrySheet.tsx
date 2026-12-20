import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import { formatKm, formatMoney, getDayName } from '../lib/csv';
import type { LedgerEntry } from '../types';

const QUICK_STATUSES = ['Working', 'LEAVE', 'SUNDAY', 'HOLIDAY', 'WEEKEND', 'Empty'];

interface EntrySheetProps {
  open: boolean;
  entry: LedgerEntry | null; // null = creating new
  defaultDate: string;
  defaultStartingKm: number | null;
  currencySymbol: string;
  ratePerKm: number;
  onSave: (entry: LedgerEntry, originalDate?: string) => void;
  onDelete?: (date: string) => void;
  onClose: () => void;
}

export function EntrySheet({
  open,
  entry,
  defaultDate,
  defaultStartingKm,
  currencySymbol,
  ratePerKm,
  onSave,
  onDelete,
  onClose,
}: EntrySheetProps) {
  const [date, setDate] = useState(defaultDate);
  const [startingKm, setStartingKm] = useState('');
  const [closingKm, setClosingKm] = useState('');
  const [manualDailyKm, setManualDailyKm] = useState('');
  const [status, setStatus] = useState('Working');
  const [customStatus, setCustomStatus] = useState('');
  const [note, setNote] = useState('');
  const [orgAmount, setOrgAmount] = useState('');
  const [claimedRec, setClaimedRec] = useState('');
  const [allowanceDate, setAllowanceDate] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (entry) {
      setDate(entry.date);
      setStartingKm(entry.startingKm !== null ? String(entry.startingKm) : '');
      setClosingKm(entry.closingKm !== null ? String(entry.closingKm) : '');
      setManualDailyKm(String(entry.dailyKm ?? 0));
      if (QUICK_STATUSES.includes(entry.status)) {
        setStatus(entry.status);
        setCustomStatus('');
      } else {
        setStatus('CUSTOM');
        setCustomStatus(entry.status);
      }
      setNote(entry.note || '');
      setOrgAmount(entry.orgAmount !== null ? String(entry.orgAmount) : '');
      setClaimedRec(entry.claimedRec !== null ? String(entry.claimedRec) : '');
      setAllowanceDate(entry.allowanceDate && entry.allowanceDate !== '0' ? entry.allowanceDate : '');
    } else {
      setDate(defaultDate);
      setStartingKm(defaultStartingKm !== null ? String(defaultStartingKm) : '');
      setClosingKm('');
      setManualDailyKm('0');
      setStatus('Working');
      setCustomStatus('');
      setNote('');
      setOrgAmount('');
      setClaimedRec('');
      setAllowanceDate('');
    }
  }, [open, entry, defaultDate, defaultStartingKm]);

  if (!open) return null;

  const isWorking = status === 'Working';
  const startNum = startingKm.trim() === '' ? null : Number(startingKm);
  const closeNum = closingKm.trim() === '' ? null : Number(closingKm);
  const computedDaily =
    isWorking && startNum !== null && closeNum !== null && Number.isFinite(startNum) && Number.isFinite(closeNum)
      ? closeNum - startNum
      : isWorking
      ? Number(manualDailyKm) || 0
      : 0;

  const dayName = getDayName(date);
  const isFriday = dayName === 'Friday';
  const estDailyAmount = computedDaily > 0 ? computedDaily * ratePerKm : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Enter a valid date (YYYY-MM-DD).');
      return;
    }

    const resolvedStatus = status === 'CUSTOM' ? customStatus.trim() || 'LEAVE' : status;

    if (isWorking && startNum !== null && closeNum !== null && closeNum < startNum) {
      setError('Closing KM cannot be less than Starting KM.');
      return;
    }

    const saved: LedgerEntry = {
      date,
      day: dayName,
      startingKm: isWorking && startNum !== null && Number.isFinite(startNum) ? startNum : null,
      closingKm: isWorking && closeNum !== null && Number.isFinite(closeNum) ? closeNum : null,
      dailyKm: isWorking ? Math.max(0, Math.round(computedDaily)) : 0,
      status: resolvedStatus,
      note: note.trim() || (resolvedStatus !== 'Working' && resolvedStatus !== 'Empty' ? resolvedStatus : ''),
      weeklyKm: entry?.weeklyKm ?? null,
      orgAmount: orgAmount.trim() !== '' && Number.isFinite(Number(orgAmount)) ? Number(orgAmount) : null,
      claimedRec: claimedRec.trim() !== '' && Number.isFinite(Number(claimedRec)) ? Number(claimedRec) : null,
      allowanceDate: allowanceDate.trim(),
    };

    onSave(saved, entry?.date);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-sheet-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141416] border border-zinc-800 shadow-2xl overflow-hidden"
      >
        <div className="px-6 pt-3 sm:pt-5 pb-4 border-b border-zinc-800/80 shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 id="entry-sheet-title" className="text-lg font-semibold text-zinc-100">
                {entry ? 'Edit Daily Log' : 'New Daily Log'}
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5 font-mono">
                {date} {dayName ? `· ${dayName}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
              aria-label="Close entry form"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Date */}
          <div>
            <label htmlFor="entry-date" className="block text-xs font-medium text-zinc-400 mb-1.5">
              Date
            </label>
            <input
              id="entry-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono text-sm focus:outline-none focus:border-[#facc15] transition-colors"
            />
          </div>

          {/* Status buttons */}
          <div>
            <span className="block text-xs font-medium text-zinc-400 mb-2">Status</span>
            <div className="flex flex-wrap gap-2">
              {QUICK_STATUSES.map((s) => {
                const active = status === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#facc15] text-[#0a0a0a]'
                        : 'bg-[#0e0e10] text-zinc-300 border border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setStatus('CUSTOM')}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  status === 'CUSTOM'
                    ? 'bg-[#facc15] text-[#0a0a0a]'
                    : 'bg-[#0e0e10] text-zinc-300 border border-zinc-800 hover:border-zinc-600'
                }`}
              >
                Other
              </button>
            </div>
            {status === 'CUSTOM' && (
              <input
                type="text"
                value={customStatus}
                onChange={(e) => setCustomStatus(e.target.value)}
                placeholder="e.g. ONAM, STRIKE, WEDDING"
                className="mt-2.5 w-full min-h-[44px] px-3.5 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 text-sm focus:outline-none focus:border-[#facc15]"
              />
            )}
          </div>

          {/* Odometer fields */}
          {isWorking && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="entry-start" className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Starting KM
                  </label>
                  <input
                    id="entry-start"
                    type="number"
                    inputMode="numeric"
                    value={startingKm}
                    onChange={(e) => setStartingKm(e.target.value)}
                    placeholder="196299"
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono tabular-nums text-base focus:outline-none focus:border-[#facc15] transition-colors"
                  />
                </div>
                <div>
                  <label htmlFor="entry-close" className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Closing KM
                  </label>
                  <input
                    id="entry-close"
                    type="number"
                    inputMode="numeric"
                    value={closingKm}
                    onChange={(e) => setClosingKm(e.target.value)}
                    placeholder="196435"
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono tabular-nums text-base focus:outline-none focus:border-[#facc15] transition-colors"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#0e0e10] border border-zinc-800/80">
                <div>
                  <span className="text-xs text-zinc-500 block">Calculated distance</span>
                  <span className="font-mono tabular-nums text-xl font-semibold text-[#facc15]">
                    {computedDaily >= 0 ? `${formatKm(computedDaily)} km` : 'Invalid'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs text-zinc-500 block">Est. allowance</span>
                  <span className="font-mono tabular-nums text-sm font-medium text-zinc-200">
                    {formatMoney(estDailyAmount, currencySymbol, 2)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Note */}
          <div>
            <label htmlFor="entry-note" className="block text-xs font-medium text-zinc-400 mb-1.5">
              Note (optional)
            </label>
            <input
              id="entry-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional route note or reason"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 text-sm focus:outline-none focus:border-[#facc15]"
            />
          </div>

          {/* Friday claim fields */}
          {(isFriday || orgAmount !== '' || claimedRec !== '') && (
            <div className="pt-4 border-t border-zinc-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">Friday Weekly Settlement</span>
                {entry?.weeklyKm !== null && entry?.weeklyKm !== undefined && (
                  <span className="text-xs font-mono text-zinc-500">
                    Weekly: {formatKm(entry.weeklyKm)} km
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="entry-org" className="block text-xs text-zinc-500 mb-1">
                    ORG Amount ({currencySymbol})
                  </label>
                  <input
                    id="entry-org"
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={orgAmount}
                    onChange={(e) => setOrgAmount(e.target.value)}
                    placeholder="2687.04"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono tabular-nums text-sm focus:outline-none focus:border-[#facc15]"
                  />
                </div>
                <div>
                  <label htmlFor="entry-rec" className="block text-xs text-zinc-500 mb-1">
                    Claimed REC ({currencySymbol})
                  </label>
                  <input
                    id="entry-rec"
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={claimedRec}
                    onChange={(e) => setClaimedRec(e.target.value)}
                    placeholder="2687.00"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono tabular-nums text-sm focus:outline-none focus:border-[#facc15]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="entry-adate" className="block text-xs text-zinc-500 mb-1">
                  Allowance Payout Date
                </label>
                <input
                  id="entry-adate"
                  type="date"
                  value={allowanceDate}
                  onChange={(e) => setAllowanceDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0e0e10] border border-zinc-800 text-zinc-100 font-mono text-sm focus:outline-none focus:border-[#facc15]"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-zinc-800/80 flex items-center justify-between gap-3 bg-[#141416] shrink-0 pb-safe">
          {entry && onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(entry.date)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-sm font-medium text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-zinc-700/80 text-sm font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#facc15] text-[#0a0a0a] text-sm font-semibold hover:bg-[#fde047] transition-colors cursor-pointer whitespace-nowrap"
            >
              {entry ? 'Save Changes' : 'Save Log'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
