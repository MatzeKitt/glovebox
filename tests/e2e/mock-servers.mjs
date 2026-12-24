// Stand-ins for the sign-in provider (9100) and LubeLogger (9101), just real enough for the tests
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const ISSUER = 'http://localhost:9100';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
const codes = new Map();
const json = (res, body, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

createServer(async (req, res) => {
	const url = new URL(req.url, ISSUER);
	if (url.pathname === '/.well-known/openid-configuration') {
		return json(res, {
			issuer: ISSUER,
			authorization_endpoint: `${ISSUER}/authorize`,
			token_endpoint: `${ISSUER}/token`,
			jwks_uri: `${ISSUER}/jwks`,
			userinfo_endpoint: `${ISSUER}/userinfo`,
			response_types_supported: ['code'],
			subject_types_supported: ['public'],
			id_token_signing_alg_values_supported: ['RS256'],
			code_challenge_methods_supported: ['S256']
		});
	}
	if (url.pathname === '/jwks') return json(res, { keys: [jwk] });
	if (url.pathname === '/authorize') {
		// MOCK_USER signs in everyone else, for trying the app by hand
		const user = /mock_user=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? process.env.MOCK_USER;
		const target = new URL(url.searchParams.get('redirect_uri'));
		target.searchParams.set('state', url.searchParams.get('state'));
		if (user) {
			const code = crypto.randomUUID();
			codes.set(code, { user, nonce: url.searchParams.get('nonce') });
			target.searchParams.set('code', code);
		} else target.searchParams.set('error', 'access_denied');
		return res.writeHead(302, { location: target.href }).end();
	}
	if (url.pathname === '/token') {
		let body = '';
		for await (const chunk of req) body += chunk;
		const grant = codes.get(new URLSearchParams(body).get('code'));
		if (!grant) return json(res, { error: 'invalid_grant' }, 400);
		// Some providers keep the name out of the ID token
		const profile = grant.user.startsWith('slim-') ? {} : { name: 'Test Driver' };
		const idToken = await new SignJWT({ nonce: grant.nonce, ...profile })
			.setProtectedHeader({ alg: 'RS256', kid: 'test' })
			.setIssuer(ISSUER)
			.setAudience('glovebox')
			.setSubject(grant.user)
			.setIssuedAt()
			.setExpirationTime('5m')
			.sign(privateKey);
		return json(res, { access_token: grant.user, token_type: 'Bearer', expires_in: 300, id_token: idToken });
	}
	if (url.pathname === '/userinfo') {
		const sub = req.headers.authorization?.replace('Bearer ', '');
		return sub?.startsWith('slim-private-') ? json(res, {}, 500) : json(res, { sub, given_name: 'Slim', family_name: 'Driver' });
	}
	res.writeHead(404).end();
}).listen(9100);

const data = JSON.parse(readFileSync(new URL('./fixtures/lubelogger.json', import.meta.url), 'utf8'));
createServer((req, res) => {
	const url = new URL(req.url, 'http://localhost:9101');
	if (req.headers['x-api-key'] !== 'secret') return res.writeHead(302, { location: '/Login' }).end();
	if (!req.headers['culture-invariant']) return json(res, { error: 'expected the invariant format' }, 500);
	if (url.pathname === '/api/vehicles') return json(res, data.vehicles);
	const list = data[url.pathname.replace('/api/vehicle/', '')];
	return list && url.searchParams.get('vehicleId') === '1' ? json(res, list) : json(res, {}, 404);
}).listen(9101);
