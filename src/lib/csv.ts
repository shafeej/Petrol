import type {
  AnomalyInfo,
  LedgerEntry,
  MonthlyPoint,
  WeeklyCycle,
  YearlySummary,
} from '../types';

export const CSV_HEADERS = [
  'Date',
  'Day',
  'Starting_KM',
  'Closing_KM',
  'Daily_KM',
  'Status',
  'Note',
  'Weekly_KM',
  'ORG_Amount',
  'Claimed_REC',
  'Allowance_Date',
] as const;

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function getDayName(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return DAY_NAMES[dt.getUTCDay()] ?? '';
}

export function addDays(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return dt.toISOString().slice(0, 10);
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate || isoDate === '0') return '—';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  return `${String(parts[2]).padStart(2, '0')} ${MONTH_SHORT[parts[1] - 1]} ${parts[0]}`;
}

export function formatCompactDate(isoDate: string): string {
  if (!isoDate || isoDate === '0') return '—';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  return `${parts[2]} ${MONTH_SHORT[parts[1] - 1]}`;
}

export function formatKm(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return Math.round(val).toLocaleString('en-IN');
}

export function formatMoney(
  val: number | null | undefined,
  symbol = '₹',
  decimals = 0
): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return val < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/,/g, '');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function parseCsvToEntries(csvText: string): LedgerEntry[] {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    throw new Error('The CSV file is empty.');
  }

  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('The CSV file must contain a header row and at least one entry.');
  }

  const rawHeader = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idx = (names: string[]) => {
    for (const n of names) {
      const i = rawHeader.indexOf(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const iDate = idx(['date']);
  if (iDate === -1) {
    throw new Error('Missing required "Date" column in CSV header.');
  }

  const iDay = idx(['day']);
  const iStart = idx(['starting_km', 'starting km', 'start_km', 'start']);
  const iClose = idx(['closing_km', 'closing km', 'close_km', 'end_km', 'end']);
  const iDaily = idx(['daily_km', 'daily km', 'distance', 'km']);
  const iStatus = idx(['status']);
  const iNote = idx(['note', 'notes', 'remarks']);
  const iWeekly = idx(['weekly_km', 'weekly km']);
  const iOrg = idx(['org_amount', 'org amount', 'org', 'allowance']);
  const iClaimed = idx(['claimed_rec', 'claimed rec', 'claimed', 'received']);
  const iAllowDate = idx(['allowance_date', 'allowance date', 'payout_date']);

  const entries: LedgerEntry[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r]);
    const rawDate = (cols[iDate] ?? '').trim();
    if (!rawDate) continue;

    // Normalize simple YYYY-M-D or YYYY-MM-DD
    const dateMatch = rawDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const date = dateMatch
      ? `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}`
      : rawDate;

    const startingKm = iStart !== -1 ? parseOptionalNumber(cols[iStart]) : null;
    const closingKm = iClose !== -1 ? parseOptionalNumber(cols[iClose]) : null;
    let dailyKm = iDaily !== -1 ? parseOptionalNumber(cols[iDaily]) ?? 0 : 0;
    if (iDaily === -1 && startingKm !== null && closingKm !== null && closingKm >= startingKm) {
      dailyKm = closingKm - startingKm;
    }

    const day = (iDay !== -1 ? (cols[iDay] ?? '').trim() : '') || getDayName(date);
    const status = (iStatus !== -1 ? (cols[iStatus] ?? '').trim() : '') || (dailyKm > 0 ? 'Working' : 'Empty');
    const note = iNote !== -1 ? (cols[iNote] ?? '').trim() : '';
    const weeklyKm = iWeekly !== -1 ? parseOptionalNumber(cols[iWeekly]) : null;
    const orgAmount = iOrg !== -1 ? parseOptionalNumber(cols[iOrg]) : null;
    const claimedRec = iClaimed !== -1 ? parseOptionalNumber(cols[iClaimed]) : null;
    const allowanceDate = iAllowDate !== -1 ? (cols[iAllowDate] ?? '').trim() : '';

    entries.push({
      date,
      day,
      startingKm,
      closingKm,
      dailyKm,
      status,
      note,
      weeklyKm,
      orgAmount,
      claimedRec,
      allowanceDate,
    });
  }

  if (entries.length === 0) {
    throw new Error('No valid dated rows were found in the CSV.');
  }

  // Deduplicate by date (last row wins) and sort chronologically
  const byDate = new Map<string, LedgerEntry>();
  for (const e of entries) {
    byDate.set(e.date, e);
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function serializeEntriesToCsv(entries: LedgerEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const lines = [CSV_HEADERS.join(',')];

  for (const e of sorted) {
    lines.push(
      [
        escapeCsvCell(e.date),
        escapeCsvCell(e.day || getDayName(e.date)),
        escapeCsvCell(e.startingKm),
        escapeCsvCell(e.closingKm),
        escapeCsvCell(e.dailyKm),
        escapeCsvCell(e.status),
        escapeCsvCell(e.note),
        escapeCsvCell(e.weeklyKm),
        escapeCsvCell(e.orgAmount),
        escapeCsvCell(e.claimedRec),
        escapeCsvCell(e.allowanceDate),
      ].join(',')
    );
  }

  return lines.join('\n') + '\n';
}

export function isSameDayOfWeek(isoDate: string, targetDayName: string): boolean {
  return getDayName(isoDate).toLowerCase() === targetDayName.toLowerCase();
}

/**
 * Find the Friday closing date for a Saturday -> Friday weekly cycle.
 */
export function getCycleFriday(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dow = dt.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
  const daysToFriday = (5 - dow + 7) % 7;
  return addDays(isoDate, daysToFriday);
}

/**
 * Recalculates the Weekly_KM for the Saturday->Friday cycle containing `targetDate`
 * on the Friday row (creating it only if it already exists in `entries`).
 * Existing ORG_Amount / Claimed_REC values are preserved untouched.
 */
export function recalculateWeekEnding(
  entries: LedgerEntry[],
  targetDate: string
): LedgerEntry[] {
  const friday = getCycleFriday(targetDate);
  const start = addDays(friday, -6);

  let sum = 0;
  let fridayIdx = -1;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.date >= start && e.date <= friday) {
      sum += e.dailyKm || 0;
    }
    if (e.date === friday) {
      fridayIdx = i;
    }
  }

  if (fridayIdx === -1) return entries;

  const updated = [...entries];
  updated[fridayIdx] = {
    ...updated[fridayIdx],
    weeklyKm: sum,
  };
  return updated;
}

