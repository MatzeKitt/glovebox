import { describe, expect, test } from 'vitest';
import { addMonths, monthEndAnchor, nextOccurrence, occurrences, wallClock } from '../../src/lib/domain/dates.ts';
import { parseDecimal, parseWhole, toCents, fuelCost } from '../../src/lib/domain/numbers.ts';
import { averageConsumption, axisTicks, computeStats, costsByTag, distances, labelStep, odometerAt, readings, tanks } from '../../src/lib/domain/stats.ts';
import type { Entry } from '../../src/lib/domain/types.ts';

let n = 0;
const entry = (e: Partial<Entry>): Entry => ({
	id: `e${n++}`, vehicleId: 'v', type: 'fuel', date: '2026-01-01', title: '', odometer: null, fuel: null, cost: null,
	fullTank: true, missedFueling: false, tags: [], note: '', recurringId: null, ...e
});

describe('recurring dates', () => {
	test('the 31st uses the last day of shorter months and does not drift', () => {
		expect(occurrences('2027-01-31', 'monthly', '2027-01-31', '2027-05-31')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
	});
	test('the last day of a month stays the last day', () => {
		expect(monthEndAnchor('2027-02-28', 'monthly')).toBe('2027-01-31');
		expect(occurrences(monthEndAnchor('2027-04-30', 'monthly'), 'monthly', '2027-04-30', '2027-06-30')).toEqual(['2027-04-30', '2027-05-31', '2027-06-30']);
		expect(occurrences(monthEndAnchor('2027-06-30', 'quarterly'), 'quarterly', '2027-06-30', '2028-03-31')).toEqual(['2027-06-30', '2027-09-30', '2027-12-31', '2028-03-31']);
		expect(monthEndAnchor('2027-04-15', 'monthly')).toBe('2027-04-15');
	});
	test('leap days', () => {
		expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
		expect(nextOccurrence('2028-02-29', 'yearly', '2031-03-01')).toBe('2032-02-29');
	});
	test('next is always after the given date', () => {
		expect(nextOccurrence('2026-12-31', 'monthly', '2026-12-31')).toBe('2027-01-31');
		expect(nextOccurrence('2026-12-31', 'monthly', '2026-12-30')).toBe('2026-12-31');
		expect(nextOccurrence('2026-01-15', 'halfyearly', '2026-07-15')).toBe('2027-01-15');
		expect(nextOccurrence('2026-01-15', 'quarterly', '2026-07-14')).toBe('2026-07-15');
	});
	test('wall clock follows daylight saving time', () => {
		expect(wallClock(new Date('2026-12-31T17:00:00Z'), 'Europe/Berlin')).toEqual({ date: '2026-12-31', time: '18:00' });
		expect(wallClock(new Date('2026-07-31T22:30:00Z'), 'Europe/Berlin')).toEqual({ date: '2026-08-01', time: '00:30' });
	});
});

describe('numbers', () => {
	test.each([['1.729', 1.729], ['1,729', 1.729], ['1.234,56', 1234.56], ['1,234.56', 1234.56], ['71,05 €', 71.05], ['1.234.567', 1234567], ['', null], ['abc', null], ['-5', -5]])('%s', (a, b) => expect(parseDecimal(a)).toBe(b));
	test.each([['83.694', 83694], ['83,694', 83694], ['83 694', 83694], ['12a', null], ['', null]])('whole %s', (a, b) => expect(parseWhole(a)).toBe(b));
	test('money', () => {
		expect(toCents(1.005)).toBe(101);
		expect(fuelCost(40390, 1.759)).toBe(7105);
	});
});

describe('statistics', () => {
	const list = [
		entry({ date: '2026-01-01', odometer: 1000, fuel: 40000, cost: 7000 }),
		entry({ date: '2026-01-20', odometer: 1300, fuel: 10000, cost: 1700, fullTank: false }),
		entry({ date: '2026-02-01', odometer: 1800, fuel: 38000, cost: 6500 }),
		entry({ date: '2026-02-10', odometer: 2600, fuel: 30000, cost: 5000, missedFueling: true }),
		entry({ date: '2026-02-20', odometer: 3100, fuel: 30000, cost: 5000 }),
		entry({ type: 'service', date: '2026-02-05', cost: 10000, tags: ['a', 'b'] }),
		entry({ type: 'cost', date: '2025-12-31', cost: 500 })
	];
	test('partial fuelings count toward the next full tank, missed ones break the chain', () => {
		expect(tanks(list).map((t) => [t.ml, t.km])).toEqual([[48000, 800], [30000, 500]]);
		expect(averageConsumption(list, '2026-01-01', '2026-12-31').value).toBeCloseTo(6);
	});
	test('a fueling without a reading still counts', () => {
		const loose = [...list, entry({ date: '2026-01-25', fuel: 8000, fullTank: true })];
		expect(tanks(loose).map((t) => [t.ml, t.km])).toEqual([[56000, 800], [30000, 500]]);
	});
	test('tanks with a fueling missing from the log are left out', () => {
		// 7, 3.5, 7.2, 2.4, 6.8, 7.1 L/100 km: twice, someone forgot to write it down
		const fuel = [[1000, 50], [1700, 49], [3100, 49], [3800, 50.4], [5800, 48], [6500, 47.6], [7200, 49.7]];
		const log = fuel.map(([odometer, l], i) => entry({ date: `2026-0${i + 1}-01`, odometer, fuel: l * 1000 }));
		const { value, doubtful } = averageConsumption(log, '2026-01-01', '2026-12-31');
		expect(doubtful).toBe(2);
		expect(value).toBeCloseTo(7.025);
		expect(computeStats(log, '2026-12-23').months.map((p) => p.consumption === null)).toEqual([true, false, true, false, true, false, false, true, true, true, true, true]);
		expect(averageConsumption(log, '2026-06-01', '2026-12-31').doubtful).toBe(0);
	});
	test('each reading is compared with the one before, per vehicle', () => {
		const log = [
			entry({ id: 'd', date: '2026-02-03', odometer: 1569, type: 'odometer' }),
			entry({ id: 'x', date: '2026-02-02', odometer: 90, vehicleId: 'other' }),
			entry({ id: 'c', date: '2026-02-02', type: 'cost' }),
			entry({ id: 'b', date: '2026-02-01', odometer: 1500 }),
			entry({ id: 'a', date: '2026-01-01', odometer: 1600 })
		];
		expect([...distances(log)]).toEqual([['d', 69], ['b', -100]]);
	});
	test('distance is interpolated at month ends and adds up', () => {
		const s = computeStats(list, '2026-03-15');
		expect(odometerAt(readings(list), '2026-01-31')).toBe(1758);
		const year = s.years.find((y) => y.key === '2026')!;
		expect(year.km).toBe(2100);
		expect(s.months.filter((m) => m.key.startsWith('2026')).reduce((a, m) => a + m.km, 0)).toBe(2100);
		expect([year.fuel, year.service, year.cost]).toEqual([25200, 10000, 0]);
		expect(s.years[0]).toMatchObject({ key: '2025', cost: 500 });
		expect(s.months.filter((m) => m.active).map((m) => m.key)).toEqual(['2025-12', '2026-01', '2026-02', '2026-03']);
	});
	test('two tags split the cost', () => expect(costsByTag(list, '2026-01-01', '2026-12-31')).toEqual([['a', 5000], ['b', 5000]]));
	test('works without entries', () => expect(computeStats([], '2026-03-15').months).toHaveLength(12));
	test('crowded labels are thinned out', () => {
		const years = Array.from({ length: 14 }, (_, i) => String(2013 + i));
		expect(labelStep(years, 400)).toBe(2);
		expect(labelStep(years, 200)).toBe(3);
		expect(labelStep(years, 900)).toBe(1);
		expect(labelStep(years, 0)).toBe(1);
	});
	test('axis', () => {
		expect(axisTicks(0, 900, 4)).toEqual([0, 250, 500, 750, 1000]);
		expect(axisTicks(5, 7, 2)).toEqual([5, 6, 7]);
		expect(axisTicks(0, 0, 4).length).toBeGreaterThan(0);
	});
});
