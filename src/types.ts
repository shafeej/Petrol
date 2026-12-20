export interface LedgerEntry {
  date: string; // YYYY-MM-DD
  day: string;
  startingKm: number | null;
  closingKm: number | null;
  dailyKm: number;
  status: string;
  note: string;
  weeklyKm: number | null;
  orgAmount: number | null;
  claimedRec: number | null;
  allowanceDate: string;
}

export type BaselineSource = 'starter' | 'csv_import' | 'drive_restore';

export interface BaselineMeta {
  source: BaselineSource;
  label: string;
  fileName: string;
  savedAt: string; // ISO timestamp
  rowCount: number;
  dateFrom: string;
  dateTo: string;
  totalKm: number;
  driveFileId?: string;
}

export interface AppSettings {
  currencySymbol: string;
  ratePerKm: number;
  autoFillStartingKm: boolean;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
  description?: string;
}

export interface AnomalyInfo {
  date: string;
  kind: 'odometer_drop' | 'odometer_jump' | 'math_mismatch';
  detail: string;
}

export interface WeeklyCycle {
  fridayDate: string;
  startDate: string;
  dayCount: number;
  workingDays: number;
  weeklyKm: number;
  orgAmount: number | null;
  estimatedOrg: number;
  claimedRec: number | null;
  variance: number | null;
  allowanceDate: string;
  status: 'settled' | 'pending' | 'empty';
}

export interface YearlySummary {
  year: string;
  daysLogged: number;
  workingDays: number;
  totalKm: number;
  totalOrg: number;
  totalClaimed: number;
  pendingKm: number;
  pendingEstimate: number;
  variance: number;
}

export interface MonthlyPoint {
  key: string; // YYYY-MM
  year: string;
  month: string; // Jan..Dec
  totalKm: number;
  workingDays: number;
  orgAmount: number;
  claimedAmount: number;
}

export type ActiveTab = 'overview' | 'logbook' | 'claims' | 'data';

export const STARTER_CSV_PATH = '/assets/aistudio/petrol_3a879fe7.csv';
export const STARTER_CSV_NAME = 'petrol_allowance_clean.csv';

export const DEFAULT_SETTINGS: AppSettings = {
  currencySymbol: '₹',
  ratePerKm: 2.99,
  autoFillStartingKm: true,
};
