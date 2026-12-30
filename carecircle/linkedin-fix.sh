#!/bin/sh
# LinkedIn fix for self-hosted Postiz (upstream issues gitroomhq/postiz-app#1582, #1197).
# Runs at container start (entrypoint override in docker-compose.yaml), patches the compiled
# LinkedIn providers in place, then execs the image's original entrypoint + CMD.
# Idempotent: files carry a marker once patched. Never blocks startup on failure.
#  - Personal provider (linkedin.provider.js): scopes -> openid profile w_member_social,
#    drop prompt=none, tolerate /v2/me failure (needs r_basicprofile), username falls back to id.
#  - Page provider (linkedin.page.provider.js): scopes untouched; credentials come from
#    LINKEDIN_PAGE_CLIENT_ID/SECRET when set, else LINKEDIN_CLIENT_ID/SECRET.
#  - v2 page provider (separate marker): scopes -> w_member_social r_basicprofile
#    rw_organization_admin w_organization_social r_organization_social (no openid/profile),
#    drop prompt=none, /v2/userinfo -> /v2/me (r_basicprofile) for name/id/picture.

node - <<'JS' || echo "[linkedin-fix] WARNING: patcher failed; continuing with unpatched files"
const fs = require('fs');
const path = require('path');
const MARK = '/* LINKEDIN_FIX_APPLIED v1 */';
const root = '/app/apps';
const rel = 'dist/libraries/nestjs-libraries/src/integrations/social';
const apps = fs.existsSync(root) ? fs.readdirSync(root) : [];
const log = (m) => console.log('[linkedin-fix] ' + m);

function patchFile(file, steps) {
  if (!fs.existsSync(file)) return;
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes(MARK)) { log('already patched: ' + file); return; }
  let ok = true;
  for (const [name, re, rep] of steps) {
    const m = src.match(re); const n = !m ? 0 : (re.global ? m.length : 1);
    if (!n) { log('WARNING: pattern "' + name + '" not found in ' + file); ok = false; continue; }
    src = src.replace(re, rep);
    log('applied "' + name + '" x' + n + ' in ' + path.basename(file));
  }
  src = src.replace(/^"use strict";/, '"use strict";' + MARK);
  if (!src.includes(MARK)) src = MARK + '\n' + src;
  const tmp = file + '.lifix.tmp';
  fs.writeFileSync(tmp, src);
  fs.renameSync(tmp, file);
  log((ok ? 'patched ' : 'PARTIALLY patched ') + file);
}

const SAFE_FETCH = '\nconst __liFixSafeFetch = async (url, opts) => { const empty = { json: async () => ({}) }; try { const r = await fetch(url, opts); if (!r.ok) return empty; return { json: async () => { try { return await r.json(); } catch (e) { return {}; } } }; } catch (e) { return empty; } };\n';

