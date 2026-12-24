import type { Entry } from '../domain/types.ts';
import { m } from '../paraglide/messages.js';

/** The person's own tags first, then a few to start with. */
export function suggestedTags(type: 'service' | 'cost', entries: Entry[]): string[] {
	const uses = new Map<string, number>();
	for (const e of entries) if (e.type === type) for (const t of e.tags) uses.set(t, (uses.get(t) ?? 0) + 1);
	const own = [...uses].sort((a, b) => b[1] - a[1]).map(([t]) => t);
	const start =
		type === 'service'
			? [m.tag_maintenance(), m.tag_repair(), m.tag_accident(), m.tag_tires()]
			: [m.tag_insurance(), m.tag_tax(), m.tag_care(), m.tag_parking(), m.tag_toll()];
	return [...new Set([...own, ...start])].slice(0, 9);
}