export function detectAnomalies(entries: LedgerEntry[]): Map<string, AnomalyInfo> {
  const map = new Map<string, AnomalyInfo>();
  let prevClose: number | null = null;
  let prevDate = '';

  for (const e of entries) {
    if (e.startingKm !== null && e.closingKm !== null) {
      if (e.closingKm - e.startingKm !== e.dailyKm) {
        map.set(e.date, {
          date: e.date,
          kind: 'math_mismatch',
          detail: `Diff ${e.closingKm - e.startingKm} km vs logged ${e.dailyKm} km`,
        });
      } else if (prevClose !== null) {
        const gap = e.startingKm - prevClose;
        if (gap < -10) {
          map.set(e.date, {
            date: e.date,
            kind: 'odometer_drop',
            detail: `Odometer dropped ${formatKm(Math.abs(gap))} km from ${prevDate} (${formatKm(prevClose)})`,
          });
        } else if (gap > 2000) {
          map.set(e.date, {
            date: e.date,
            kind: 'odometer_jump',
            detail: `Odometer jumped +${formatKm(gap)} km from ${prevDate} (${formatKm(prevClose)})`,
          });
        }
      }
      prevClose = e.closingKm;
      prevDate = e.date;
    }
  }

  return map;
}

export function getLatestValidOdometer(entries: LedgerEntry[]): number | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const c = entries[i].closingKm;
    if (c !== null && c > 0) return c;
  }
  return null;
}

export function getCurrentImpliedRate(entries: LedgerEntry[], fallback: number): number {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.weeklyKm && e.weeklyKm > 0 && e.orgAmount && e.orgAmount > 0) {
      return Number((e.orgAmount / e.weeklyKm).toFixed(2));
    }
  }
  return fallback;
}

export function getRateHistory(
  entries: LedgerEntry[]
): Array<{ rate: number; from: string; to: string; weeks: number }> {
  const buckets: Array<{ rate: number; from: string; to: string; weeks: number }> = [];
  for (const e of entries) {
    if (e.weeklyKm && e.weeklyKm > 0 && e.orgAmount && e.orgAmount > 0) {
      const rate = Number((e.orgAmount / e.weeklyKm).toFixed(2));
      const last = buckets[buckets.length - 1];
      if (last && Math.abs(last.rate - rate) <= 0.01) {
        last.to = e.date;
        last.weeks += 1;
      } else {
        buckets.push({ rate, from: e.date, to: e.date, weeks: 1 });
      }
    }
  }
  return buckets;
}

export function buildWeeklyCycles(entries: LedgerEntry[], ratePerKm: number): WeeklyCycle[] {
  const grouped = new Map<string, LedgerEntry[]>();

  for (const e of entries) {
    const friday = getCycleFriday(e.date);
    const list = grouped.get(friday);
    if (list) list.push(e);
    else grouped.set(friday, [e]);
  }

  const cycles: WeeklyCycle[] = [];

  for (const [fridayDate, days] of grouped.entries()) {
    const fridayRow = days.find((d) => d.date === fridayDate);
    const sumDaily = days.reduce((acc, d) => acc + (d.dailyKm || 0), 0);
    const workingDays = days.filter((d) => d.status.toLowerCase() === 'working' && d.dailyKm > 0).length;
    const weeklyKm =
      fridayRow && fridayRow.weeklyKm !== null && fridayRow.weeklyKm > 0
        ? fridayRow.weeklyKm
        : sumDaily;

    const orgAmount = fridayRow ? fridayRow.orgAmount : null;
    const claimedRec = fridayRow ? fridayRow.claimedRec : null;
    const allowanceDate = fridayRow ? fridayRow.allowanceDate : '';
    const estimatedOrg = Number((weeklyKm * ratePerKm).toFixed(2));

    let status: WeeklyCycle['status'] = 'pending';
    if (weeklyKm === 0 && (orgAmount === null || orgAmount === 0) && (claimedRec === null || claimedRec === 0)) {
      status = 'empty';
    } else if (claimedRec !== null || (orgAmount !== null && allowanceDate && allowanceDate !== '0')) {
      status = 'settled';
    }

    const variance =
      orgAmount !== null && claimedRec !== null
        ? Number((claimedRec - orgAmount).toFixed(2))
        : null;

    cycles.push({
      fridayDate,
      startDate: addDays(fridayDate, -6),
      dayCount: days.length,
      workingDays,
      weeklyKm,
      orgAmount,
      estimatedOrg,
      claimedRec,
      variance,
      allowanceDate: allowanceDate === '0' ? '' : allowanceDate,
      status,
    });
  }

  return cycles.sort((a, b) => b.fridayDate.localeCompare(a.fridayDate));
}

