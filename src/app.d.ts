import type { user } from '#lib/server/db/schema.ts';

declare global {
	namespace App {
		interface Locals {
			user: typeof user.$inferSelect;
		}
		interface PageState {
			/** The open panel. Lives in the history, so going back closes it. */
			panel?:
				| { name: 'entry'; id?: string; type?: string }
				| { name: 'recurring'; id: string }
				| { name: 'reminder'; id?: string }
				| { name: 'vehicle'; id?: string }
				| { name: 'vehicles' }
				| { name: 'menu' }
				| { name: 'sync' };
		}
	}
}

export {};
