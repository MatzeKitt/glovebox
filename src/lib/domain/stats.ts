import { addDays, daysBetween, daysInMonth } from './dates.ts';
import type { CostType, Entry } from './types.ts';

export interface Period {
	key: string;
	fuel: number;
	service: number;
	cost: number;
	km: number;
	/** Liters per 100 km over all full tanks closed in this period. */
	consumption: number | null;
	/** False before the first and after the last month with data. */
	active: boolean;
}

interface Reading {
	date: string;
	km: number;
}

/** One reading per day, with implausible drops left out. */
export function readings(entries: Entry[]): Reading[] {
	const byDay = new Map<string, number>();
	for (const e of entries) {
		if (e.odometer) byDay.set(e.date, Math.max(byDay.get(e.date) ?? 0, e.odometer));
	}
	const out: Reading[] = [];
	for (const [date, km] of [...byDay].sort(([a], [b]) => (a < b ? -1 : 1))) {
		if (!out.length || km >= out[out.length - 1].km) out.push({ date, km });
	}
	return out;
}

/** How far each entry with a reading is from the reading before it. Expects the newest entry first. */
export function distances(entries: Entry[]): Map<string, number> {
	const out = new Map<string, number>();
	const newer = new Map<string, Entry>();
	for (const e of entries) {
		if (!e.odometer) continue;
		const next = newer.get(e.vehicleId);
		if (next) out.set(next.id, next.odometer! - e.odometer);
		newer.set(e.vehicleId, e);
	}
	return out;
}

/** The odometer at the end of a day, interpolated between the readings around it. */
export function odometerAt(list: Reading[], date: string): number {
	if (!list.length) return 0;
	if (date <= list[0].date) return list[0].km;
	for (let i = 1; i < list.length; i++) {
		if (list[i].date < date) continue;
		const [a, b] = [list[i - 1], list[i]];
		return Math.round(a.km + ((b.km - a.km) * daysBetween(a.date, date)) / daysBetween(a.date, b.date));
	}
	return list[list.length - 1].km;
}

interface Tank {
	id: string;
	date: string;
	ml: number;
	km: number;
}

/** Fuel used between two full tanks. Partial fuelings in between count toward the next full one. */
export function tanks(entries: Entry[]): Tank[] {
	const fuelings = entries.filter((e) => e.type === 'fuel' && e.fuel);
	const list = fuelings.filter((e) => e.odometer).sort((a, b) => a.odometer! - b.odometer! || (a.date < b.date ? -1 : 1));
	// Without a reading, a fueling can't close a tank, but its fuel was still burned
	const loose = fuelings.filter((e) => !e.odometer).sort((a, b) => (a.date < b.date ? -1 : 1));
	const out: Tank[] = [];
	let start: number | null = null;
	let ml = 0;
	for (const e of list) {
		while (loose.length && loose[0].date <= e.date) {
			const l = loose.shift()!;
			if (l.missedFueling) start = null;
			ml += l.fuel!;
		}
		if (e.missedFueling) start = null;
		ml += e.fuel!;
		if (!e.fullTank) continue;
		if (start !== null && e.odometer! > start) {
			out.push({ id: e.id, date: e.date, ml, km: e.odometer! - start });
		}
		start = e.odometer!;
		ml = 0;
	}
	return out;
}

/**
 * Splits off tanks that used far less than the car usually does. A fueling that was never entered makes a tank
 * look economical, never thirsty, so the upper quartile tells what is usual even if many are missing.
 */
export function checkTanks(list: Tank[]): { good: Tank[]; doubtful: Tank[] } {
	if (list.length < 4) return { good: list, doubtful: [] };
	const rate = (t: Tank) => t.ml / t.km;
	const usual = list.map(rate).sort((a, b) => a - b)[Math.round((list.length - 1) * 0.75)];
	const isGood = (t: Tank) => rate(t) >= usual * 0.75;
	return { good: list.filter(isGood), doubtful: list.filter((t) => !isGood(t)) };
}

