import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const user = sqliteTable('user', {
	/** The subject from the sign-in provider. */
	id: text().primaryKey(),
	name: text().notNull(),
	locale: text({ enum: ['en', 'de'] }).notNull().default('en'),
	timeZone: text().notNull().default('Europe/Berlin'),
	createdAt: integer().notNull()
});

export const session = sqliteTable('session', {
	/** SHA-256 of the cookie, so a copy of the database can't be used to sign in. */
	hash: text().primaryKey(),
	userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
	expiresAt: integer().notNull()
});

/** Vehicles, entries, recurring costs, and reminders share one table, because they sync the same way. */
export const record = sqliteTable(
	'record',
	{
		userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
		kind: text({ enum: ['vehicle', 'entry', 'recurring', 'reminder'] }).notNull(),
		id: text().notNull(),
		data: text({ mode: 'json' }).$type<Record<string, unknown>>(),
		updatedAt: integer().notNull(),
		deleted: integer({ mode: 'boolean' }).notNull(),
		/** Counts up per user with every stored change. Devices ask for everything after the last one they saw. */
		rev: integer().notNull()
	},
	(t) => [primaryKey({ columns: [t.userId, t.kind, t.id] }), index('record_rev').on(t.userId, t.rev)]
);

export const device = sqliteTable('device', {
	id: text().primaryKey(),
	userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
	endpoint: text().notNull().unique(),
	p256dh: text().notNull(),
	auth: text().notNull(),
	name: text().notNull(),
	createdAt: integer().notNull()
});

export const notified = sqliteTable(
	'notified',
	{
		userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
		reminderId: text().notNull(),
		date: text().notNull()
	},
	(t) => [primaryKey({ columns: [t.userId, t.reminderId, t.date] })]
);

export const setting = sqliteTable('setting', {
	key: text().primaryKey(),
	value: text().notNull()
});
