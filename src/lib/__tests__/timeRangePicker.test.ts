import { describe, expect, it } from 'vitest';
import { buildMonthCalendarCells, offsetMonthsDate } from '../../components/TimeRangePicker';

describe('TimeRangePicker monthly calendar helpers', () => {
  it('offsets dates by one month while clamping month-end days cleanly', () => {
    expect(offsetMonthsDate('2026-12-14', 1)).toBe('2027-01-14');
    expect(offsetMonthsDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(offsetMonthsDate('2024-01-31', 1)).toBe('2024-02-29');
    expect(offsetMonthsDate('2026-03-31', -1)).toBe('2026-02-28');
  });

  it('builds Monday-first full monthly calendar grids containing all days of the month', () => {
    const dec2026 = buildMonthCalendarCells(2026, 11); // December 2026
    expect(dec2026.length === 35 || dec2026.length === 42).toBe(true);
    const inMonth = dec2026.filter((c) => c.inCurrentMonth);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[0].dateStr).toBe('2026-12-01');
    expect(inMonth[inMonth.length - 1].dateStr).toBe('2026-12-31');
    // Dec 1, 2026 is Tuesday -> index 1 in Monday-first grid
    expect(dec2026[1].dateStr).toBe('2026-12-01');
  });
});
