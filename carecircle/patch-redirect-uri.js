#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = process.argv[2] || '/app';
const rel = path.join(
  'apps',
  '%APP%',
  'dist/libraries/nestjs-libraries/src/integrations/social'
);

const patches = [
  {
    file: 'facebook.provider.js',
    from: '${process.env.FRONTEND_URL}/integrations/social/facebook${params.refresh ? `?refresh=${params.refresh}` : \'\'}',
    to: '${process.env.FRONTEND_URL}/integrations/social/facebook',
  },
  {
    file: 'instagram.provider.js',
    from: '${process.env.FRONTEND_URL}/integrations/social/instagram${params.refresh ? `?refresh=${params.refresh}` : \'\'}',
    to: '${process.env.FRONTEND_URL}/integrations/social/instagram',
  },
  {
    file: 'linkedin.provider.js',
    from: '${process.env.FRONTEND_URL}/integrations/social/linkedin${params.refresh ? `?refresh=${params.refresh}` : \'\'}',
    to: '${process.env.FRONTEND_URL}/integrations/social/linkedin',
  },
];

function fail(message) {
  console.error('[patch-redirect-uri] ' + message);
  process.exit(1);
}

function countExact(haystack, needle) {
  let count = 0;
  let index = 0;
  while (true) {
    const found = haystack.indexOf(needle, index);
    if (found === -1) {
      return count;
    }
    count += 1;
    index = found + needle.length;
  }
}

function assertValidJs(file, source) {
  try {
    new vm.Script(source, { filename: file });
  } catch (err) {
    fail(file + ' is not valid JavaScript: ' + err.message);
  }
}

for (const app of ['backend', 'orchestrator']) {
  for (const patch of patches) {
    const file = path.join(root, rel.replace('%APP%', app), patch.file);
    if (!fs.existsSync(file)) {
      fail('missing file: ' + file);
    }
    const before = fs.readFileSync(file, 'utf8');
    const matches = countExact(before, patch.from);
    if (
      matches === 0 &&
      countExact(before, patch.to) >= 1 &&
      !before.includes('?refresh=')
    ) {
      assertValidJs(file, before);
      console.log('[patch-redirect-uri] already patched ' + file);
      continue;
    }
    if (matches !== 1) {
      fail(
        patch.file +
          ' in ' +
          app +
          ' matched expected pattern ' +
          matches +
          ' time(s); expected exactly once'
      );
    }
    const after = before.replace(patch.from, patch.to);
    if (after === before) {
      fail('replacement did not change ' + file);
    }
    if (countExact(after, patch.from) !== 0) {
      fail('expected pattern still present after patching ' + file);
    }
    if (countExact(after, patch.to) < 1) {
      fail('canonical redirect_uri missing after patching ' + file);
    }
    assertValidJs(file, after);
    const tmp = file + '.redirect-uri.tmp';
    fs.writeFileSync(tmp, after);
    fs.renameSync(tmp, file);
    console.log('[patch-redirect-uri] patched ' + file);
  }
}
