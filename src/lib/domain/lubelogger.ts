import { parseDecimal, parseWhole, toCents, toMilliliters } from './numbers.ts';
import { tagName, tidyTags } from './tags.ts';
import type { EntryData, ReminderData, VehicleData } from './types.ts';

export const GROUPS = ['odometer', 'fuel', 'service', 'repair', 'upgrade', 'tax', 'reminder'] as const;
export type Group = (typeof GROUPS)[number];

/** Where each group is found in LubeLogger's API. */
export const API_PATHS: Record<Group, string> = {
	odometer: 'odometerrecords',
	fuel: 'gasrecords',
	service: 'servicerecords',
	repair: 'repairrecords',
	upgrade: 'upgraderecords',
	tax: 'taxrecords',
	reminder: 'reminders'
};

export type ImportedEntry = Omit<EntryData, 'vehicleId'>;
export type ImportedReminder = Omit<ReminderData, 'vehicleId'>;

export interface ImportedRecord {
	id: string;
	group: Group;
	data: ImportedEntry | ImportedReminder;
}

export interface ImportedVehicle extends VehicleData {
	id: string;
	records: ImportedRecord[];
	/** Records without a usable date. */
	skipped: number;
	/** Reminders that only depend on the odometer, which Glovebox doesn't have. */
	byMileage: number;
}

type Raw = Record<string, unknown>;

const str = (value: unknown) => (value == null ? '' : String(value)).trim();
const lowerKeys = (raw: Raw): Raw =>
	Object.fromEntries(Object.entries(raw).map(([k, value]) => [k.trim().toLowerCase(), value]));

type DateOrder = 'dmy' | 'mdy';

/** Tells 13/02 from 02/13 by looking at all dates of a file. */
export function dateOrder(values: string[], fallback: DateOrder): DateOrder {
	for (const value of values) {
		const match = /^(\d{1,2})([./-])(\d{1,2})[./-]\d{4}/.exec(value.trim());
		if (!match) continue;
		if (match[2] === '.' || Number(match[1]) > 12) return 'dmy';
		if (Number(match[3]) > 12) return 'mdy';
	}
	return fallback;
}

export function parseDate(value: string, order: DateOrder): string | null {
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value.trim());
	const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(value.trim());
	let y: number, mo: number, d: number;
	if (iso) [y, mo, d] = iso.slice(1).map(Number);
	else if (local) {
		const [a, b, year] = local.slice(1).map(Number);
		[y, mo, d] = order === 'dmy' ? [year, b, a] : [year, a, b];
	} else return null;
	const date = new Date(Date.UTC(y, mo - 1, d));
	if (y < 1950 || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
	return date.toISOString().slice(0, 10);
}

const amount = (value: unknown) => (typeof value === 'number' ? value : (parseDecimal(str(value)) ?? 0));
const kilometers = (value: unknown) => {
	const n = typeof value === 'number' ? Math.round(value) : parseWhole(str(value).replace(/[.,]0+$/, ''));
	return n && n > 0 ? n : null;
};
const isTrue = (value: unknown) => /^(true|1|yes)$/i.test(str(value));

const TYPES: Record<Exclude<Group, 'reminder'>, EntryData['type']> = {
	odometer: 'odometer',
	fuel: 'fuel',
	service: 'service',
	repair: 'service',
	upgrade: 'service',
	tax: 'cost'
};

export const isByMileage = (raw: Raw) => /^odometer$/i.test(str(lowerKeys(raw).metric));

