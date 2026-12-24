import './locale.ts';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { daysBetween, today, type Interval } from '../domain/dates.ts';
import type { Entry } from '../domain/types.ts';

const tag = getLocale() === 'de' ? 'de-DE' : 'en-US';

const noon = (date: string) => new Date(`${date}T12:00:00`);
const dateFormat = (options: Intl.DateTimeFormatOptions) => {
	const format = new Intl.DateTimeFormat(tag, options);
	return (date: string) => format.format(noon(date));
};

const euros = new Intl.NumberFormat(tag, { style: 'currency', currency: 'EUR' });
const wholeEuros = new Intl.NumberFormat(tag, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export const money = (cents: number) => euros.format(cents / 100);
export const axisMoney = (cents: number) => wholeEuros.format(cents / 100);
export const number = (value: number, digits = 0) =>
	value.toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = new Intl.NumberFormat(tag, { signDisplay: 'always', maximumFractionDigits: 0 });
export const difference = (km: number) => `${signed.format(km)} km`;
export const liters = (ml: number) => `${number(ml / 1000, 2)} ${getLocale() === 'de' ? 'l' : 'L'}`;
export const literUnit = getLocale() === 'de' ? 'l' : 'L';
/** For filling a field: no thousands separator to trip over while editing. */
export const plain = (value: number, digits: number) =>
	value.toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });

export const mediumDate = dateFormat({ month: 'short', day: 'numeric', year: 'numeric' });
export const shortDate = dateFormat({ month: 'short', day: 'numeric' });
export const weekdayDate = dateFormat({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const monthName = dateFormat({ month: 'long' });
export const monthShort = dateFormat({ month: 'short' });
export const monthLetter = dateFormat({ month: 'narrow' });
export const monthYear = dateFormat({ month: 'long', year: 'numeric' });
export const clock = (time: string) =>
	new Date(`2026-01-01T${time}:00`).toLocaleTimeString(tag, { hour: 'numeric', minute: '2-digit' });
export const timeOf = (ms: number) =>
	new Date(ms).toLocaleString(tag, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The year is only worth the space when it isn't the current one. */
export const smartDate = (date: string) => (date.slice(0, 4) === today().slice(0, 4) ? shortDate(date) : mediumDate(date));

export function relativeDay(date: string): string {
	const days = daysBetween(date, today());
	return days === 0 ? m.today() : days === 1 ? m.yesterday() : smartDate(date);
}

const relative = new Intl.RelativeTimeFormat(tag, { numeric: 'auto' });

export function untilDay(date: string): string {
	const days = daysBetween(today(), date);
	if (days < 0) return m.overdue({ count: -days });
	if (days < 60) return relative.format(days, 'day');
	return relative.format(Math.round(days / 30.44), 'month');
}

export const sentence = (text: string) => text.charAt(0).toLocaleUpperCase(tag) + text.slice(1);

export const intervalNames: Record<Interval, () => string> = {
	monthly: m.monthly,
	quarterly: m.quarterly,
	halfyearly: m.halfyearly,
	yearly: m.yearly
};
export const intervalLower: Record<Interval, () => string> = {
	monthly: m.monthly_l,
	quarterly: m.quarterly_l,
	halfyearly: m.halfyearly_l,
	yearly: m.yearly_l
};

export const typeNames = { odometer: m.type_odometer, fuel: m.type_fuel, service: m.type_service, cost: m.type_cost };
/** For choosing the type of a new entry, with names short enough to stand side by side. */
export const entryTypeOptions = () =>
	(['odometer', 'fuel', 'service', 'cost'] as const).map((value) => ({ value, label: value === 'cost' ? m.type_cost_short() : typeNames[value]() }));
const entryNames = { odometer: m.entry_odometer, fuel: m.entry_fuel, service: m.entry_service, cost: m.entry_cost };
export const entryTitle = (e: Pick<Entry, 'title' | 'type'>) => e.title || entryNames[e.type]();
