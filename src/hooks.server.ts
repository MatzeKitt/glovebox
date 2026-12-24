import { building } from '$app/env';
import { ORIGIN } from '$app/env/private';
import { error } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { getDb } from '#lib/server/db/index.ts';
import { reminderMessage, send } from '#lib/server/push.ts';
import { startScheduler } from '#lib/server/scheduler.ts';
import { readSession } from '#lib/server/session.ts';

const running = globalThis as { stopScheduler?: () => void };

export const init: ServerInit = () => {
	if (building) return;
	const db = getDb();
	running.stopScheduler?.();
	running.stopScheduler = startScheduler(db, async (who, due) => {
		await send(db, ORIGIN, who.id, reminderMessage(who, due));
	});
};

export const handle: Handle = async ({ event, resolve }) => {
	if (event.url.pathname.startsWith('/api/')) {
		const user = readSession(getDb(), event.cookies, ORIGIN.startsWith('https:'));
		if (!user) error(401, 'Not signed in');
		event.locals.user = user;
	}
	const response = await resolve(event);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	if (event.url.pathname.startsWith('/api/')) response.headers.set('Cache-Control', 'no-store');
	return response;
};
