import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';

const records = readFileSync('CONTENT-PROVENANCE.md','utf8').split('\n')
  .filter(line => line.startsWith('| ')).slice(2);
assert.ok(records.length, 'missing inventory');
const seen = new Set();
const unresolved = [];
for (const row of records) {
  const fields = row.split('|').slice(1,-1).map(field => field.trim());
  assert.ok(fields.length === 8 && fields.every(Boolean), 'incomplete provenance row: '+row);
  const [corpus, location,,,,,, status] = fields;
  assert.ok(!seen.has(corpus) && existsSync(location), 'invalid inventory entry: '+corpus);
  seen.add(corpus);
  assert.ok(['documented','external','unresolved'].includes(status), 'unknown status: '+status);
  if (status === 'unresolved') unresolved.push(corpus);
}
console.log(`${records.length} corpora. Unresolved: ${unresolved.join(', ') || 'none'}`);
if ((process.argv.includes('--release') || process.env.VERCEL_ENV === 'production') && unresolved.length) process.exitCode = 1;
