#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = process.argv[2] || '/app';
const MARK = '/* LINKEDIN_FIX_APPLIED v1 */';
const MARK2 = '/* LINKEDIN_PAGE_FIX_APPLIED v2 */';

const SAFE_FETCH =
  '\nconst __liFixSafeFetch = async (url, opts) => { const empty = { json: async () => ({}) }; try { const r = await fetch(url, opts); if (!r.ok) return empty; return { json: async () => { try { return await r.json(); } catch (e) { return {}; } } }; } catch (e) { return empty; } };\n';

const PAGE_PROFILE =
  "\nconst __liPageProfile = async (accessToken) => { const r = await fetch('https://api.linkedin.com/v2/me?projection=(id,localizedFirstName,localizedLastName,vanityName,profilePicture(displayImage~:playableStreams))', { headers: { Authorization: `Bearer ${accessToken}` } }); let d = {}; try { d = await r.json(); } catch (e) { d = {}; } if (!d || !d.id) { throw new Error('LinkedIn /v2/me failed with status ' + r.status); } const els = (d.profilePicture && d.profilePicture['displayImage~'] && d.profilePicture['displayImage~'].elements) || []; const last = els[els.length - 1]; const picture = last && last.identifiers && last.identifiers[0] ? last.identifiers[0].identifier : undefined; const name = [d.localizedFirstName, d.localizedLastName].filter(Boolean).join(' ') || d.vanityName || d.id; return { sub: d.id, name, picture }; };\n";

function fail(message) {
  console.error('[patch-linkedin] ' + message);
  process.exit(1);
}

function count(src, re) {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const global = new RegExp(re.source, flags);
  return (src.match(global) || []).length;
}

function replaceExact(src, name, re, replacement, expected) {
  const n = count(src, re);
  if (n !== expected) {
    fail(name + ' matched ' + n + ' time(s); expected exactly ' + expected);
  }
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  return src.replace(new RegExp(re.source, flags), replacement);
}

function assertValidJs(file, source) {
  try {
    new vm.Script(source, { filename: file });
  } catch (err) {
    fail(file + ' is not valid JavaScript: ' + err.message);
  }
}

function writePatched(file, source) {
  assertValidJs(file, source);
  const tmp = file + '.lifix.tmp';
  fs.writeFileSync(tmp, source);
  fs.renameSync(tmp, file);
}

