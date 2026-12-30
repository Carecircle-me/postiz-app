require('./load-ts.cjs');
require('reflect-metadata');

const assert = require('assert');
const {
  LinkedinProvider,
} = require('../libraries/nestjs-libraries/src/integrations/social/linkedin.provider.ts');

const FRONTEND_URL = 'https://frontend.example.test';
const RECONNECT_ID = 'channel-reconnect-id';
const CANONICAL = `${FRONTEND_URL}/integrations/social/linkedin`;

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
  if (typeof call.init?.body === 'string') {
    return new URLSearchParams(call.init.body).get('redirect_uri');
  }
  if (call.init?.body instanceof URLSearchParams) {
    return call.init.body.get('redirect_uri');
  }
  return null;
}

function installLinkedinFetch(scopes) {
  const calls = [];
  global.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });

    if (url === 'https://www.linkedin.com/oauth/v2/accessToken') {
      return jsonResponse({
        access_token: 'linkedin-access-token',
        expires_in: 5184000,
        refresh_token: 'linkedin-refresh-token',
        scope: scopes.join(' '),
      });
    }
    if (url === 'https://api.linkedin.com/v2/userinfo') {
      return jsonResponse({
        name: 'LinkedIn User',
        sub: 'linkedin-user-1',
        picture: 'https://cdn.example.test/p.png',
      });
    }
    if (url === 'https://api.linkedin.com/v2/me') {
      return jsonResponse({ vanityName: 'linkedin-user' });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  return calls;
}

async function tokenRedirectUri(refresh) {
  const provider = new LinkedinProvider();
  const calls = installLinkedinFetch(provider.scopes);
  await provider.authenticate({
    code: 'oauth-code',
    codeVerifier: 'unused',
    refresh,
  });
  const tokenCall = calls.find(
    (call) => call.url === 'https://www.linkedin.com/oauth/v2/accessToken'
  );
  assert.ok(tokenCall, 'authenticate() did not call the token endpoint');
  return redirectUriFromTokenRequest(tokenCall);
}

(async () => {
  const originalFetch = global.fetch;
  process.env.FRONTEND_URL = FRONTEND_URL;
  process.env.LINKEDIN_CLIENT_ID = 'linkedin-client-id';
  process.env.LINKEDIN_CLIENT_SECRET = 'linkedin-client-secret';

  try {
    const provider = new LinkedinProvider();
    const { url } = await provider.generateAuthUrl();
    const authRedirectUri = redirectUriFromAuthUrl(url);
    assert.strictEqual(authRedirectUri, CANONICAL);

    const connectRedirectUri = await tokenRedirectUri();
    const reconnectRedirectUri = await tokenRedirectUri(RECONNECT_ID);

    assert.strictEqual(
      connectRedirectUri,
      authRedirectUri,
      'linkedin initial connect redirect_uri must match generateAuthUrl()'
    );
    assert.strictEqual(
      reconnectRedirectUri,
      authRedirectUri,
      'linkedin reconnect redirect_uri must match generateAuthUrl()'
    );
    assert.ok(
      !String(reconnectRedirectUri).includes('refresh='),
      'linkedin reconnect redirect_uri must not include refresh='
    );
    console.log('ok linkedin');
    console.log('linkedin redirect_uri checks passed');
  } finally {
    global.fetch = originalFetch;
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
