import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CloudUpload,
  Download,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatKm,
  formatShortDate,
  parseCsvToEntries,
  serializeEntriesToCsv,
} from '../lib/csv';
import {
  clearCachedDriveToken,
  getCachedDriveToken,
  initDriveAuth,
  signInForDrive,
  signOutFromDrive,
} from '../lib/googleAuth';
import {
  createDriveBackup,
  deleteDriveBackup,
  downloadDriveBackup,
  DriveAuthError,
  listDriveBackups,
  updateDriveBackup,
} from '../lib/googleDrive';
import type {
  AppSettings,
  BaselineMeta,
  DriveBackupFile,
  LedgerEntry,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface DataBackupViewProps {
  entries: LedgerEntry[];
  baselineMeta: BaselineMeta | null;
  hasUnsavedChanges: boolean;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onPromoteBaseline: (
    nextEntries: LedgerEntry[],
    source: 'csv_import' | 'drive_restore',
    fileName: string,
    driveFileId?: string
  ) => Promise<void>;
  onResetToBaseline: () => Promise<void>;
  onRestoreStarter: () => Promise<void>;
  onExportCsv: () => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

type PendingAction =
  | { kind: 'reset_baseline' }
  | { kind: 'restore_starter' }
  | { kind: 'import_csv'; fileName: string; parsed: LedgerEntry[]; totalKm: number }
  | { kind: 'drive_update'; file: DriveBackupFile }
  | { kind: 'drive_delete'; file: DriveBackupFile }
  | { kind: 'drive_restore'; file: DriveBackupFile; parsed: LedgerEntry[]; totalKm: number };

export function DataBackupView({
  entries,
  baselineMeta,
  hasUnsavedChanges,
  settings,
  onUpdateSettings,
  onPromoteBaseline,
  onResetToBaseline,
  onRestoreStarter,
  onExportCsv,
  onNotify,
}: DataBackupViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Google Drive auth & file list state
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(() => getCachedDriveToken());
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);

  const [rateDraft, setRateDraft] = useState(String(settings.ratePerKm));

  const fetchBackups = useCallback(async (token: string) => {
    setIsLoadingFiles(true);
    setDriveError(null);
    try {
      const files = await listDriveBackups(token);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedDriveToken();
        setDriveToken(null);
        setDriveError('Your Google Drive session expired. Please sign in again.');
      } else {
        setDriveError(err instanceof Error ? err.message : 'Unable to load Drive backups.');
      }
    } finally {
      setIsLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    return initDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveToken(token);
        void fetchBackups(token);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setDriveFiles([]);
      }
    );
  }, [fetchBackups]);

  const handleConnectDrive = async () => {
    setIsConnecting(true);
    setDriveError(null);
    try {
      const { user, accessToken } = await signInForDrive();
      setDriveUser(user);
      setDriveToken(accessToken);
      await fetchBackups(accessToken);
      onNotify('Connected to Google Drive.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.';
      setDriveError(msg.includes('popup') ? 'Pop-up was closed or blocked. Please allow pop-ups and try again.' : msg);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectDrive = async () => {
    await signOutFromDrive();
    setDriveUser(null);
    setDriveToken(null);
    setDriveFiles([]);
    setDriveError(null);
    onNotify('Disconnected from Google Drive.');
  };

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCsvToEntries(text);
      const totalKm = parsed.reduce((acc, r) => acc + (r.dailyKm || 0), 0);
      setPendingAction({ kind: 'import_csv', fileName: file.name, parsed, totalKm });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not parse CSV file.', 'error');
    }
  };

  const handleCreateDriveBackup = async () => {
    if (!driveToken) return;
    setIsUploading(true);
    setDriveError(null);
    try {
      const csv = serializeEntriesToCsv(entries);
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
      const fileName = `RouteLedger_Backup_${stamp}.csv`;
      const desc = `RouteLedger backup: ${entries.length} rows, latest ${entries[entries.length - 1]?.date ?? ''}`;
      const created = await createDriveBackup(driveToken, csv, fileName, desc);
      setDriveFiles((prev) => [created, ...prev]);
      onNotify(`Saved ${created.name} to Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedDriveToken();
        setDriveToken(null);
        setDriveError(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : 'Failed to upload backup.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handlePrepareDriveRestore = async (file: DriveBackupFile) => {
    if (!driveToken) return;
    setIsLoadingFiles(true);
    setDriveError(null);
    try {
      const csvText = await downloadDriveBackup(driveToken, file.id);
      const parsed = parseCsvToEntries(csvText);
      const totalKm = parsed.reduce((acc, r) => acc + (r.dailyKm || 0), 0);
      setPendingAction({ kind: 'drive_restore', file, parsed, totalKm });
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedDriveToken();
        setDriveToken(null);
        setDriveError(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : 'Could not read CSV from Drive.');
      }
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    setIsConfirmBusy(true);
    try {
      if (pendingAction.kind === 'reset_baseline') {
        await onResetToBaseline();
        onNotify(`Reloaded from default backup: ${baselineMeta?.fileName ?? 'baseline'}.`);
      } else if (pendingAction.kind === 'restore_starter') {
        await onRestoreStarter();
        onNotify('Restored original starter CSV dataset.');
      } else if (pendingAction.kind === 'import_csv') {
        await onPromoteBaseline(pendingAction.parsed, 'csv_import', pendingAction.fileName);
        onNotify(`Imported ${pendingAction.fileName} as your new default dataset.`);
      } else if (pendingAction.kind === 'drive_restore') {
        await onPromoteBaseline(
          pendingAction.parsed,
          'drive_restore',
          pendingAction.file.name,
          pendingAction.file.id
        );
        onNotify(`Restored ${pendingAction.file.name} as your new default dataset.`);
      } else if (pendingAction.kind === 'drive_update' && driveToken) {
        const csv = serializeEntriesToCsv(entries);
        const desc = `RouteLedger backup: ${entries.length} rows, updated ${new Date().toISOString().slice(0, 10)}`;
        const updated = await updateDriveBackup(
          driveToken,
          pendingAction.file.id,
          csv,
          pendingAction.file.name,
          desc
        );
        setDriveFiles((prev) =>
          prev.map((f) => (f.id === updated.id ? updated : f))
        );
        onNotify(`Updated ${updated.name} on Google Drive.`);
      } else if (pendingAction.kind === 'drive_delete' && driveToken) {
        await deleteDriveBackup(driveToken, pendingAction.file.id);
        setDriveFiles((prev) => prev.filter((f) => f.id !== pendingAction.file.id));
        onNotify(`Deleted ${pendingAction.file.name} from Google Drive.`);
      }
      setPendingAction(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedDriveToken();
        setDriveToken(null);
        setDriveError(err.message);
      } else {
        onNotify(err instanceof Error ? err.message : 'Action failed.', 'error');
      }
      setPendingAction(null);
    } finally {
      setIsConfirmBusy(false);
    }
  };

  const applyRateSetting = () => {
    const num = Number(rateDraft);
    if (!Number.isFinite(num) || num <= 0) {
      setRateDraft(String(settings.ratePerKm));
      return;
    }
    onUpdateSettings({ ...settings, ratePerKm: Number(num.toFixed(2)) });
    onNotify(`Updated default rate to ${settings.currencySymbol}${num.toFixed(2)}/km.`);
  };

  const confirmProps = (() => {
    if (!pendingAction) return null;
    switch (pendingAction.kind) {
      case 'reset_baseline':
        return {
          title: 'Reset Working Session?',
          description:
            'This clears your working edits and reloads from your last imported or Google Drive-restored default dataset (not the original starter CSV).',
          details: [
            { label: 'Default dataset', value: baselineMeta?.fileName ?? '—' },
            { label: 'Source', value: baselineMeta?.label ?? '—' },
            { label: 'Rows restored', value: String(baselineMeta?.rowCount ?? 0) },
          ],
          confirmLabel: 'Reset Session',
          tone: 'danger' as const,
        };
      case 'restore_starter':
        return {
          title: 'Restore Original Starter CSV?',
          description:
            'This replaces your active default backup and working session with the original bundled petrol_allowance_clean.csv dataset.',
          confirmLabel: 'Restore Starter',
          tone: 'danger' as const,
        };
      case 'import_csv':
        return {
          title: 'Set Imported CSV as New Default?',
          description:
            'This dataset will be saved to persistent device storage as your new preloaded default backup and active working session.',
          details: [
            { label: 'File', value: pendingAction.fileName },
            { label: 'Rows', value: pendingAction.parsed.length.toLocaleString('en-IN') },
            {
              label: 'Date range',
              value: `${pendingAction.parsed[0]?.date ?? ''} → ${pendingAction.parsed[pendingAction.parsed.length - 1]?.date ?? ''}`,
            },
            { label: 'Total distance', value: `${formatKm(pendingAction.totalKm)} km` },
          ],
          confirmLabel: 'Import & Set Default',
          tone: 'gold' as const,
        };
      case 'drive_restore':
        return {
          title: 'Restore Backup from Google Drive?',
          description:
            'This replaces your working session and promotes this Drive backup as your new preloaded default dataset on this device.',
          details: [
            { label: 'Drive file', value: pendingAction.file.name },
            { label: 'Rows', value: pendingAction.parsed.length.toLocaleString('en-IN') },
            {
              label: 'Date range',
              value: `${pendingAction.parsed[0]?.date ?? ''} → ${pendingAction.parsed[pendingAction.parsed.length - 1]?.date ?? ''}`,
            },
            { label: 'Total distance', value: `${formatKm(pendingAction.totalKm)} km` },
          ],
          confirmLabel: 'Restore & Set Default',
          tone: 'gold' as const,
        };
      case 'drive_update':
        return {
          title: 'Overwrite Google Drive Backup?',
          description: `Update "${pendingAction.file.name}" on Google Drive with your current ${entries.length.toLocaleString('en-IN')} rows?`,
          confirmLabel: 'Overwrite File',
          tone: 'gold' as const,
        };
      case 'drive_delete':
        return {
          title: 'Delete Google Drive Backup?',
          description: `Permanently delete "${pendingAction.file.name}" from your Google Drive? This cannot be undone.`,
          confirmLabel: 'Delete File',
          tone: 'danger' as const,
        };
    }
  })();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-100">
          Data &amp; Backup
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400 mt-1">
          Offline-first IndexedDB storage. Importing a CSV or restoring from Google Drive saves it as your new preloaded default dataset.
        </p>
      </div>

      {/* Active Default Baseline & Local CSV */}
      <section className="rounded-2xl bg-[#111113] border border-zinc-800/80 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-zinc-800/70">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Preloaded Default Dataset</h2>
            <p className="text-xs text-zinc-500 mt-1">
              {baselineMeta
                ? `${baselineMeta.label} · ${baselineMeta.fileName}`
                : 'No baseline saved yet'}
            </p>
            {baselineMeta && (
              <p className="mt-2 text-xs font-mono tabular-nums text-zinc-400">
                <span>{baselineMeta.rowCount.toLocaleString('en-IN')} rows</span>
                <span className="mx-2 text-zinc-700">·</span>
                <span>
                  {formatShortDate(baselineMeta.dateFrom)} → {formatShortDate(baselineMeta.dateTo)}
                </span>
                <span className="mx-2 text-zinc-700">·</span>
                <span>{formatKm(baselineMeta.totalKm)} km</span>
              </p>
            )}
          </div>
          <span
            className={`text-xs font-medium shrink-0 ${
              hasUnsavedChanges ? 'text-[#facc15]' : 'text-zinc-400'
            }`}
          >
            {hasUnsavedChanges ? 'Working session has edits' : 'Matches default backup'}
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleLocalFileChange}
          className="hidden"
        />

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#facc15] text-[#0a0a0a] text-sm font-semibold hover:bg-[#fde047] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" strokeWidth={2.25} />
            <span>Import CSV as Default</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-zinc-700/80 text-sm font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-zinc-400" />
            <span>Export Working CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setPendingAction({ kind: 'reset_baseline' })}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-zinc-700/80 text-sm font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 text-zinc-400" />
            <span>Reset / Clear Working Session</span>
          </button>
        </div>

        {baselineMeta && baselineMeta.source !== 'starter' && (
          <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between gap-4">
            <p className="text-xs text-zinc-500">
              Resetting reloads <strong className="text-zinc-300 font-medium">{baselineMeta.fileName}</strong>. Need the original bundled file instead?
            </p>
            <button
              type="button"
              onClick={() => setPendingAction({ kind: 'restore_starter' })}
              className="text-xs font-medium text-zinc-400 hover:text-zinc-100 underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
            >
              Restore starter CSV
            </button>
          </div>
        )}
      </section>

      {/* Google Drive OAuth Backup Panel */}
      <section className="rounded-2xl bg-[#111113] border border-zinc-800/80 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/70">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Google Drive Backup</h2>
            <p className="text-xs text-zinc-500 mt-1">
              Directly save, update, and restore CSV backups using only RouteLedger-managed Drive files.
            </p>
          </div>

          {driveToken && driveUser ? (
            <div className="flex items-center gap-3">
              <div className="text-right min-w-0">
                <p className="text-xs font-medium text-zinc-200 truncate max-w-[200px]">
                  {driveUser.displayName || driveUser.email}
                </p>
                {driveUser.displayName && driveUser.email && (
                  <p className="text-[11px] text-zinc-500 truncate max-w-[200px]">
                    {driveUser.email}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleDisconnectDrive}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-zinc-700/80 text-xs font-medium text-zinc-300 hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : null}
        </div>

        {driveError && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-300">
            {driveError}
          </div>
        )}

        {!driveToken ? (
          <div className="py-4 flex flex-col items-start gap-4">
            <p className="text-sm text-zinc-400 max-w-xl leading-relaxed">
              Sign in with Google to save timestamped CSV snapshots of your odometer ledger and restore any previous backup directly onto this device.
            </p>
            <button
              type="button"
              onClick={handleConnectDrive}
              disabled={isConnecting}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isConnecting ? 'Connecting...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCreateDriveBackup}
                disabled={isUploading}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#facc15] text-[#0a0a0a] text-sm font-semibold hover:bg-[#fde047] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <CloudUpload className="w-4 h-4" strokeWidth={2.25} />
                <span>{isUploading ? 'Uploading...' : 'Save New Backup to Drive'}</span>
              </button>

              <button
                type="button"
                onClick={() => fetchBackups(driveToken)}
                disabled={isLoadingFiles}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-zinc-700/80 text-sm font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 text-zinc-400 ${isLoadingFiles ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {isLoadingFiles && driveFiles.length === 0 ? (
              <div className="space-y-2 py-2">
                {[0, 1].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-zinc-900/70 animate-pulse" />
                ))}
              </div>
            ) : driveFiles.length === 0 ? (
              <div className="rounded-xl bg-[#0e0e10] border border-zinc-800/70 px-4 py-6 text-sm text-zinc-500">
                No RouteLedger CSV backups found in Google Drive yet. Save your first backup above.
              </div>
            ) : (
              <ul className="rounded-xl bg-[#0e0e10] border border-zinc-800/70 divide-y divide-zinc-800/70">
                {driveFiles.map((file) => (
                  <li
                    key={file.id}
                    className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-100 truncate font-mono">
                        {file.name}
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5 font-mono tabular-nums">
                        Modified {new Date(file.modifiedTime).toLocaleString()}
                        {file.size ? ` · ${(Number(file.size) / 1024).toFixed(1)} KB` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePrepareDriveRestore(file)}
                        className="min-h-[38px] px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer whitespace-nowrap"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAction({ kind: 'drive_update', file })}
                        className="min-h-[38px] px-3 rounded-lg border border-zinc-700/80 hover:bg-zinc-800 text-xs font-medium text-zinc-300 cursor-pointer whitespace-nowrap"
                      >
                        Overwrite
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAction({ kind: 'drive_delete', file })}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-zinc-800 hover:border-red-500/40 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 cursor-pointer"
                        aria-label={`Delete ${file.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Preferences */}
      <section className="rounded-2xl bg-[#111113] border border-zinc-800/80 p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-zinc-100">Allowance Preferences</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pref-currency" className="block text-xs text-zinc-400 mb-1.5">
              Currency Symbol
            </label>
            <select
              id="pref-currency"
              value={settings.currencySymbol}
              onChange={(e) => onUpdateSettings({ ...settings, currencySymbol: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0e0e10] border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-[#facc15]"
            >
              <option value="₹">INR (₹)</option>
              <option value="$">USD ($)</option>
              <option value="€">EUR (€)</option>
              <option value="£">GBP (£)</option>
              <option value="AED ">AED</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-rate" className="block text-xs text-zinc-400 mb-1.5">
              Active Rate per KM ({settings.currencySymbol})
            </label>
            <div className="flex gap-2">
              <input
                id="pref-rate"
                type="number"
                step="0.01"
                min="0.01"
                value={rateDraft}
                onChange={(e) => setRateDraft(e.target.value)}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0e0e10] border border-zinc-800 font-mono tabular-nums text-sm text-zinc-100 focus:outline-none focus:border-[#facc15]"
              />
              <button
                type="button"
                onClick={applyRateSetting}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 cursor-pointer whitespace-nowrap"
              >
                Apply
              </button>
            </div>
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 pt-2 cursor-pointer">
          <span className="text-sm text-zinc-300">
            Auto-fill Starting KM from previous day&apos;s closing reading
          </span>
          <input
            type="checkbox"
            checked={settings.autoFillStartingKm}
            onChange={(e) =>
              onUpdateSettings({ ...settings, autoFillStartingKm: e.target.checked })
            }
            className="w-5 h-5 accent-[#facc15] cursor-pointer"
          />
        </label>
      </section>

      {confirmProps && (
        <ConfirmDialog
          open={true}
          title={confirmProps.title}
          description={confirmProps.description}
          details={'details' in confirmProps ? confirmProps.details : undefined}
          confirmLabel={confirmProps.confirmLabel}
          tone={confirmProps.tone}
          busy={isConfirmBusy}
          onConfirm={executePendingAction}
          onCancel={() => {
            if (!isConfirmBusy) setPendingAction(null);
          }}
        />
      )}
    </div>
  );
}
