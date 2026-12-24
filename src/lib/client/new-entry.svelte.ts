import type { EntryType } from '../domain/types.ts';
import { entryTypeOptions } from './format.ts';

const KEY = 'glovebox.new-entry';
const DEFAULT: EntryType = 'fuel';

class NewEntryState {
	/** What "Add entry" starts with. Buttons and notifications that ask for a certain type ignore it. */
	type = $state<EntryType>(entryTypeOptions().find((o) => o.value === localStorage.getItem(KEY))?.value ?? DEFAULT);

	set(type: EntryType) {
		this.type = type;
		if (type === DEFAULT) localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, type);
	}
}

export const newEntry = new NewEntryState();
