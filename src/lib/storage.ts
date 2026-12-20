import {
  DEFAULT_SETTINGS,
  STARTER_CSV_NAME,
  STARTER_CSV_PATH,
  type AppSettings,
  type BaselineMeta,
  type BaselineSource,
  type LedgerEntry,
} from '../types';
import { parseCsvToEntries, serializeEntriesToCsv } from './csv';

const DB_NAME = 'routeledger_db';
const DB_VERSION = 1;
const STORE_DATASETS = 'datasets';
const STORE_META = 'meta';

const KEY_BASELINE = 'baseline_entries';
const KEY_WORKING = 'working_entries';
const KEY_BASELINE_META = 'baseline_meta';

const SETTINGS_KEY = 'routeledger_settings_v1';
const DIRTY_KEY = 'routeledger_dirty_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DATASETS)) {
        db.createObjectStore(STORE_DATASETS);
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet<T>(storeName: string, key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      currencySymbol: parsed.currencySymbol || DEFAULT_SETTINGS.currencySymbol,
      ratePerKm:
        typeof parsed.ratePerKm === 'number' && Number.isFinite(parsed.ratePerKm) && parsed.ratePerKm > 0
          ? parsed.ratePerKm
          : DEFAULT_SETTINGS.ratePerKm,
      autoFillStartingKm:
        typeof parsed.autoFillStartingKm === 'boolean'
          ? parsed.autoFillStartingKm
          : DEFAULT_SETTINGS.autoFillStartingKm,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors for preferences
  }
}

function getDirtyFlag(): boolean {
  try {
    return localStorage.getItem(DIRTY_KEY) === 'true';
  } catch {
    return false;
  }
}

function setDirtyFlag(dirty: boolean): void {
  try {
    localStorage.setItem(DIRTY_KEY, dirty ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function buildBaselineMeta(
  entries: LedgerEntry[],
  source: BaselineSource,
  fileName: string,
  driveFileId?: string
): BaselineMeta {
  const totalKm = entries.reduce((acc, e) => acc + (e.dailyKm || 0), 0);
  const labelMap: Record<BaselineSource, string> = {
    starter: 'Starter CSV dataset',
    csv_import: 'Imported CSV backup',
    drive_restore: 'Google Drive backup',
  };
  return {
    source,
    label: labelMap[source],
    fileName,
    savedAt: new Date().toISOString(),
    rowCount: entries.length,
    dateFrom: entries[0]?.date ?? '',
    dateTo: entries[entries.length - 1]?.date ?? '',
    totalKm,
    driveFileId,
  };
}

export async function fetchStarterDataset(): Promise<{
  entries: LedgerEntry[];
  meta: BaselineMeta;
}> {
  const res = await fetch(STARTER_CSV_PATH, { cache: 'force-cache' });
  if (!res.ok) {
    throw new Error('Could not load starter CSV dataset.');
  }
  const csvText = await res.text();
  const entries = parseCsvToEntries(csvText);
  const meta = buildBaselineMeta(entries, 'starter', STARTER_CSV_NAME);
  return { entries, meta };
}

export async function initializeLedgerStorage(): Promise<{
  entries: LedgerEntry[];
  baselineMeta: BaselineMeta;
  hasUnsavedChanges: boolean;
}> {
  try {
    const [working, baseline, meta] = await Promise.all([
      idbGet<LedgerEntry[]>(STORE_DATASETS, KEY_WORKING),
      idbGet<LedgerEntry[]>(STORE_DATASETS, KEY_BASELINE),
      idbGet<BaselineMeta>(STORE_META, KEY_BASELINE_META),
    ]);

    if (baseline && baseline.length > 0 && meta) {
      return {
        entries: working && working.length > 0 ? working : baseline,
        baselineMeta: meta,
        hasUnsavedChanges: getDirtyFlag(),
      };
    }
  } catch {
    // Fallback to starter CSV if IndexedDB fails
  }

  // First launch: load bundled starter CSV and persist it as initial baseline + working
  const starter = await fetchStarterDataset();
  try {
    await Promise.all([
      idbSet(STORE_DATASETS, KEY_BASELINE, starter.entries),
      idbSet(STORE_DATASETS, KEY_WORKING, starter.entries),
      idbSet(STORE_META, KEY_BASELINE_META, starter.meta),
    ]);
    setDirtyFlag(false);
  } catch {
    // App still operates in memory if browser blocks storage
  }

  return {
    entries: starter.entries,
    baselineMeta: starter.meta,
    hasUnsavedChanges: false,
  };
}

export async function saveWorkingEntries(entries: LedgerEntry[], markDirty = true): Promise<void> {
  try {
    await idbSet(STORE_DATASETS, KEY_WORKING, entries);
    setDirtyFlag(markDirty);
  } catch {
    // Fallback to localStorage only if small enough; otherwise ignore
  }
}

/**
 * Persists a newly imported CSV or Google Drive restored dataset as BOTH
 * the new default preloaded baseline AND the active working session.
 */
export async function promoteNewBaseline(
  entries: LedgerEntry[],
  source: BaselineSource,
  fileName: string,
  driveFileId?: string
): Promise<BaselineMeta> {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const meta = buildBaselineMeta(sorted, source, fileName, driveFileId);
  await Promise.all([
    idbSet(STORE_DATASETS, KEY_BASELINE, sorted),
    idbSet(STORE_DATASETS, KEY_WORKING, sorted),
    idbSet(STORE_META, KEY_BASELINE_META, meta),
  ]);
  setDirtyFlag(false);
  return meta;
}

/**
 * Reloads the active working session from the last imported/Drive-restored baseline
 * (NOT the original hardcoded starter CSV).
 */
export async function resetWorkingToBaseline(): Promise<{
  entries: LedgerEntry[];
  baselineMeta: BaselineMeta;
}> {
  const [baseline, meta] = await Promise.all([
    idbGet<LedgerEntry[]>(STORE_DATASETS, KEY_BASELINE),
    idbGet<BaselineMeta>(STORE_META, KEY_BASELINE_META),
  ]);

  if (baseline && baseline.length > 0 && meta) {
    await idbSet(STORE_DATASETS, KEY_WORKING, baseline);
    setDirtyFlag(false);
    return { entries: baseline, baselineMeta: meta };
  }

  // Only if no baseline exists at all, fall back to starter CSV
  const starter = await fetchStarterDataset();
  await Promise.all([
    idbSet(STORE_DATASETS, KEY_BASELINE, starter.entries),
    idbSet(STORE_DATASETS, KEY_WORKING, starter.entries),
    idbSet(STORE_META, KEY_BASELINE_META, starter.meta),
  ]);
  setDirtyFlag(false);
  return { entries: starter.entries, baselineMeta: starter.meta };
}

export async function restoreOriginalStarter(): Promise<{
  entries: LedgerEntry[];
  baselineMeta: BaselineMeta;
}> {
  const starter = await fetchStarterDataset();
  await Promise.all([
    idbSet(STORE_DATASETS, KEY_BASELINE, starter.entries),
    idbSet(STORE_DATASETS, KEY_WORKING, starter.entries),
    idbSet(STORE_META, KEY_BASELINE_META, starter.meta),
  ]);
  setDirtyFlag(false);
  return { entries: starter.entries, baselineMeta: starter.meta };
}

export function triggerCsvDownload(entries: LedgerEntry[], fileName?: string): void {
  const csv = serializeEntriesToCsv(entries);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = fileName || `RouteLedger_${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
