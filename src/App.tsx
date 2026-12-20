/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Database,
  Gauge,
  List,
  ReceiptText,
  WifiOff,
} from 'lucide-react';
import { ClaimsView } from './components/ClaimsView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DataBackupView } from './components/DataBackupView';
import { EntrySheet } from './components/EntrySheet';
import { InstallAppButton } from './components/InstallAppButton';
import { LogbookView } from './components/LogbookView';
import { OverviewView } from './components/OverviewView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  addDays,
  getDayName,
  getLatestValidOdometer,
  recalculateWeekEnding,
} from './lib/csv';
import {
  initializeLedgerStorage,
  loadSettings,
  promoteNewBaseline,
  resetWorkingToBaseline,
  restoreOriginalStarter,
  saveSettings,
  saveWorkingEntries,
  triggerCsvDownload,
} from './lib/storage';
import type { ActiveTab, AppSettings, BaselineMeta, LedgerEntry } from './types';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof Gauge }> = [
  { id: 'overview', label: 'Overview', icon: Gauge },
  { id: 'logbook', label: 'Logbook', icon: List },
  { id: 'claims', label: 'Claims', icon: ReceiptText },
  { id: 'data', label: 'Backup', icon: Database },
];

export default function App() {
  const isOnline = useOnlineStatus();

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [baselineMeta, setBaselineMeta] = useState<BaselineMeta | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [entrySheetOpen, setEntrySheetOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);
  const [deleteDatePending, setDeleteDatePending] = useState<string | null>(null);

  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const notify = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  const boot = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await initializeLedgerStorage();
      setEntries(data.entries);
      setBaselineMeta(data.baselineMeta);
      setHasUnsavedChanges(data.hasUnsavedChanges);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to initialize RouteLedger.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const defaultNewDate = useMemo(() => {
    const lastDate = entries[entries.length - 1]?.date;
    if (!lastDate) return new Date().toISOString().slice(0, 10);
    return addDays(lastDate, 1);
  }, [entries]);

  const defaultStartKm = useMemo(() => {
    if (!settings.autoFillStartingKm) return null;
    return getLatestValidOdometer(entries);
  }, [entries, settings.autoFillStartingKm]);

  const persistWorking = useCallback((nextEntries: LedgerEntry[]) => {
    const sorted = [...nextEntries].sort((a, b) => a.date.localeCompare(b.date));
    setEntries(sorted);
    setHasUnsavedChanges(true);
    void saveWorkingEntries(sorted, true);
  }, []);

  const handleSaveEntry = useCallback(
    (saved: LedgerEntry, originalDate?: string) => {
      let next = [...entries];
      if (originalDate && originalDate !== saved.date) {
        next = next.filter((e) => e.date !== originalDate);
      }

      const existingIdx = next.findIndex((e) => e.date === saved.date);
      if (existingIdx !== -1) {
        next[existingIdx] = saved;
      } else {
        next.push(saved);
      }

      next.sort((a, b) => a.date.localeCompare(b.date));
      next = recalculateWeekEnding(next, saved.date);
      if (originalDate && originalDate !== saved.date) {
        next = recalculateWeekEnding(next, originalDate);
      }

      persistWorking(next);
      setEntrySheetOpen(false);
      setEditingEntry(null);
      notify(originalDate ? `Updated ${saved.date}.` : `Logged ${saved.date}.`);
    },
    [entries, persistWorking, notify]
  );

  const handleConfirmDelete = useCallback(() => {
    if (!deleteDatePending) return;
    let next = entries.filter((e) => e.date !== deleteDatePending);
    next = recalculateWeekEnding(next, deleteDatePending);
    persistWorking(next);
    setDeleteDatePending(null);
    setEntrySheetOpen(false);
    setEditingEntry(null);
    notify(`Deleted entry ${deleteDatePending}.`);
  }, [deleteDatePending, entries, persistWorking, notify]);

  const handleSettleWeek = useCallback(
    (
      fridayDate: string,
      weeklyKm: number,
      orgAmount: number,
      claimedRec: number,
      allowanceDate: string
    ) => {
      let next = [...entries];
      const idx = next.findIndex((e) => e.date === fridayDate);
      if (idx !== -1) {
        next[idx] = {
          ...next[idx],
          weeklyKm,
          orgAmount,
          claimedRec,
          allowanceDate,
        };
      } else {
        next.push({
          date: fridayDate,
          day: getDayName(fridayDate),
          startingKm: null,
          closingKm: null,
          dailyKm: 0,
          status: 'Empty',
          note: '',
          weeklyKm,
          orgAmount,
          claimedRec,
          allowanceDate,
        });
      }
      persistWorking(next);
      notify(`Settled week ending ${fridayDate}.`);
    },
    [entries, persistWorking, notify]
  );

  const handlePromoteBaseline = useCallback(
    async (
      nextEntries: LedgerEntry[],
      source: 'csv_import' | 'drive_restore',
      fileName: string,
      driveFileId?: string
    ) => {
      const meta = await promoteNewBaseline(nextEntries, source, fileName, driveFileId);
      setEntries([...nextEntries].sort((a, b) => a.date.localeCompare(b.date)));
      setBaselineMeta(meta);
      setHasUnsavedChanges(false);
    },
    []
  );

  const handleResetToBaseline = useCallback(async () => {
    const data = await resetWorkingToBaseline();
    setEntries(data.entries);
    setBaselineMeta(data.baselineMeta);
    setHasUnsavedChanges(false);
  }, []);

  const handleRestoreStarter = useCallback(async () => {
    const data = await restoreOriginalStarter();
    setEntries(data.entries);
    setBaselineMeta(data.baselineMeta);
    setHasUnsavedChanges(false);
  }, []);

  const openAddNew = () => {
    setEditingEntry(null);
    setEntrySheetOpen(true);
  };

  const openEdit = (entry: LedgerEntry) => {
    setEditingEntry(entry);
    setEntrySheetOpen(true);
  };

  return (
    <div className="min-h-dvh bg-[#0a0a0a] text-zinc-100 flex flex-col">
      {/* Top Bar Contract: 3 zones, single row */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#0a0a0a]/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          {/* Zone 1: Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg sm:text-xl font-extrabold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#facc15] rounded-md"
          >
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#facc15]" aria-hidden="true" />
            <span>RouteLedger</span>
          </button>

          {/* Zone 2: Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-[#facc15]' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[21px] h-0.5 bg-[#facc15]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Signal Gold Install App button */}
          <div className="flex items-center shrink-0">
            <InstallAppButton />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 md:pb-12">
        {isLoading ? (
          <div className="space-y-4 py-8">
            <div className="h-36 rounded-2xl bg-[#111113] border border-zinc-800/70 animate-pulse" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-2xl bg-[#111113] border border-zinc-800/70 animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div className="rounded-2xl bg-[#111113] border border-red-500/30 p-6 text-center space-y-4">
            <p className="text-sm text-red-300">{loadError}</p>
            <button
              type="button"
              onClick={boot}
              className="min-h-[44px] px-5 rounded-xl bg-[#facc15] text-[#0a0a0a] text-sm font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewView
                entries={entries}
                settings={settings}
                baselineMeta={baselineMeta}
                hasUnsavedChanges={hasUnsavedChanges}
                onAddNew={openAddNew}
                onEditEntry={openEdit}
                onNavigate={setActiveTab}
              />
            )}
            {activeTab === 'logbook' && (
              <LogbookView
                entries={entries}
                settings={settings}
                onAddNew={openAddNew}
                onEditEntry={openEdit}
              />
            )}
            {activeTab === 'claims' && (
              <ClaimsView
                entries={entries}
                settings={settings}
                onSettleWeek={handleSettleWeek}
              />
            )}
            {activeTab === 'data' && (
              <DataBackupView
                entries={entries}
                baselineMeta={baselineMeta}
                hasUnsavedChanges={hasUnsavedChanges}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onPromoteBaseline={handlePromoteBaseline}
                onResetToBaseline={handleResetToBaseline}
                onRestoreStarter={handleRestoreStarter}
                onExportCsv={() => triggerCsvDownload(entries)}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (keeps combined sticky height <= 15% of viewport) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0a0a0a]/95 backdrop-blur-md border-t border-zinc-800/90 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-4 h-[60px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-[#facc15]' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[11px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-50 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0a0a0a] shadow-lg">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Offline mode — local data active</span>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 md:bottom-5 right-4 z-50 max-w-sm rounded-xl px-4 py-2.5 text-sm font-medium shadow-xl border ${
            toast.tone === 'error'
              ? 'bg-[#1c1012] border-red-500/40 text-red-200'
              : 'bg-[#18181b] border-zinc-700 text-zinc-100'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Daily Entry Sheet */}
      <EntrySheet
        open={entrySheetOpen}
        entry={editingEntry}
        defaultDate={defaultNewDate}
        defaultStartingKm={defaultStartKm}
        currencySymbol={settings.currencySymbol}
        ratePerKm={settings.ratePerKm}
        onSave={handleSaveEntry}
        onDelete={(date) => setDeleteDatePending(date)}
        onClose={() => {
          setEntrySheetOpen(false);
          setEditingEntry(null);
        }}
      />

      {/* Delete Entry Confirmation */}
      <ConfirmDialog
        open={deleteDatePending !== null}
        title="Delete Daily Log?"
        description={`Remove the entry for ${deleteDatePending ?? ''}? That week's Friday KM total will be recalculated automatically.`}
        confirmLabel="Delete Entry"
        tone="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteDatePending(null)}
      />
    </div>
  );
}