const per100 = (list: Tank[]) => {
	const km = list.reduce((a, t) => a + t.km, 0);
	return km ? list.reduce((a, t) => a + t.ml, 0) / 1000 / (km / 100) : null;
};

export interface Stats {
	months: Period[];
	years: Period[];
	firstYear: number;
	lastYear: number;
}

export function computeStats(entries: Entry[], today: string): Stats {
	const list = readings(entries);
	const full = checkTanks(tanks(entries)).good;
	const dates = entries.map((e) => e.date).sort();
	const first = (dates[0] ?? today).slice(0, 7);
	const last = today.slice(0, 7) > (dates.at(-1) ?? '').slice(0, 7) ? today.slice(0, 7) : dates.at(-1)!.slice(0, 7);
	const firstYear = Number(first.slice(0, 4));
	const lastYear = Number(last.slice(0, 4));

	const make = (key: string, from: string, to: string, active: boolean): Period => {
		const p: Period = { key, fuel: 0, service: 0, cost: 0, km: 0, consumption: null, active };
		p.km = odometerAt(list, to) - odometerAt(list, addDays(from, -1));
		p.consumption = per100(full.filter((t) => t.date >= from && t.date <= to));
		return p;
	};

	const months: Period[] = [];
	const years: Period[] = [];
	for (let y = firstYear; y <= lastYear; y++) {
		years.push(make(String(y), `${y}-01-01`, `${y}-12-31`, true));
		for (let m = 1; m <= 12; m++) {
			const key = `${y}-${String(m).padStart(2, '0')}`;
			months.push(make(key, `${key}-01`, `${key}-${daysInMonth(y, m)}`, key >= first && key <= last));
		}
	}
	const byKey = new Map([...months, ...years].map((p) => [p.key, p]));
	for (const e of entries) {
		if (e.type === 'odometer' || !e.cost) continue;
		byKey.get(e.date.slice(0, 7))![e.type] += e.cost;
		byKey.get(e.date.slice(0, 4))![e.type] += e.cost;
	}
	return { months, years, firstYear, lastYear };
}

export const total = (p: Period, types: CostType[] = ['fuel', 'service', 'cost']) =>
	types.reduce((a, t) => a + p[t], 0);

/** Average consumption over the given periods' full tanks, and how many tanks were too doubtful to count. */
export function averageConsumption(entries: Entry[], from: string, to: string): { value: number | null; doubtful: number } {
	const within = (t: Tank) => t.date >= from && t.date <= to;
	const { good, doubtful } = checkTanks(tanks(entries));
	return { value: per100(good.filter(within)), doubtful: doubtful.filter(within).length };
}

/** Service and other costs per tag. An entry with two tags is split, so the sum stays right. */
export function costsByTag(entries: Entry[], from: string, to: string): [string, number][] {
	const sums = new Map<string, number>();
	for (const e of entries) {
		if ((e.type !== 'service' && e.type !== 'cost') || !e.cost || e.date < from || e.date > to) continue;
		const names = e.tags.length ? e.tags : [''];
		for (const t of names) sums.set(t, (sums.get(t) ?? 0) + e.cost / names.length);
	}
	return [...sums].sort((a, b) => b[1] - a[1]);
}

/** Labels only every so many columns, so they don't run into each other. Counted from the last one, the most recent. */
export function labelStep(labels: string[], width: number): number {
	if (!width || !labels.length) return 1;
	const needed = Math.max(...labels.map((l) => l.length)) * 7 + 4;
	return Math.max(1, Math.ceil(needed / (width / labels.length)));
}

/** Round axis steps that end at or above the highest value. */
export function axisTicks(low: number, high: number, count: number): number[] {
	const raw = Math.max((high - low) / count, 1e-9);
	const magnitude = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 2.5, 5, 10].map((k) => k * magnitude).find((k) => k >= raw * (1 - 1e-9))!;
	const out = [low];
	while (out[out.length - 1] < high - 1e-9) out.push(low + out.length * step);
	return out;
}