/** Turns one LubeLogger record into ours. Returns null if there is no usable date. */
export function convert(group: Group, input: Raw, order: DateOrder, groupTags: Partial<Record<Group, string>>) {
	const raw = lowerKeys(input);
	const title = str(raw.description).slice(0, 200);
	const note = str(raw.notes).slice(0, 5000);
	if (group === 'reminder') {
		const date = parseDate(str(raw.duedate), order);
		if (!date || isByMileage(raw)) return null;
		const reminder: ImportedReminder = {
			title,
			action: 'none',
			interval: null,
			anchor: date,
			next: date,
			time: '09:00',
			push: true,
			note
		};
		return reminder;
	}
	const date = parseDate(str(raw.date), order);
	if (!date) return null;
	const tags = tidyTags(str(raw.tags).split(/\s+/).filter(Boolean));
	const extra = groupTags[group] && tagName(groupTags[group]);
	// LubeLogger keeps insurance and tax in one list, so a more precise tag must not be watered down.
	// Repairs and upgrades always get theirs, because nothing else would tell them from other service
	const always = group === 'repair' || group === 'upgrade';
	if (extra && !tags.includes(extra) && (always || !tags.length)) tags.unshift(extra);
	const entry: ImportedEntry = {
		type: TYPES[group],
		date,
		title: group === 'fuel' || group === 'odometer' ? '' : title,
		odometer: kilometers(raw.odometer),
		fuel: group === 'fuel' ? toMilliliters(amount(raw.fuelconsumed)) : null,
		cost: group === 'odometer' ? null : toCents(amount(raw.cost)),
		// Older exports lack the column. LubeLogger's own default is a full tank
		fullTank: group === 'fuel' && (str(raw.isfilltofull) === '' || isTrue(raw.isfilltofull)),
		missedFueling: group === 'fuel' && isTrue(raw.missedfuelup),
		tags: [...new Set(tags.map((t) => t.slice(0, 40)))].slice(0, 20),
		note,
		recurringId: null
	};
	return entry;
}

/** A file has no IDs, so a record is recognized by its content. Two identical ones get a number. */
export function contentIds(prefix: string, rows: Raw[]): string[] {
	const seen = new Map<string, number>();
	return rows.map((row) => {
		const text = JSON.stringify(Object.entries(lowerKeys(row)).map(([k, value]) => [k, str(value)]));
		let a = 0x811c9dc5;
		let b = 0x1000193;
		for (let i = 0; i < text.length; i++) {
			const code = text.charCodeAt(i);
			a = Math.imul(a ^ code, 0x01000193) >>> 0;
			b = Math.imul(b + code, 0x85ebca6b) >>> 0;
			b = (b ^ (b >>> 13)) >>> 0;
		}
		const hash = a.toString(36) + b.toString(36);
		const n = seen.get(hash) ?? 0;
		seen.set(hash, n + 1);
		return `${prefix}-${hash}${n ? `-${n}` : ''}`;
	});
}

/** Which kind of export a file is, or null for service, repair, and upgrade files, which look the same. */
export function detectGroup(headers: string[]): Group | null {
	const has = new Set(headers.map((h) => h.trim().toLowerCase()));
	if (has.has('fuelconsumed')) return 'fuel';
	if (has.has('duedate')) return 'reminder';
	if (has.has('initialodometer')) return 'odometer';
	if (has.has('cost') && has.has('description')) return has.has('odometer') ? null : 'tax';
	if (has.has('odometer')) return 'odometer';
	return null;
}

export function convertVehicle(
	raw: Raw,
	groups: Partial<Record<Group, Raw[]>>,
	groupTags: Partial<Record<Group, string>>
): ImportedVehicle {
	const data = lowerKeys(raw);
	const name = [str(data.make), str(data.model)].filter(Boolean).join(' ') || str(data.year) || 'LubeLogger';
	const vehicle: ImportedVehicle = {
		id: `ll-vehicle-${str(data.id)}`,
		name: name.slice(0, 80),
		plate: str(data.licenseplate).slice(0, 20),
		records: [],
		skipped: 0,
		byMileage: 0
	};
	for (const group of GROUPS) {
		for (const row of groups[group] ?? []) {
			const converted = convert(group, row, 'mdy', groupTags);
			if (converted) vehicle.records.push({ id: `ll-${group}-${str(lowerKeys(row).id)}`, group, data: converted });
			else if (group === 'reminder' && isByMileage(row)) vehicle.byMileage++;
			else vehicle.skipped++;
		}
	}
	return vehicle;
}
