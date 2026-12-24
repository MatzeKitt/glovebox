import { ORIGIN } from '$app/env/private';
import { error, json } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { getDb } from '#lib/server/db/index.ts';
import { send } from '#lib/server/push.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals }) => {
	const options = { locale: locals.user.locale };
	try {
		const sent = await send(getDb(), ORIGIN, locals.user.id, {
			title: 'Glovebox',
			body: m.push_test_body({}, options),
			url: '/reminders',
			tag: 'test'
		});
		return json({ sent });
	} catch (cause) {
		console.error('Test notification failed', cause);
		error(502, 'The push service did not accept the notification');
	}
};
