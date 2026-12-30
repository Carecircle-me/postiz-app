require('./load-ts.cjs');
require('reflect-metadata');

const assert = require('assert');
const {
  FacebookProvider,
} = require('../libraries/nestjs-libraries/src/integrations/social/facebook.provider.ts');
const {
  InstagramProvider,
} = require('../libraries/nestjs-libraries/src/integrations/social/instagram.provider.ts');

const FRONTEND_URL = 'https://frontend.example.test';
const RECONNECT_ID = 'channel-reconnect-id';

function jsonResponse(body) {
  return {
    ok: true,
    json: async () => body,
  };
}

function redirectUriFromAuthUrl(authUrl) {
  const redirectUri = new URL(authUrl).searchParams.get('redirect_uri');
  assert.ok(redirectUri, 'generateAuthUrl() did not include redirect_uri');
  return redirectUri;
}

function redirectUriFromTokenRequest(call) {
  const fromQuery = new URL(call.url).searchParams.get('redirect_uri');
  if (fromQuery) {
    return fromQuery;
  }
  if (typeof call.init?.body === 'string') {
    return new URLSearchParams(call.init.body).get('redirect_uri');
  }
  if (call.init?.body instanceof URLSearchParams) {
    return call.init.body.get('redirect_uri');
  }
  return null;
}

function installMetaFetch(scopes) {
  const calls = [];
  global.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });

    if (url.includes('/oauth/access_token') && url.includes('fb_exchange_token')) {
      return jsonResponse({
        access_token: 'long-lived-token',
        expires_in: 5184000,
      });
    }
    if (url.includes('/oauth/access_token')) {
      return jsonResponse({ access_token: 'short-lived-token' });
    }
    if (url.includes('/me/permissions')) {
      return jsonResponse({
        data: scopes.map((permission) => ({ permission, status: 'granted' })),
      });
    }
    if (url.includes('/me?fields=')) {
      return jsonResponse({
        id: 'meta-user-1',
        name: 'Meta User',
        picture: { data: { url: 'https://cdn.example.test/p.png' } },
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  return calls;
}

async function tokenRedirectUri(Provider, refresh) {
  const provider = new Provider();
  const calls = installMetaFetch(provider.scopes);
  await provider.authenticate({
    code: 'oauth-code',
    codeVerifier: 'unused',
    refresh,
  });
  const tokenCall = calls.find((call) => call.url.includes('/oauth/access_token'));
  assert.ok(tokenCall, 'authenticate() did not call the token endpoint');
  return redirectUriFromTokenRequest(tokenCall);
}

async function checkProvider(name, Provider, pathSuffix) {
  process.env.FRONTEND_URL = FRONTEND_URL;
  process.env.FACEBOOK_APP_ID = 'facebook-app-id';
  process.env.FACEBOOK_APP_SECRET = 'facebook-app-secret';

  const canonical = `${FRONTEND_URL}${pathSuffix}`;
  const provider = new Provider();
  const { url } = await provider.generateAuthUrl();
  const authRedirectUri = redirectUriFromAuthUrl(url);
  assert.strictEqual(authRedirectUri, canonical, `${name} generateAuthUrl redirect_uri`);

  const connectRedirectUri = await tokenRedirectUri(Provider);
  const reconnectRedirectUri = await tokenRedirectUri(Provider, RECONNECT_ID);

  assert.strictEqual(
    connectRedirectUri,
    authRedirectUri,
    `${name} initial connect redirect_uri must match generateAuthUrl()`
  );
  assert.strictEqual(
    reconnectRedirectUri,
    authRedirectUri,
    `${name} reconnect redirect_uri must match generateAuthUrl()`
  );
  assert.ok(
    !String(reconnectRedirectUri).includes('refresh='),
    `${name} reconnect redirect_uri must not include refresh=`
  );
  console.log(`ok ${name}`);
}

(async () => {
  const originalFetch = global.fetch;
  try {
    await checkProvider('facebook', FacebookProvider, '/integrations/social/facebook');
    await checkProvider(
      'instagram',
      InstagramProvider,
      '/integrations/social/instagram'
    );
    console.log('facebook/instagram redirect_uri checks passed');
  } finally {
    global.fetch = originalFetch;
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
