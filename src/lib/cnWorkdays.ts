/**
 * Offline China statutory holidays & makeup workdays (2026–2027)
 * used by the optional "Skip CN statutory holidays on Weekdays" setting.
 */

export const CN_HOLIDAYS: ReadonlySet<string> = new Set([
  // 2026 New Year
  '2026-01-01',
  '2026-01-02',
  '2026-01-03',
  // 2026 Spring Festival
  '2026-02-15',
  '2026-02-16',
  '2026-02-17',
  '2026-02-18',
  '2026-02-19',
  '2026-02-20',
  '2026-02-21',
  '2026-02-22',
  '2026-02-23',
  // 2026 Qingming
  '2026-04-04',
  '2026-04-05',
  '2026-04-06',
  // 2026 Labor Day
  '2026-05-01',
  '2026-05-02',
  '2026-05-03',
  '2026-05-04',
  '2026-05-05',
  // 2026 Dragon Boat Festival
  '2026-06-19',
  '2026-06-20',
  '2026-06-21',
  // 2026 Mid-Autumn Festival
  '2026-09-25',
  '2026-09-26',
  '2026-09-27',
  // 2026 National Day
  '2026-10-01',
  '2026-10-02',
  '2026-10-03',
  '2026-10-04',
  '2026-10-05',
  '2026-10-06',
  '2026-10-07',
  // 2027 New Year
  '2027-01-01',
  '2027-01-02',
  '2027-01-03',
  // 2027 Spring Festival (approx. official window)
  '2027-02-05',
  '2027-02-06',
  '2027-02-07',
  '2027-02-08',
  '2027-02-09',
  '2027-02-10',
  '2027-02-11',
  // 2027 Qingming
  '2027-04-03',
  '2027-04-04',
  '2027-04-05',
  // 2027 Labor Day
  '2027-05-01',
  '2027-05-02',
  '2027-05-03',
  '2027-05-04',
  '2027-05-05',
  // 2027 Dragon Boat Festival
  '2027-06-09',
  '2027-06-10',
  '2027-06-11',
  // 2027 Mid-Autumn Festival
  '2027-09-15',
  // 2027 National Day
  '2027-10-01',
  '2027-10-02',
  '2027-10-03',
  '2027-10-04',
  '2027-10-05',
  '2027-10-06',
  '2027-10-07',
]);

export const CN_MAKEUP_WORKDAYS: ReadonlySet<string> = new Set([
  // 2026 makeup weekend workdays
  '2026-01-04',
  '2026-02-14',
  '2026-02-28',
  '2026-05-09',
  '2026-09-20',
  '2026-10-10',
  // 2027 makeup weekend workdays
  '2027-01-31',
  '2027-02-14',
  '2027-04-24',
  '2027-05-08',
  '2027-09-26',
  '2027-10-09',
]);

function getIsoWeekday(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0).getDay();
}

export function isCnWorkday(ymd: string): boolean {
  if (CN_MAKEUP_WORKDAYS.has(ymd)) return true;
  if (CN_HOLIDAYS.has(ymd)) return false;
  const wd = getIsoWeekday(ymd);
  return wd !== 0 && wd !== 6;
}

export function isWorkday(ymd: string, respectCnHolidays = false): boolean {
  if (respectCnHolidays) return isCnWorkday(ymd);
  const wd = getIsoWeekday(ymd);
  return wd !== 0 && wd !== 6;
}
