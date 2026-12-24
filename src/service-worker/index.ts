import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';

/**
 * Keeps the whole app on the device. Pages come from here first, so Glovebox opens at once and offline.
 * The data isn't handled here: it lives in IndexedDB, and /api is never cached.
 */
const CACHE = `glovebox-${version}`;
const SHELL = '/' as const;
const paths = (files: readonly { path: string }[]) =>
	files.map((file) => new URL(file.path, `${self.location.origin}/`).pathname);

/** Without these, the app can't start. Every browser with service workers reads woff2, so woff can go. */
const CODE = paths(immutable).filter((path) => !path.endsWith('.woff'));
/** Icons and the like. Hidden files, such as the ones Finder leaves behind, are never served. */
const EXTRAS = paths(assets).filter((path) => !path.includes('/.'));
const FILES = new Set([...CODE, ...EXTRAS]);

const fresh = (path: string) => new Request(path, { cache: 'reload' });

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll([...CODE, SHELL].map(fresh));
			// A missing icon must not cost anyone the offline mode
			await Promise.allSettled(EXTRAS.map((path) => cache.add(fresh(path))));
			// Safe to take over right away: running pages load a new version with their next page change
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			// The previous version stays for one more round, for pages that are still open
			const old = (await caches.keys()).filter((key) => key.startsWith('glovebox-') && key !== CACHE);
			await Promise.all(old.slice(0, -1).map((key) => caches.delete(key)));
			await self.clients.claim();
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== self.location.origin) return;
	if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;

	if (request.mode === 'navigate' && url.pathname === '/sign-in') {
		// Needs a connection anyway, and a fresh page knows if the provider was renamed
		event.respondWith(
			fetch(request).catch(async () => (await (await caches.open(CACHE)).match(SHELL)) ?? Response.error())
		);
	} else if (request.mode === 'navigate') {
		event.respondWith(
			(async () => (await (await caches.open(CACHE)).match(SHELL)) ?? fetch(request))()
		);
	} else if (FILES.has(url.pathname) || url.pathname.includes('/immutable/')) {
		event.respondWith((async () => (await caches.match(url.pathname)) ?? fetch(request))());
	}
});

interface Message {
	title: string;
	body: string;
	url: string;
	tag: string;
}

self.addEventListener('push', (event) => {
	const message = event.data?.json() as Message | undefined;
	if (!message) return;
	event.waitUntil(
		self.registration.showNotification(message.title, {
			body: message.body,
			tag: message.tag,
			icon: '/icons/icon-192.png',
			badge: '/icons/badge.png',
			data: { url: message.url }
		})
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = (event.notification.data as { url: string }).url;
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const open = windows[0];
			if (!open) return self.clients.openWindow(url);
			await open.focus();
			open.postMessage({ type: 'open', url });
		})()
	);
});