function personalPatchComplete(src) {
  return (
    src.includes(MARK) &&
    count(src, /prompt=none/) === 0 &&
    count(src, /username: vanityName,/) === 0 &&
    count(src, /await \(await fetch\('https:\/\/api\.linkedin\.com\/v2\/me',/) === 0 &&
    count(src, /username: vanityName \|\| id,/) === 2 &&
    src.includes("this.scopes = ['openid', 'profile', 'w_member_social'];")
  );
}

function pagePatchComplete(src) {
  return (
    src.includes(MARK2) &&
    count(src, /prompt=none/) === 0 &&
    count(src, /\/v2\/userinfo/) === 0 &&
    count(src, /await __liPageProfile\(accessToken\)/) === 2 &&
    count(src, /process\.env\.LINKEDIN_PAGE_CLIENT_ID \|\| process\.env\.LINKEDIN_CLIENT_ID/) === 3 &&
    count(src, /process\.env\.LINKEDIN_PAGE_CLIENT_SECRET \|\| process\.env\.LINKEDIN_CLIENT_SECRET/) === 2 &&
    src.includes(
      "this.scopes = ['w_member_social', 'r_basicprofile', 'rw_organization_admin', 'w_organization_social', 'r_organization_social'];"
    )
  );
}

function patchPersonal(file) {
  if (!fs.existsSync(file)) fail('missing file: ' + file);
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes(MARK)) {
    if (!personalPatchComplete(src)) fail('partial personal patch: ' + file);
    console.log('[patch-linkedin] already patched ' + file);
    return;
  }
  src = replaceExact(
    src,
    'personal scopes',
    /this\.scopes = \[\s*'openid',\s*'profile',\s*'w_member_social',\s*'r_basicprofile',\s*'rw_organization_admin',\s*'w_organization_social',\s*'r_organization_social',?\s*\];/,
    "this.scopes = ['openid', 'profile', 'w_member_social'];",
    1
  );
  src = replaceExact(
    src,
    'personal prompt=none',
    /(oauth\/v2\/authorization\?[^`]*?)&prompt=none/,
    '$1',
    1
  );
  src = replaceExact(
    src,
    'personal /v2/me',
    /await \(await fetch\('https:\/\/api\.linkedin\.com\/v2\/me',/,
    "await (await __liFixSafeFetch('https://api.linkedin.com/v2/me',",
    2
  );
  src = replaceExact(
    src,
    'personal safe-fetch helper',
    /^"use strict";/,
    '"use strict";' + MARK + SAFE_FETCH,
    1
  );
  src = replaceExact(
    src,
    'personal username fallback',
    /username: vanityName,/,
    'username: vanityName || id,',
    2
  );
  if (!src.includes(MARK)) fail('personal marker missing after patch: ' + file);
  if (count(src, /prompt=none/) !== 0) fail('personal prompt=none still present: ' + file);
  if (count(src, /username: vanityName,/) !== 0) fail('personal username fallback missing: ' + file);
  if (count(src, /await \(await fetch\('https:\/\/api\.linkedin\.com\/v2\/me',/) !== 0) {
    fail('personal /v2/me still unguarded: ' + file);
  }
  writePatched(file, src);
  console.log('[patch-linkedin] patched ' + file);
}

function patchPage(file) {
  if (!fs.existsSync(file)) fail('missing file: ' + file);
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes(MARK) || src.includes(MARK2)) {
    if (!pagePatchComplete(src)) fail('partial page patch: ' + file);
    console.log('[patch-linkedin] already patched ' + file);
    return;
  }
  src = replaceExact(
    src,
    'page client id',
    /process\.env\.LINKEDIN_CLIENT_ID\b/,
    '(process.env.LINKEDIN_PAGE_CLIENT_ID || process.env.LINKEDIN_CLIENT_ID)',
    3
  );
  src = replaceExact(
    src,
    'page client secret',
    /process\.env\.LINKEDIN_CLIENT_SECRET\b/,
    '(process.env.LINKEDIN_PAGE_CLIENT_SECRET || process.env.LINKEDIN_CLIENT_SECRET)',
    2
  );
  src = replaceExact(src, 'page marker v1', /^"use strict";/, '"use strict";' + MARK, 1);
  src = replaceExact(
    src,
    'page scopes',
    /this\.scopes = \[\s*'openid',\s*'profile',\s*'w_member_social',\s*'r_basicprofile',\s*'rw_organization_admin',\s*'w_organization_social',\s*'r_organization_social',?\s*\];/,
    "this.scopes = ['w_member_social', 'r_basicprofile', 'rw_organization_admin', 'w_organization_social', 'r_organization_social'];",
    1
  );
  src = replaceExact(
    src,
    'page prompt=none',
    /(oauth\/v2\/authorization\?[^`]*?)&prompt=none/,
    '$1',
    1
  );
  src = replaceExact(
    src,
    'page userinfo',
    /await \(await fetch\('https:\/\/api\.linkedin\.com\/v2\/userinfo', \{\s*headers: \{\s*Authorization: `Bearer \$\{accessToken\}`,\s*\},\s*\}\)\)\.json\(\)/,
    'await __liPageProfile(accessToken)',
    2
  );
  src = replaceExact(
    src,
    'page profile helper',
    /^("use strict";\/\* LINKEDIN_FIX_APPLIED v1 \*\/)/,
    '$1' + PAGE_PROFILE,
    1
  );
  src = MARK2 + '\n' + src;
  if (
    count(src, /process\.env\.LINKEDIN_CLIENT_ID\b/) !==
    count(src, /process\.env\.LINKEDIN_PAGE_CLIENT_ID \|\| process\.env\.LINKEDIN_CLIENT_ID/)
  ) {
    fail('page client id still uses the personal credential: ' + file);
  }
  if (
    count(src, /process\.env\.LINKEDIN_CLIENT_SECRET\b/) !==
    count(src, /process\.env\.LINKEDIN_PAGE_CLIENT_SECRET \|\| process\.env\.LINKEDIN_CLIENT_SECRET/)
  ) {
    fail('page client secret still uses the personal credential: ' + file);
  }
  if (count(src, /prompt=none/) !== 0) fail('page prompt=none still present: ' + file);
  if (count(src, /\/v2\/userinfo/) !== 0) fail('page still calls /v2/userinfo: ' + file);
  writePatched(file, src);
  console.log('[patch-linkedin] patched ' + file);
}

for (const app of ['backend', 'orchestrator']) {
  const dir = path.join(
    root,
    'apps',
    app,
    'dist/libraries/nestjs-libraries/src/integrations/social'
  );
  patchPersonal(path.join(dir, 'linkedin.provider.js'));
  patchPage(path.join(dir, 'linkedin.page.provider.js'));
}
