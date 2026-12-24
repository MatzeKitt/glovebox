/**
 * Reads what people type, in German and English notation alike. With both separators the last one is
 * the decimal separator. A single separator is taken as decimal, so "1.729" is a price per liter.
 */
export function parseDecimal(input: string): number | null {
	let s = input.replace(/[^\d.,-]/g, '');
	const comma = s.lastIndexOf(',');
	const dot = s.lastIndexOf('.');
	if (comma >= 0 && dot >= 0) {
		const thousands = comma > dot ? '.' : ',';
		s = s.replaceAll(thousands, '');
	} else if ((s.match(/[.,]/g)?.length ?? 0) > 1) {
		s = s.replace(/[.,]/g, '');
	}
	s = s.replace(',', '.');
	return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}

/** For whole numbers such as kilometers, where every separator groups thousands. */
export function parseWhole(input: string): number | null {
	const s = input.replace(/[\s.,'’]/g, '');
	return /^\d{1,9}$/.test(s) ? Number(s) : null;
}

export const toCents = (euros: number) => Math.round(euros * 100 + Math.sign(euros) * 1e-6);
export const toMilliliters = (liters: number) => Math.round(liters * 1000);

/** Total for a fueling, from milliliters and a price per liter in euros. */
export const fuelCost = (ml: number, pricePerLiter: number) => toCents((ml / 1000) * pricePerLiter);
export const pricePerLiter = (cents: number, ml: number) => (ml > 0 ? cents / 100 / (ml / 1000) : 0);
