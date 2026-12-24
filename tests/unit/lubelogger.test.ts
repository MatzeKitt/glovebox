import { expect, test } from 'vitest';
import { contentIds, convert, convertVehicle, dateOrder, detectGroup, parseDate } from '../../src/lib/domain/lubelogger.ts';

test('API records', () => {
	const v = convertVehicle(
		{ id: 3, year: 2019, make: 'VW', model: 'Passat', licensePlate: 'GL OV 180' },
		{
			fuel: [{ id: 7, date: '2026-12-19', odometer: 83592, fuelConsumed: 40.39, cost: 71.05, isFillToFull: 'True', missedFuelUp: false, tags: '', notes: 'x' }],
			repair: [{ id: 7, date: '2026-11-18', odometer: 0, description: 'Battery', cost: 189.9, tags: 'winter' }],
			reminder: [{ id: 1, description: 'Oil', metric: 'Odometer', dueDate: '2027-01-01' }, { id: 2, description: 'TÜV', metric: 'Both', dueDate: '2028-03-20' }]
		},
		{ repair: 'repair' }
	);
	expect(v).toMatchObject({ id: 'll-vehicle-3', name: 'VW Passat', plate: 'GL OV 180', skipped: 0, byMileage: 1 });
	expect(v.records.map((r) => r.id)).toEqual(['ll-fuel-7', 'll-repair-7', 'll-reminder-2']);
	expect(v.records[0].data).toMatchObject({ type: 'fuel', fuel: 40390, cost: 7105, odometer: 83592, fullTank: true, missedFueling: false });
	expect(v.records[1].data).toMatchObject({ type: 'service', title: 'Battery', odometer: null, tags: ['Repair', 'Winter'], fullTank: false });
	expect(v.records[2].data).toMatchObject({ next: '2028-03-20', interval: null });
});

test('a group tag only fills a gap, except for repairs', () => {
	const tags = (group: 'tax' | 'repair', own: string) => convert(group, { date: '2026-01-01', cost: 1, tags: own }, 'mdy', { tax: 'tax', repair: 'repair' }) as { tags: string[] };
	expect(tags('tax', 'insurance').tags).toEqual(['Insurance']);
	expect(tags('tax', '').tags).toEqual(['Tax']);
	expect(tags('repair', 'accident').tags).toEqual(['Repair', 'Accident']);
	expect(tags('repair', 'repair Repair').tags).toEqual(['Repair']);
});

test('German CSV values', () => {
	expect(convert('service', { Date: '19.12.2026', Description: 'Reifen', Cost: '1.048,50 €', Odometer: '83.592', Tags: 'a b' }, 'mdy', {})).toBeNull();
	expect(convert('service', { Date: '19.12.2026', Description: 'Reifen', Cost: '1.048,50 €', Odometer: '83.592', Tags: 'a b' }, 'dmy', {})).toMatchObject({ date: '2026-12-19', cost: 104850, odometer: 83592, tags: ['A', 'B'] });
	expect(convert('fuel', { Date: '1.2.2026', FuelConsumed: '40,39', Cost: '71,05 €', IsFillToFull: 'False' }, 'dmy', {})).toMatchObject({ date: '2026-02-01', fuel: 40390, fullTank: false });
});

test('date order', () => {
	expect(dateOrder(['1/2/2026', '3/25/2026'], 'dmy')).toBe('mdy');
	expect(dateOrder(['1/2/2026', '25/3/2026'], 'mdy')).toBe('dmy');
	expect(dateOrder(['1.2.2026'], 'mdy')).toBe('dmy');
	expect(parseDate('31/02/2026', 'dmy')).toBeNull();
	expect(parseDate('2026-02-03T00:00:00', 'dmy')).toBe('2026-02-03');
});

test('files', () => {
	expect(detectGroup(['date', 'odometer', 'fuelconsumed', 'cost'])).toBe('fuel');
	expect(detectGroup(['Date', 'Description', 'Cost', 'Notes'])).toBe('tax');
	expect(detectGroup(['Date', 'Description', 'Cost', 'Odometer'])).toBeNull();
	expect(detectGroup(['Date', 'InitialOdometer', 'Odometer'])).toBe('odometer');
	const rows = [{ a: 1 }, { a: 1 }, { a: 2 }];
	const ids = contentIds('p', rows);
	expect(new Set(ids).size).toBe(3);
	expect(contentIds('p', rows)).toEqual(ids);
});
