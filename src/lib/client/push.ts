import { app } from './app.svelte.ts';

export interface PushDevice {
	id: string;
	name: string;
	endpoint: string;
}

export type PushSupport = 'ok' | 'install' | 'unsupported';

const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches;

export function pushSupport(): PushSupport {
	if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok';
	return isApple() && !isInstalled() ? 'install' : 'unsupported';
}

export function deviceName(): string {
	const ua = navigator.userAgent;
	const system = /iPhone/.test(ua) ? 'iPhone' : isApple() ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Linux';
	const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : 'Safari';
	return `${system}, ${browser}`;
}

const registration = () => navigator.serviceWorker.ready;

export const currentSubscription = async () => (await registration()).pushManager.getSubscription();

export const loadPush = () => app.request('/api/push') as Promise<{ publicKey: string; devices: PushDevice[] }>;

/** Must run directly on a tap, otherwise the browser won't ask for permission. */
export async function enablePush(publicKey: string) {
	if ((await Notification.requestPermission()) !== 'granted') return false;
	const { pushManager } = await registration();
	// A subscription made with another server's key can't be reused
	await (await pushManager.getSubscription())?.unsubscribe();
	const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
	const { endpoint, keys } = subscription.toJSON();
	await app.request('/api/push', { method: 'POST', body: JSON.stringify({ endpoint, keys, name: deviceName() }) });
	return true;
}

export async function removeDevice(device: PushDevice) {
	await app.request(`/api/push?id=${encodeURIComponent(device.id)}`, { method: 'DELETE' });
	const mine = await currentSubscription();
	if (mine?.endpoint === device.endpoint) await mine.unsubscribe();
}