export function buildYearlySummaries(entries: LedgerEntry[], ratePerKm: number): YearlySummary[] {
  const map = new Map<string, YearlySummary>();

  for (const e of entries) {
    const year = e.date.slice(0, 4);
    if (!/^\d{4}$/.test(year)) continue;
    let row = map.get(year);
    if (!row) {
      row = {
        year,
        daysLogged: 0,
        workingDays: 0,
        totalKm: 0,
        totalOrg: 0,
        totalClaimed: 0,
        pendingKm: 0,
        pendingEstimate: 0,
        variance: 0,
      };
      map.set(year, row);
    }
    row.daysLogged += 1;
    if (e.status.toLowerCase() === 'working' && e.dailyKm > 0) {
      row.workingDays += 1;
    }
    row.totalKm += e.dailyKm || 0;
    if (e.orgAmount !== null) row.totalOrg += e.orgAmount;
    if (e.claimedRec !== null) row.totalClaimed += e.claimedRec;
  }

  const cycles = buildWeeklyCycles(entries, ratePerKm);
  for (const c of cycles) {
    const year = c.fridayDate.slice(0, 4);
    const row = map.get(year);
    if (!row) continue;
    if (c.status === 'pending') {
      row.pendingKm += c.weeklyKm;
      row.pendingEstimate += c.estimatedOrg;
    }
  }

  for (const row of map.values()) {
    row.variance = Number((row.totalClaimed - row.totalOrg).toFixed(2));
  }

  return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
}

export function buildMonthlySeries(entries: LedgerEntry[], yearFilter: string): MonthlyPoint[] {
  const map = new Map<string, MonthlyPoint>();

  for (const e of entries) {
    const year = e.date.slice(0, 4);
    const mIdx = Number(e.date.slice(5, 7)) - 1;
    if (!/^\d{4}$/.test(year) || mIdx < 0 || mIdx > 11) continue;
    if (yearFilter !== 'ALL' && year !== yearFilter) continue;

    const key = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
    let point = map.get(key);
    if (!point) {
      point = {
        key,
        year,
        month: MONTH_SHORT[mIdx],
        totalKm: 0,
        workingDays: 0,
        orgAmount: 0,
        claimedAmount: 0,
      };
      map.set(key, point);
    }
    point.totalKm += e.dailyKm || 0;
    if (e.status.toLowerCase() === 'working' && e.dailyKm > 0) {
      point.workingDays += 1;
    }
    if (e.orgAmount !== null) point.orgAmount += e.orgAmount;
    if (e.claimedRec !== null) point.claimedAmount += e.claimedRec;
  }

  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function summarizeEntries(entries: LedgerEntry[], ratePerKm: number) {
  let totalKm = 0;
  let workingDays = 0;
  let leaveDays = 0;
  let totalOrg = 0;
  let totalClaimed = 0;

  for (const e of entries) {
    totalKm += e.dailyKm || 0;
    const s = e.status.toLowerCase();
    if (s === 'working' && e.dailyKm > 0) workingDays += 1;
    else if (s !== 'empty') leaveDays += 1;
    if (e.orgAmount !== null) totalOrg += e.orgAmount;
    if (e.claimedRec !== null) totalClaimed += e.claimedRec;
  }

  const cycles = buildWeeklyCycles(entries, ratePerKm);
  const pendingCycles = cycles.filter((c) => c.status === 'pending');
  const pendingKm = pendingCycles.reduce((acc, c) => acc + c.weeklyKm, 0);
  const pendingEstimate = pendingCycles.reduce((acc, c) => acc + c.estimatedOrg, 0);
  const avgDailyKm = workingDays > 0 ? totalKm / workingDays : 0;

  return {
    totalRows: entries.length,
    workingDays,
    leaveDays,
    totalKm,
    avgDailyKm,
    totalOrg,
    totalClaimed,
    variance: Number((totalClaimed - totalOrg).toFixed(2)),
    pendingWeeks: pendingCycles.length,
    pendingKm,
    pendingEstimate,
    latestOdometer: getLatestValidOdometer(entries),
    dateFrom: entries[0]?.date ?? '',
    dateTo: entries[entries.length - 1]?.date ?? '',
  };
}
