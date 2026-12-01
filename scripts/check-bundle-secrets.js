#!/usr/bin/env node
/**
 * Fails if a built bundle contains a Supabase key other than the public anon key.
 *
 *   npx expo export --platform web && node scripts/check-bundle-secrets.js dist
 *
 * Looks for JWTs (legacy Supabase keys) and new-style sb_secret_ keys in every
 * file under the given directories. A JWT is allowed only when its payload says
 * role "anon". Prints the file, key kind and role — never the key itself.
 */
const fs = require('fs');
const path = require('path');

const JWT = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
const SECRET_KEY = /sb_secret_[A-Za-z0-9_-]{10,}/g;

function* walk(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    yield target;
    return;
  }
  for (const entry of fs.readdirSync(target)) {
    yield* walk(path.join(target, entry));
  }
}

function jwtRole(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return payload.role || '(none)';
  } catch {
    return '(undecodable)';
  }
}

function scan(targets) {
  const problems = [];
  let anonKeys = 0;
  let files = 0;
  for (const target of targets) {
    for (const file of walk(target)) {
      files += 1;
      const text = fs.readFileSync(file, 'latin1');
      for (const match of text.matchAll(JWT)) {
        const role = jwtRole(match[0]);
        if (role === 'anon') anonKeys += 1;
        else problems.push(`${file}: JWT with role "${role}"`);
      }
      for (const _ of text.matchAll(SECRET_KEY)) {
        problems.push(`${file}: sb_secret_ key`);
      }
      if (/service_role/.test(text) && /SUPABASE_SERVICE_ROLE_KEY/.test(text)) {
        problems.push(`${file}: references SUPABASE_SERVICE_ROLE_KEY`);
      }
    }
  }
  return { problems, anonKeys, files };
}

if (require.main === module) {
  const targets = process.argv.slice(2);
  if (targets.length === 0) {
    console.error('Usage: node scripts/check-bundle-secrets.js <dir-or-file> [...]');
    process.exit(2);
  }
  const { problems, anonKeys, files } = scan(targets);
  console.log(`Scanned ${files} files: ${anonKeys} anon key occurrence(s).`);
  if (problems.length > 0) {
    console.error('Non-public Supabase keys found:');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('OK: no service_role / secret keys.');
}

module.exports = { scan, jwtRole };