for (const app of apps) {
  const dir = path.join(root, app, rel);
  patchFile(path.join(dir, 'linkedin.provider.js'), [
    ['scopes',
      /this\.scopes = \[\s*'openid',\s*'profile',\s*'w_member_social',\s*'r_basicprofile',\s*'rw_organization_admin',\s*'w_organization_social',\s*'r_organization_social',?\s*\];/g,
      "this.scopes = ['openid', 'profile', 'w_member_social'];"],
    ['prompt=none', /(oauth\/v2\/authorization\?[^`]*?)&prompt=none/g, '$1'],
    ['safe /v2/me', /await \(await fetch\('https:\/\/api\.linkedin\.com\/v2\/me',/g,
      "await (await __liFixSafeFetch('https://api.linkedin.com/v2/me',"],
    ['safe-fetch helper', /^("use strict";)/, '$1' + SAFE_FETCH],
    ['username fallback', /username: vanityName,/g, 'username: vanityName || id,'],
  ]);
  patchFile(path.join(dir, 'linkedin.page.provider.js'), [
    ['page client id', /process\.env\.LINKEDIN_CLIENT_ID\b/g,
      '(process.env.LINKEDIN_PAGE_CLIENT_ID || process.env.LINKEDIN_CLIENT_ID)'],
    ['page client secret', /process\.env\.LINKEDIN_CLIENT_SECRET\b/g,
      '(process.env.LINKEDIN_PAGE_CLIENT_SECRET || process.env.LINKEDIN_CLIENT_SECRET)'],
  ]);
}
// ---- v2 (2026-11-17): LinkedIn Page provider only. The LinkedIn Page app has the Community
// Management API product only (no Sign In with OpenID Connect), so openid/profile can't be
// granted and /v2/userinfo is unavailable. Request only scopes the app has, drop prompt=none,
// and resolve the member profile via GET /v2/me (r_basicprofile). Personal provider untouched.
const MARK2 = '/* LINKEDIN_PAGE_FIX_APPLIED v2 */';
const PAGE_PROFILE = "\nconst __liPageProfile = async (accessToken) => { const r = await fetch('https://api.linkedin.com/v2/me?projection=(id,localizedFirstName,localizedLastName,vanityName,profilePicture(displayImage~:playableStreams))', { headers: { Authorization: `Bearer ${accessToken}` } }); let d = {}; try { d = await r.json(); } catch (e) { d = {}; } if (!d || !d.id) { throw new Error('LinkedIn /v2/me failed with status ' + r.status); } const els = (d.profilePicture && d.profilePicture['displayImage~'] && d.profilePicture['displayImage~'].elements) || []; const last = els[els.length - 1]; const picture = last && last.identifiers && last.identifiers[0] ? last.identifiers[0].identifier : undefined; const name = [d.localizedFirstName, d.localizedLastName].filter(Boolean).join(' ') || d.vanityName || d.id; return { sub: d.id, name, picture }; };\n";
function patchFile2(file, steps) {
  if (!fs.existsSync(file)) return;
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes(MARK2)) { log('already patched (v2): ' + file); return; }
  let ok = true;
  for (const [name, re, rep] of steps) {
    const m = src.match(re); const n = !m ? 0 : (re.global ? m.length : 1);
    if (!n) { log('WARNING: pattern "' + name + '" not found in ' + file); ok = false; continue; }
    src = src.replace(re, rep);
    log('applied "' + name + '" x' + n + ' in ' + path.basename(file));
  }
  src = MARK2 + '\n' + src;
  const tmp = file + '.lifix2.tmp';
  fs.writeFileSync(tmp, src);
  fs.renameSync(tmp, file);
  log((ok ? 'patched (v2) ' : 'PARTIALLY patched (v2) ') + file);
}
for (const app of apps) {
  const dir = path.join(root, app, rel);
  patchFile2(path.join(dir, 'linkedin.page.provider.js'), [
    ['page scopes',
      /this\.scopes = \[\s*'openid',\s*'profile',\s*'w_member_social',\s*'r_basicprofile',\s*'rw_organization_admin',\s*'w_organization_social',\s*'r_organization_social',?\s*\];/g,
      "this.scopes = ['w_member_social', 'r_basicprofile', 'rw_organization_admin', 'w_organization_social', 'r_organization_social'];"],
    ['page prompt=none', /(oauth\/v2\/authorization\?[^`]*?)&prompt=none/g, '$1'],
    ['page userinfo -> /v2/me',
      /await \(await fetch\('https:\/\/api\.linkedin\.com\/v2\/userinfo', \{\s*headers: \{\s*Authorization: `Bearer \$\{accessToken\}`,\s*\},\s*\}\)\)\.json\(\)/g,
      'await __liPageProfile(accessToken)'],
    ['page profile helper', /^("use strict";(?:\/\* LINKEDIN_FIX_APPLIED v1 \*\/)?)/, '$1' + PAGE_PROFILE],
  ]);
}
JS

exec docker-entrypoint.sh "$@"
